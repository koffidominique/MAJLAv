import { supabase } from '../lib/supabase';
import { isUuid } from './entityMapper';
import { isValidCashReference, normalizeCashReference, type PaidPlan } from '../lib/cashSubscriptionUtils';
import type {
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

export interface IssuedCashReferenceResult {
  requestId: string;
  reference: string;
  expiresAt: string;
  duplicate: boolean;
}

export interface RedeemedCashReferenceResult {
  requestId: string;
  plan: Extract<PlanId, 'starter' | 'pro'>;
  activatedAt: string;
  duplicate: boolean;
}

function messageFromRow(row: Record<string, unknown>): SubscriptionMessage {
  return {
    id: String(row.id),
    requestId: String(row.request_id),
    ownerId: String(row.owner_id),
    kind: String(row.kind),
    title: String(row.title),
    body: String(row.body),
    payload: (row.payload && typeof row.payload === 'object' ? row.payload : {}) as Record<string, unknown>,
    createdAt: String(row.created_at),
  };
}

function referenceFromRow(row: Record<string, unknown>): CashSubscriptionReference {
  return {
    id: String(row.id),
    requestId: String(row.request_id),
    ownerId: String(row.owner_id),
    reference: String(row.reference),
    requestedPlan: row.requested_plan as CashSubscriptionReference['requestedPlan'],
    amount: Number(row.amount),
    issuedBy: row.issued_by ? String(row.issued_by) : undefined,
    issuedAt: String(row.issued_at),
    expiresAt: String(row.expires_at),
    usedAt: row.used_at ? String(row.used_at) : undefined,
    revokedAt: row.revoked_at ? String(row.revoked_at) : undefined,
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

/** Create a pending request. The database trigger creates the admin message atomically. */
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

/** Issue a reference without changing the owner's plan. */
export async function issueCashSubscriptionReference(
  requestId: string,
  note?: string,
): Promise<IssuedCashReferenceResult> {
  const client = requireClient();
  const { data, error } = await client.rpc('issue_cash_subscription_reference', {
    p_request_id: requestId,
    p_note: note?.trim() || null,
  });
  if (error) throw rpcError(error, 'Impossible d’émettre la référence.');
  const result = data as {
    reference?: string;
    expires_at?: string;
    request?: { id?: string };
    duplicate?: boolean;
  } | null;
  if (!result?.reference || !/^\d{10}$/.test(result.reference) || !result.expires_at
    || !result.request?.id || result.request.id !== requestId) {
    throw new Error('Le serveur n’a pas retourné une référence valide pour cette demande.');
  }
  return {
    requestId: result.request.id,
    reference: result.reference,
    expiresAt: result.expires_at,
    duplicate: Boolean(result.duplicate),
  };
}

/** Redeem a reference as the authenticated owner; only this RPC can activate the plan. */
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
    request_id?: string;
    plan?: PaidPlan;
    activated_at?: string;
    duplicate?: boolean;
  } | null;
  if (!result?.request_id || !isUuid(result.request_id) || !result.plan || !result.activated_at
    || (result.plan !== 'starter' && result.plan !== 'pro')) {
    throw new Error('La réponse de activation est incomplète. Actualisez l’onglet Abonnement.');
  }
  return {
    requestId: result.request_id,
    plan: result.plan,
    activatedAt: result.activated_at,
    duplicate: Boolean(result.duplicate),
  };
}

export async function revokeCashSubscriptionReference(
  referenceId: string,
): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('revoke_cash_subscription_reference', {
    p_reference_id: referenceId,
  });
  if (error) throw rpcError(error, 'Impossible de révoquer la référence.');
}

export async function rejectCashSubscriptionRequest(
  requestId: string,
  note?: string,
): Promise<void> {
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

/** RLS returns rows only for a superadmin; the owner never reads this table directly. */
export async function fetchCashSubscriptionReferences(): Promise<CashSubscriptionReference[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('cash_subscription_references')
    .select('id, request_id, owner_id, reference, requested_plan, amount, issued_by, issued_at, expires_at, used_at, revoked_at')
    .order('issued_at', { ascending: false });
  if (error) throw rpcError(error, 'Impossible de charger les références d’activation.');
  return (data ?? []).map((row) => referenceFromRow(row as unknown as Record<string, unknown>));
}

/** Useful for tests and callers that need to verify the authenticated profile before an admin action. */
export function isSuperAdminUser(user: UserAccount | null | undefined): boolean {
  return user?.role === 'super_admin';
}
