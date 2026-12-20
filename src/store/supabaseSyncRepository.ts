import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { ENTITY_TABLES, isUuid, toSupabaseRow } from './entityMapper';
import { resolveQueuedItem } from './syncMappings';
import { SyncConflictError } from './syncErrors';
import type { SyncQueueItem } from './syncTypes';

const FINANCIAL_ENTITIES = new Set<SyncQueueItem['entity']>([
  'ticket',
  'cashSession',
  'expense',
  'payroll',
  'fleetInvoice',
  'paymentIntent',
]);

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

export async function pushQueuedMutationToSupabase(
  item: SyncQueueItem,
  identityStore: SyncIdentityStore
): Promise<PushResult> {
  if (!isSupabaseConfigured || !supabase) throw new Error('Supabase non configuré.');
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) throw new Error('Session Supabase requise.');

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
    const row = toSupabaseRow(resolved.entity, payload);
    row.local_id = localId;
    if (hasUnresolvedTemporaryId(row)) {
      throw new Error('Une référence locale est encore en attente de synchronisation.');
    }

    const existing = await findByLocalId(table, localId);
    if (existing) {
      const remoteId = String(existing.id);
      if (localId !== remoteId) await identityStore.registerIdMapping(localId, remoteId);
      if (isRemoteNewer(existing, clientUpdatedAt)) return { remoteId, remoteRow: existing, remoteWins: true };
      const body = toSupabaseRow(resolved.entity, payload);
      let existingQuery = supabase.from(table).update(body).eq('id', remoteId);
      existingQuery = existing.updated_at
        ? existingQuery.eq('updated_at', existing.updated_at as string)
        : existingQuery.is('updated_at', null);
      const { data, error } = await existingQuery.select('id, updated_at').maybeSingle();
      if (error) throw error;
      if (!data) {
        const latest = await findById(table, remoteId);
        if (latest && isRemoteNewer(latest, clientUpdatedAt)) return { remoteId, remoteRow: latest, remoteWins: true };
        throw new Error('Conflit de version : la mutation sera rejouée.');
      }
      return { remoteId, remoteRow: data as Record<string, unknown> };
    }

    const { data, error } = await supabase
      .from(table)
      .upsert(row, { onConflict: 'local_id' })
      .select('id, updated_at')
      .single();
    if (error) throw error;
    if (!data?.id) throw new Error('Supabase n’a pas retourné l’UUID créé.');
    const remoteId = String(data.id);
    if (localId !== remoteId) await identityStore.registerIdMapping(localId, remoteId);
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
    throw new Error('L’élément Supabase est introuvable ; la mutation reste en file d’erreurs.');
  }
  remoteId = String(remoteRow.id);
  const isFinancial = FINANCIAL_ENTITIES.has(resolved.entity);
  if (isRemoteNewer(remoteRow, clientUpdatedAt)) {
    if (isFinancial) {
      throw new SyncConflictError(
        `Conflit financier sur ${resolved.label} : une version plus récente existe sur le serveur. Vérification autorisée requise.`
      );
    }
    return { remoteId, remoteRow, remoteWins: true };
  }

  if (resolved.action === 'update') {
    const body = toSupabaseRow(resolved.entity, payload);
    if (Object.keys(body).length === 0) return { remoteId };
    let query = supabase.from(table).update(body).eq('id', remoteId);
    query = remoteRow.updated_at
      ? query.eq('updated_at', remoteRow.updated_at as string)
      : query.is('updated_at', null);
    const { data, error } = await query.select('id, updated_at').maybeSingle();
    if (error) throw error;
    if (!data) {
      const latest = await findById(table, remoteId);
      if (!latest) throw new Error('L’élément a été supprimé sur Supabase ; vérifiez la file d’erreurs.');
      if (isFinancial) {
        throw new SyncConflictError(
          `Conflit financier concurrent sur ${resolved.label} : résolution automatique bloquée.`
        );
      }
      if (isRemoteNewer(latest, clientUpdatedAt)) return { remoteId, remoteRow: latest, remoteWins: true };
      throw new Error('Conflit de version : la mutation sera rejouée.');
    }
    return { remoteId, remoteRow: data as Record<string, unknown> };
  }

  let query = supabase.from(table).delete().eq('id', remoteId);
  query = remoteRow.updated_at
    ? query.eq('updated_at', remoteRow.updated_at as string)
    : query.is('updated_at', null);
  const { data, error } = await query.select('id').maybeSingle();
  if (error) throw error;
  if (!data) {
    const latest = await findById(table, remoteId);
    if (!latest) return {};
    if (isFinancial) {
      throw new SyncConflictError(
        `Conflit financier sur suppression de ${resolved.label} : vérification autorisée requise.`
      );
    }
    if (isRemoteNewer(latest, clientUpdatedAt)) return { remoteId, remoteRow: latest, remoteWins: true };
    throw new Error('Conflit de version : la suppression sera rejouée.');
  }
  return { remoteId };
}
