import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { ENTITY_TABLES, isUuid, toSupabaseRow } from './entityMapper';
import { prepareQueuedTicketRow, resolveQueuedItem } from './syncMappings';
import { SyncConflictError } from './syncErrors';
import { isFinancialSyncEntity, resolveVersionConflict } from './syncConflictPolicy';
import type { SyncQueueItem } from './syncTypes';

const MAX_VERSION_RETRIES = 3;

const OPTIONAL_TICKET_SNAPSHOT_COLUMNS = [
  'vehicle_meta',
  'package_id',
  'package_tier',
  'package_name',
  'amount_paid',
  'service_items',
  'supplements',
  'pricing_catalog_version',
] as const;

export function stripMissingTicketSnapshotColumns(
  entity: SyncQueueItem['entity'],
  body: Record<string, unknown>,
  error: unknown
): Record<string, unknown> | null {
  if (entity !== 'ticket' || !error || typeof error !== 'object') return null;
  const code = String((error as { code?: unknown }).code ?? '');
  const message = String((error as { message?: unknown }).message ?? '').toLowerCase();
  const isMissingColumn = code === 'PGRST204' || code === '42703' || message.includes('could not find the');
  if (!isMissingColumn) return null;
  const referencesSnapshotColumn = OPTIONAL_TICKET_SNAPSHOT_COLUMNS.some((col) => message.includes(col));
  if (!referencesSnapshotColumn) return null;
  const next: Record<string, unknown> = { ...body };
  let removed = false;
  for (const col of OPTIONAL_TICKET_SNAPSHOT_COLUMNS) {
    if (col in next) {
      delete next[col];
      removed = true;
    }
  }
  return removed ? next : null;
}

export interface SyncIdentityStore {
  getIdMappings(): Promise<Record<string, string>>;
  registerIdMapping(tempId: string, remoteId: string): Promise<Record<string, string>>;
}

export interface PushResult {
  remoteId?: string;
  remoteRow?: Record<string, unknown>;
  remoteWins?: boolean;
}

export async function getSupabaseSyncUserId(): Promise<string | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

function hasUnresolvedTemporaryId(value: unknown, key = ''): boolean {
  if (key === 'local_id') return false;
  if (typeof value === 'string') {
    return /^(st|bay|wsh|tkt|tsk|inv|cli|req|sup|msg|usr|fleet|audit)_/.test(value);
  }
  if (Array.isArray(value)) return value.some((entry) => hasUnresolvedTemporaryId(entry, key));
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).some(([childKey, entry]) =>
      hasUnresolvedTemporaryId(entry, childKey)
    );
  }
  return false;
}

function isRemoteNewer(row: Record<string, unknown>, clientUpdatedAt: string): boolean {
  const remoteTime = typeof row.updated_at === 'string' ? Date.parse(row.updated_at) : NaN;
  const clientTime = Date.parse(clientUpdatedAt);
  return Number.isFinite(remoteTime) && Number.isFinite(clientTime) && remoteTime > clientTime;
}

async function findByLocalId(table: string, localId: string): Promise<Record<string, unknown> | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from(table).select('*').eq('local_id', localId).maybeSingle();
  if (error) throw error;
  return (data as Record<string, unknown> | null) ?? null;
}

async function findById(table: string, id: string): Promise<Record<string, unknown> | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from(table).select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return (data as Record<string, unknown> | null) ?? null;
}

interface VersionUpdateResult {
  row: Record<string, unknown>;
  remoteWins: boolean;
}

async function updateWithVersionRetry(
  entity: SyncQueueItem['entity'],
  label: string,
  table: string,
  remoteId: string,
  clientUpdatedAt: string,
  body: Record<string, unknown>,
  missingMessage: string
): Promise<VersionUpdateResult> {
  if (!supabase) throw new Error('Service serveur non configuré.');
  let currentBody = body;
  for (let attempt = 0; attempt < MAX_VERSION_RETRIES; attempt += 1) {
    const latest = await findById(table, remoteId);
    if (!latest) throw new Error(missingMessage);
    const resolution = resolveVersionConflict({
      entity,
      clientUpdatedAt,
      remoteUpdatedAt: latest.updated_at,
    });
    if (resolution === 'remote') return { row: latest, remoteWins: true };
    if (resolution === 'manual') {
      throw new SyncConflictError(
        `Conflit financier concurrent sur ${label} : résolution automatique bloquée.`
      );
    }
    const execUpdate = async (payloadBody: Record<string, unknown>) => {
      let query = supabase!.from(table).update(payloadBody).eq('id', remoteId);
      query = latest.updated_at
        ? query.eq('updated_at', latest.updated_at as string)
        : query.is('updated_at', null);
      return query.select('id, updated_at').maybeSingle();
    };
    let { data, error } = await execUpdate(currentBody);
    if (error) {
      const stripped = stripMissingTicketSnapshotColumns(entity, currentBody, error);
      if (stripped) {
        currentBody = stripped;
        const retryRes = await execUpdate(currentBody);
        data = retryRes.data;
        error = retryRes.error;
      }
    }
    if (error) throw error;
    if (data) return { row: data as Record<string, unknown>, remoteWins: false };
  }
  throw new Error(`Conflit de version : la mutation sera rejouée (${MAX_VERSION_RETRIES} tentatives).`);
}

async function deleteWithVersionRetry(
  entity: SyncQueueItem['entity'],
  label: string,
  table: string,
  remoteId: string,
  clientUpdatedAt: string
): Promise<PushResult> {
  if (!supabase) throw new Error('Service serveur non configuré.');
  for (let attempt = 0; attempt < MAX_VERSION_RETRIES; attempt += 1) {
    const latest = await findById(table, remoteId);
    if (!latest) return {};
    const resolution = resolveVersionConflict({
      entity,
      clientUpdatedAt,
      remoteUpdatedAt: latest.updated_at,
    });
    if (resolution === 'remote') return { remoteId, remoteRow: latest, remoteWins: true };
    if (resolution === 'manual') {
      throw new SyncConflictError(
        `Conflit financier sur suppression de ${label} : vérification autorisée requise.`
      );
    }
    let query = supabase.from(table).delete().eq('id', remoteId);
    query = latest.updated_at
      ? query.eq('updated_at', latest.updated_at as string)
      : query.is('updated_at', null);
    const { data, error } = await query.select('id').maybeSingle();
    if (error) throw error;
    if (data) return { remoteId };
  }
  throw new Error(`Conflit de version : la suppression sera rejouée (${MAX_VERSION_RETRIES} tentatives).`);
}

/**
 * Replay an offline ticket payment through the atomic RPC. The idempotency
 * key matches the online flow (`pay:<ticketId>`), so a payment already
 * recorded by the app or by a previous retry returns `duplicate: true`
 * without touching the ledger again. Espèces only: SQL refuses any other
 * method for wash-ticket collections.
 */
async function replayQueuedTicketPayment(ticketId: string): Promise<void> {
  if (!supabase) throw new Error('Service serveur non configuré.');
  const { error } = await supabase.rpc('pay_wash_ticket', {
    p_ticket_id: ticketId,
    p_payment_method: 'cash',
    p_amount: null,
    p_external_reference: null,
    p_idempotency_key: `pay:${ticketId}`,
  });
  if (error) throw error;
}

export async function pushQueuedMutationToSupabase(
  item: SyncQueueItem,
  identityStore: SyncIdentityStore
): Promise<PushResult> {
  if (!isSupabaseConfigured || !supabase) throw new Error('Service serveur non configuré.');
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) throw new Error('Session active requise.');

  const mappings = await identityStore.getIdMappings();
  const resolved = resolveQueuedItem(item, mappings);
  const table = ENTITY_TABLES[resolved.entity];
  const payload = resolved.payload;
  const localId = item.localId ?? String(payload.localId ?? payload.id ?? resolved.entityId);
  const clientUpdatedAt = resolved.clientUpdatedAt;

  const queuedPaymentMethod = String(payload.paymentMethod ?? '').toLowerCase();
  const queuedProvider = String(payload.provider ?? '').toLowerCase();
  const isCashSubscription = resolved.entity === 'subscription'
    && (queuedPaymentMethod === 'cash' || queuedProvider === 'cash');

  // Cash subscriptions must use the transactional RPC, not a direct table write.
  if (isCashSubscription && resolved.action !== 'create') {
    throw new Error('Les demandes espèces sont gérées par le webmaster ; cette mutation locale est bloquée.');
  }
  if (isCashSubscription && resolved.action === 'create') {
    if ((queuedProvider && queuedProvider !== 'cash')
      || (queuedPaymentMethod && queuedPaymentMethod !== 'cash')) {
      throw new Error('La méthode et le fournisseur de la demande espèces sont incompatibles.');
    }
    const sessionUserId = sessionData.session.user.id;
    const validateCashRow = (row: Record<string, unknown>): void => {
      const method = String(row.payment_method ?? '').toLowerCase();
      const provider = String(row.provider ?? '').toLowerCase();
      if ((method !== 'cash' && provider !== 'cash') || row.user_id !== sessionUserId) {
        throw new Error('Collision avec une demande qui n’appartient pas à ce owner espèces.');
      }
    };

    if (isUuid(resolved.entityId)) {
      const existingRemote = await findById(table, resolved.entityId);
      if (existingRemote) {
        validateCashRow(existingRemote);
        return { remoteId: String(existingRemote.id), remoteRow: existingRemote, remoteWins: true };
      }
    }
    const existing = await findByLocalId(table, localId);
    if (existing) {
      validateCashRow(existing);
      const remoteId = String(existing.id);
      if (localId !== remoteId) await identityStore.registerIdMapping(localId, remoteId);
      return { remoteId, remoteRow: existing, remoteWins: true };
    }
    if (isUuid(localId)) {
      throw new Error('La demande espèces distante est introuvable ; la file ne la recréera pas.');
    }
    if (typeof payload.requestedPlan !== 'string') {
      throw new Error('Le plan de la demande espèces hors ligne est invalide.');
    }

    const { data, error } = await supabase.rpc('request_cash_subscription', {
      p_requested_plan: payload.requestedPlan,
      p_local_id: localId,
    });
    if (error) throw error;
    const request = (data as {
      request?: {
        id?: string;
        user_id?: string;
        payment_method?: string;
        provider?: string;
        requested_plan?: string;
        payment_reference?: string;
        [key: string]: unknown;
      };
    } | null)?.request;
    const responseMethod = String(request?.payment_method ?? '').toLowerCase();
    const responseProvider = String(request?.provider ?? '').toLowerCase();
    if (!request?.id || !isUuid(request.id) || request.user_id !== sessionUserId
      || !request.payment_reference
      || (responseMethod !== 'cash' && responseProvider !== 'cash')
      || request.requested_plan !== payload.requestedPlan) {
      throw new Error('La RPC de demande espèces a retourné une réponse incompatible.');
    }
    const remoteId = String(request.id);
    if (localId !== remoteId) await identityStore.registerIdMapping(localId, remoteId);
    const remoteRow = await findById('subscription_requests', remoteId);
    return {
      remoteId,
      remoteRow: remoteRow ?? { ...request, id: remoteId },
      remoteWins: true,
    };
  }

  if (resolved.action === 'create') {
    const preparedCreate = prepareQueuedTicketRow(
      resolved.entity,
      payload,
      toSupabaseRow(resolved.entity, payload)
    );
    const row = { ...preparedCreate.row, local_id: localId };
    if (hasUnresolvedTemporaryId(row)) {
      throw new Error('Une référence locale est encore en attente de synchronisation.');
    }

    const existing = await findByLocalId(table, localId);
    if (existing) {
      const remoteId = String(existing.id);
      if (localId !== remoteId) await identityStore.registerIdMapping(localId, remoteId);
      const newer = isRemoteNewer(existing, clientUpdatedAt);
      let pushedRow: Record<string, unknown> | null = null;
      if (!newer && Object.keys(preparedCreate.row).length > 0) {
        const pushed = await updateWithVersionRetry(
          resolved.entity,
          resolved.label,
          table,
          remoteId,
          clientUpdatedAt,
          preparedCreate.row,
          'Conflit de version : la mutation sera rejouée.'
        );
        if (pushed.remoteWins) return { remoteId, remoteRow: pushed.row, remoteWins: true };
        pushedRow = pushed.row;
      }
      // Resume an interrupted offline payment (create pushed, RPC lost) or
      // record it even when the server row moved on: the ledger entry is the
      // source of truth and direct paid writes are rejected by SQL.
      if (preparedCreate.wantsPayment) {
        await replayQueuedTicketPayment(remoteId);
        const refreshed = await findById(table, remoteId);
        if (newer) return { remoteId, remoteRow: refreshed ?? existing, remoteWins: true };
        return { remoteId, remoteRow: refreshed ?? pushedRow ?? existing };
      }
      if (newer) return { remoteId, remoteRow: existing, remoteWins: true };
      return { remoteId, remoteRow: pushedRow ?? existing };
    }

    let upsertRow: Record<string, unknown> & { local_id: string } = row;
    let { data, error } = await supabase
      .from(table)
      .upsert(upsertRow, { onConflict: 'local_id' })
      .select('id, updated_at')
      .single();
    if (error) {
      const stripped = stripMissingTicketSnapshotColumns(resolved.entity, upsertRow, error);
      if (stripped) {
        upsertRow = { ...stripped, local_id: upsertRow.local_id };
        const retryRes = await supabase
          .from(table)
          .upsert(upsertRow, { onConflict: 'local_id' })
          .select('id, updated_at')
          .single();
        data = retryRes.data;
        error = retryRes.error;
      }
    }
    if (error) throw error;
    if (!data?.id) throw new Error('Identifiant distant manquant après création.');
    const remoteId = String(data.id);
    if (localId !== remoteId) await identityStore.registerIdMapping(localId, remoteId);
    if (preparedCreate.wantsPayment) {
      await replayQueuedTicketPayment(remoteId);
      const refreshed = await findById(table, remoteId);
      return { remoteId, remoteRow: refreshed ?? (data as Record<string, unknown>) };
    }
    return { remoteId, remoteRow: data as Record<string, unknown> };
  }

  let remoteId = isUuid(resolved.entityId) ? resolved.entityId : mappings[resolved.entityId];
  let remoteRow = remoteId ? await findById(table, remoteId) : null;
  if (!remoteRow && !isUuid(localId)) {
    const byLocalId = await findByLocalId(table, localId);
    if (byLocalId) {
      remoteRow = byLocalId;
      remoteId = String(byLocalId.id);
      if (localId !== remoteId) await identityStore.registerIdMapping(localId, remoteId);
    }
  }

  if (!remoteRow) {
    if (resolved.action === 'delete') return {};
    throw new Error('L’élément distant est introuvable ; la mutation reste en file d’erreurs.');
  }
  remoteId = String(remoteRow.id);
  const isFinancial = isFinancialSyncEntity(resolved.entity);
  const preparedUpdate = resolved.action === 'update'
    ? prepareQueuedTicketRow(resolved.entity, payload, toSupabaseRow(resolved.entity, payload))
    : null;

  // Resume an offline payment interrupted halfway (row pushed, RPC lost):
  // even when the server row moved on, the ledger entry must be recorded —
  // direct paid writes are rejected by SQL. Non-financial fields already
  // pushed by the previous attempt stay untouched; anything the server
  // changed since wins (remote-wins semantics for the cosmetic fields).
  if (preparedUpdate?.wantsPayment && remoteRow.paid !== true && isRemoteNewer(remoteRow, clientUpdatedAt)) {
    await replayQueuedTicketPayment(remoteId);
    const refreshed = await findById(table, remoteId);
    return { remoteId, remoteRow: refreshed ?? remoteRow };
  }

  if (isRemoteNewer(remoteRow, clientUpdatedAt)) {
    if (isFinancial) {
      throw new SyncConflictError(
        `Conflit financier sur ${resolved.label} : une version plus récente existe sur le serveur. Vérification autorisée requise.`
      );
    }
    return { remoteId, remoteRow, remoteWins: true };
  }

  if (resolved.action === 'update' && preparedUpdate) {
    let body = preparedUpdate.row;
    let pushedRow: Record<string, unknown> | null = null;
    if (Object.keys(body).length > 0) {
      const runUpdate = async (payloadBody: Record<string, unknown>) => {
        let query = supabase!.from(table).update(payloadBody).eq('id', remoteId);
        query = remoteRow!.updated_at
          ? query.eq('updated_at', remoteRow!.updated_at as string)
          : query.is('updated_at', null);
        return query.select('id, updated_at').maybeSingle();
      };
      let { data, error } = await runUpdate(body);
      if (error) {
        const stripped = stripMissingTicketSnapshotColumns(resolved.entity, body, error);
        if (stripped) {
          body = stripped;
          const retryRes = await runUpdate(body);
          data = retryRes.data;
          error = retryRes.error;
        }
      }
      if (error) throw error;
      if (!data) {
        const pushed = await updateWithVersionRetry(
          resolved.entity,
          resolved.label,
          table,
          remoteId,
          clientUpdatedAt,
          body,
          'L’élément a été supprimé sur le serveur ; vérifiez la file d’erreurs.'
        );
        if (pushed.remoteWins) return { remoteId, remoteRow: pushed.row, remoteWins: true };
        pushedRow = pushed.row;
      } else {
        pushedRow = data as Record<string, unknown>;
      }
    }
    // Payment replay happens after the non-financial push: the RPC bumps
    // updated_at itself, so paying first would break the optimistic check.
    if (preparedUpdate.wantsPayment) {
      await replayQueuedTicketPayment(remoteId);
      const refreshed = await findById(table, remoteId);
      return { remoteId, remoteRow: refreshed ?? pushedRow ?? remoteRow };
    }
    if (!pushedRow) return { remoteId };
    return { remoteId, remoteRow: pushedRow };
  }

  let query = supabase.from(table).delete().eq('id', remoteId);
  query = remoteRow.updated_at
    ? query.eq('updated_at', remoteRow.updated_at as string)
    : query.is('updated_at', null);
  const { data, error } = await query.select('id').maybeSingle();
  if (error) throw error;
  if (!data) {
    return deleteWithVersionRetry(resolved.entity, resolved.label, table, remoteId, clientUpdatedAt);
  }
  return { remoteId };
}
