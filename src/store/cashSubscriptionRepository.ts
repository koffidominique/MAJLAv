import { supabase } from '../lib/supabase';
import { isUuid } from './entityMapper';
import {
  isValidCashReference,
  normalizeCashReference,
  redactCashReferenceText,
  type PaidPlan,
} from '../lib/cashSubscriptionUtils';
import type {
  CashReferenceDeliveryStatus,
  CashReferenceTransmissionChannel,
  CashSubscriptionReference,
  PlanId,
  SubscriptionMessage,
  UserAccount,
} from '../types';

export interface CashRequestResult {
  requestId: string;
  paymentReference: string;
  duplicate: boolean;
}

/** Metadata returned to React. The generated code never crosses this boundary. */
export interface IssuedCashReferenceResult {
  requestId: string;
  referenceId: string;
  expiresAt: string;
  duplicate: boolean;
  deliveryStatus: CashReferenceDeliveryStatus;
  transmission: 'provider_required' | 'provider_confirmed';
}

export interface RedeemedCashReferenceResult {
  requestId: string;
  plan: Extract<PlanId, 'starter' | 'pro'>;
  activatedAt: string;
  duplicate: boolean;
}

const SENSITIVE_PAYLOAD_KEYS = new Set([
  'reference',
  'code',
  'activation_code',
  'cash_reference',
  'code_digest',
  'request_digest',
  'code_ciphertext',
  'reference_hash',
  'reference_ciphertext',
]);

function sanitizeJson(value: unknown, maskStandalone = true): unknown {
  if (typeof value === 'string') return redactCashReferenceText(value, maskStandalone);
  if (Array.isArray(value)) return value.map((entry) => sanitizeJson(entry, maskStandalone));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !SENSITIVE_PAYLOAD_KEYS.has(key))
        .map(([key, entry]) => [key, sanitizeJson(entry, maskStandalone)]),
    );
  }
  return value;
}

function messageFromRow(row: Record<string, unknown>): SubscriptionMessage {
  const kind = String(row.kind);
  const title = String(row.title ?? '');
  const body = String(row.body ?? '');
  return {
    id: String(row.id),
    requestId: String(row.request_id),
    ownerId: String(row.owner_id),
    kind,
    title: redactCashReferenceText(title),
    body: redactCashReferenceText(body),
    payload: (sanitizeJson(
      row.payload && typeof row.payload === 'object' ? row.payload : {},
    ) ?? {}) as Record<string, unknown>,
    createdAt: String(row.created_at),
  };
}

function referenceFromRow(row: Record<string, unknown>): CashSubscriptionReference {
  const deliveryStatus = row.delivery_status;
  const channel = row.transmission_channel;
  return {
    id: String(row.id),
    requestId: String(row.request_id),
    ownerId: String(row.owner_id),
    requestedPlan: row.requested_plan as CashSubscriptionReference['requestedPlan'],
    amount: Number(row.amount),
    issuedBy: row.issued_by ? String(row.issued_by) : undefined,
    issuedAt: String(row.issued_at),
    expiresAt: String(row.expires_at),
    usedAt: row.used_at ? String(row.used_at) : undefined,
    revokedAt: row.revoked_at ? String(row.revoked_at) : undefined,
    expiredAt: row.expired_at ? String(row.expired_at) : undefined,
    deliveryStatus: ['generated', 'pending', 'communicated', 'not_transmitted'].includes(String(deliveryStatus))
      ? deliveryStatus as CashReferenceDeliveryStatus
      : 'pending',
    transmittedAt: row.transmitted_at ? String(row.transmitted_at) : undefined,
    transmissionChannel: ['sms', 'whatsapp', 'email'].includes(String(channel))
      ? channel as CashReferenceTransmissionChannel
      : undefined,
    transmittedBy: row.transmitted_by ? String(row.transmitted_by) : undefined,
  };
}

function rpcError(error: unknown, fallback: string): Error {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = String((error as { message?: unknown }).message ?? '');
    if (message) return new Error(message);
  }
  return new Error(fallback);
}

function requireClient(): NonNullable<typeof supabase> {
  if (!supabase) {
    throw new Error('La validation en espèces nécessite Supabase Auth et une connexion internet.');
  }
  return supabase;
}

interface EdgeCashResponse {
  ok?: boolean;
  requestId?: string;
  referenceId?: string;
  expiresAt?: string;
  duplicate?: boolean;
  deliveryStatus?: CashReferenceDeliveryStatus;
  transmission?: 'provider_required' | 'provider_confirmed';
  error?: string;
}

async function invokeCashEdge(
  action: 'issue' | 'transmit',
  requestId: string,
  channel?: CashReferenceTransmissionChannel,
  note?: string,
): Promise<EdgeCashResponse> {
  const client = requireClient();
  const body: Record<string, unknown> = {
    action,
    requestId,
    note: note?.trim() || null,
  };
  // Issuance and delivery are separate operations. A channel is never needed
  // (or accepted) when the Webmaster only confirms cash and issues a reference.
  if (channel) body.channel = channel;
  const { data, error } = await client.functions.invoke('cash-reference-transmission', { body });
  if (error) throw rpcError(error, 'Le service serveur de transmission cash est indisponible.');
  const result = (data && typeof data === 'object' ? data : {}) as EdgeCashResponse;
  if (result.error) throw new Error(result.error);
  if (result.ok !== true || typeof result.requestId !== 'string' || result.requestId !== requestId
    || typeof result.referenceId !== 'string' || !isUuid(result.referenceId)
    || typeof result.expiresAt !== 'string' || !result.expiresAt
    || !['generated', 'pending', 'communicated', 'not_transmitted'].includes(String(result.deliveryStatus))
    || !['provider_required', 'provider_confirmed'].includes(String(result.transmission))
    || (action === 'transmit' && (!channel || result.transmission !== 'provider_confirmed'))
    || (action === 'issue' && channel)
    || (action === 'issue' && result.transmission === 'provider_confirmed'
      && result.deliveryStatus !== 'communicated')) {
    throw new Error('Le serveur n’a pas confirmé une opération cash valide. Aucun plan n’a été activé.');
  }
  return result;
}

function issuedResult(requestId: string, result: EdgeCashResponse): IssuedCashReferenceResult {
  return {
    requestId,
    referenceId: result.referenceId!,
    expiresAt: result.expiresAt!,
    duplicate: Boolean(result.duplicate),
    deliveryStatus: result.deliveryStatus!,
    transmission: result.transmission!,
  };
}

/** Create a pending request; the existing trigger creates durable Webmaster data. */
export async function requestCashSubscription(
  plan: PaidPlan,
  localId: string,
): Promise<CashRequestResult> {
  const client = requireClient();
  const { data, error } = await client.rpc('request_cash_subscription', {
    p_requested_plan: plan,
    p_local_id: localId,
  });
  if (error) throw rpcError(error, 'Impossible d’envoyer la demande au webmaster.');
  const request = (data as {
    request?: {
      id?: string;
      payment_reference?: string;
      payment_method?: string;
      provider?: string;
      requested_plan?: string;
    };
  } | null)?.request;
  const method = String(request?.payment_method ?? '').toLowerCase();
  const provider = String(request?.provider ?? '').toLowerCase();
  if (!request?.id || !isUuid(request.id) || !request.payment_reference
    || request.requested_plan !== plan || (method !== 'cash' && provider !== 'cash')) {
    throw new Error('Le serveur n’a pas confirmé une demande cash valide. Aucun plan n’a été activé.');
  }
  return {
    requestId: request.id,
    paymentReference: request.payment_reference,
    duplicate: Boolean((data as { duplicate?: boolean } | null)?.duplicate),
  };
}

/**
 * Issue through the server-only Edge Function. There is deliberately no SQL
 * fallback returning a clear code to the browser.
 */
export async function confirmCashPaymentAndIssue(
  requestId: string,
  note?: string,
): Promise<IssuedCashReferenceResult> {
  return issuedResult(requestId, await invokeCashEdge('issue', requestId, undefined, note));
}

/** Backwards-compatible name; it has the same fail-closed server-only behavior. */
export async function issueCashSubscriptionReference(
  requestId: string,
  note?: string,
): Promise<IssuedCashReferenceResult> {
  return confirmCashPaymentAndIssue(requestId, note);
}

/** Send through a configured provider. Provider success is required before communicating it. */
export async function transmitCashReference(
  requestId: string,
  channel: CashReferenceTransmissionChannel,
): Promise<IssuedCashReferenceResult> {
  return issuedResult(requestId, await invokeCashEdge('transmit', requestId, channel));
}

/** Redeem a reference as the authenticated owner; only PostgreSQL can activate the plan. */
export async function redeemCashSubscriptionReference(
  value: string,
): Promise<RedeemedCashReferenceResult> {
  const reference = normalizeCashReference(value);
  if (!isValidCashReference(reference)) {
    throw new Error('La référence doit contenir exactement 10 chiffres.');
  }
  const client = requireClient();
  const { data, error } = await client.rpc('redeem_cash_subscription_reference', {
    p_reference: reference,
  });
  if (error) throw rpcError(error, 'Référence invalide, expirée ou déjà utilisée.');
  const result = data as {
    ok?: boolean;
    message?: string;
    request_id?: string;
    plan?: PaidPlan;
    activated_at?: string;
    duplicate?: boolean;
  } | null;
  if (result?.ok === false) throw new Error(result.message || 'La référence n’a pas pu être validée.');
  if (!result?.request_id || !isUuid(result.request_id) || !result.plan || !result.activated_at
    || (result.plan !== 'starter' && result.plan !== 'pro')) {
    throw new Error('La réponse d’activation est incomplète. Actualisez l’onglet Abonnement.');
  }
  return {
    requestId: result.request_id,
    plan: result.plan,
    activatedAt: result.activated_at,
    duplicate: Boolean(result.duplicate),
  };
}

export async function revokeCashSubscriptionReference(referenceId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('revoke_cash_subscription_reference', { p_reference_id: referenceId });
  if (error) throw rpcError(error, 'Impossible de révoquer la référence.');
}

export async function rejectCashSubscriptionRequest(requestId: string, note?: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('reject_cash_subscription_request', {
    p_request_id: requestId,
    p_note: note?.trim() || null,
  });
  if (error) throw rpcError(error, 'Impossible de refuser la demande.');
}

/** Existing Wave/manual review remains available for non-cash requests. */
export async function reviewNonCashSubscriptionRequest(
  requestId: string,
  decision: 'approved' | 'rejected',
  note?: string,
): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('review_subscription_request', {
    request_id: requestId,
    decision,
    note: note?.trim() || null,
  });
  if (error) throw rpcError(error, 'Impossible de traiter la demande.');
}

export async function fetchSubscriptionMessages(): Promise<SubscriptionMessage[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('subscription_admin_messages')
    .select('id, request_id, owner_id, kind, title, body, payload, created_at')
    .order('created_at', { ascending: false });
  if (error) throw rpcError(error, 'Impossible de charger les messages de souscription.');
  return (data ?? []).map((row) => messageFromRow(row as unknown as Record<string, unknown>));
}

/** Admin metadata only; protected columns are never selected by the browser. */
export async function fetchCashSubscriptionReferences(): Promise<CashSubscriptionReference[]> {
  const client = requireClient();
  const { data, error } = await client.rpc('list_cash_subscription_references');
  if (error) throw rpcError(error, 'Impossible de charger les références d’activation.');
  const payload = data as { references?: unknown } | unknown[] | null;
  const rows = Array.isArray(payload) ? payload : payload?.references;
  if (!Array.isArray(rows)) throw new Error('La liste des références serveur est invalide.');
  return rows.map((row) => referenceFromRow(row as Record<string, unknown>));
}

export function isSuperAdminUser(user: UserAccount | null | undefined): boolean {
  return user?.role === 'super_admin';
}
