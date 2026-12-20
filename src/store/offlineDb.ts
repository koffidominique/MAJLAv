import type { ERPDatabase } from '../types';
import { normalizeP1Database } from './p1Database';
import { getSeedDatabase, INITIAL_DB, sanitizeDatabaseForEnvironment } from './seedData';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  ENTITY_TABLES,
  isUuid,
  replaceIdReferences,
  toSupabaseRow,
  type SyncEntity,
} from './entityMapper';
import type {
  SyncAction,
  SyncItemStatus,
  SyncMutationInput,
  SyncQueueItem,
} from './syncTypes';

export type { SyncEntity } from './entityMapper';
export type { SyncAction, SyncItemStatus, SyncMutationInput, SyncQueueItem } from './syncTypes';

const DB_NAME = 'lavepro_ci_offline_v1';
const DB_VERSION = 2;
const STORE_KV = 'kv';
const STORE_QUEUE = 'sync_queue';

const LEGACY_LS_KEY = 'lavepro_ci_erp_v3';
const SESSION_LS_KEY = 'lavepro_ci_session_v1';
const META_LS_KEY = 'lavepro_ci_sync_meta_v1';
const QUEUE_LS_KEY = 'lavepro_ci_sync_queue_v1';
const LOCAL_KV_PREFIX = 'lavepro_ci_kv_v2_';

export interface OfflineMeta {
  schemaVersion: number;
  lastSavedAt: string | null;
  lastSyncedAt: string | null;
}

export interface HydrationResult {
  db: ERPDatabase;
  sessionUserId: string | null;
  meta: OfflineMeta;
  pendingCount: number;
  engine: 'indexeddb' | 'localStorage';
  isPersistent: boolean;
}

export interface RemoteSyncChange {
  entity: SyncEntity;
  id: string;
  localId?: string;
  row: Record<string, unknown>;
}

export interface FlushSyncResult {
  syncedCount: number;
  failedCount: number;
  remainingCount: number;
  lastSyncedAt: string | null;
  idMappings: Record<string, string>;
  remoteChanges: RemoteSyncChange[];
}

interface KvRecord<T = unknown> {
  key: string;
  value: T;
  updatedAt: string;
}

function readFallbackKv<T>(key: string): KvRecord<T> | null {
  try {
    let raw: string | null = null;
    if (key === 'session_user_id') {
      const value = localStorage.getItem(SESSION_LS_KEY);
      return value ? ({ key, value: value as T, updatedAt: new Date().toISOString() } as KvRecord<T>) : null;
    }
    if (key === 'erp_db_snapshot') raw = localStorage.getItem(LEGACY_LS_KEY);
    else if (key === 'sync_meta') raw = localStorage.getItem(META_LS_KEY);
    else raw = localStorage.getItem(`${LOCAL_KV_PREFIX}${key}`);
    if (!raw) return null;
    return { key, value: JSON.parse(raw) as T, updatedAt: new Date().toISOString() };
  } catch {
    return null;
  }
}

function writeFallbackKv<T>(key: string, value: T): void {
  try {
    const raw = JSON.stringify(value);
    if (key === 'erp_db_snapshot') localStorage.setItem(LEGACY_LS_KEY, raw);
    else if (key === 'session_user_id') {
      if (value) localStorage.setItem(SESSION_LS_KEY, String(value));
      else localStorage.removeItem(SESSION_LS_KEY);
    } else if (key === 'sync_meta') localStorage.setItem(META_LS_KEY, raw);
    else localStorage.setItem(`${LOCAL_KV_PREFIX}${key}`, raw);
  } catch {
    // Ignore quota/privacy errors.
  }
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function isIndexedDBAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openOfflineDB(): Promise<IDBDatabase | null> {
  if (!isIndexedDBAvailable()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE_KV)) {
          database.createObjectStore(STORE_KV, { keyPath: 'key' });
        }
        if (!database.objectStoreNames.contains(STORE_QUEUE)) {
          const queueStore = database.createObjectStore(STORE_QUEUE, { keyPath: 'id' });
          queueStore.createIndex('by_status', 'status', { unique: false });
          queueStore.createIndex('by_created', 'createdAt', { unique: false });
        }
      };
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => {
          database.close();
          dbPromise = null;
        };
        resolve(database);
      };
      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      request.onblocked = () => resolve(null);
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });
  return dbPromise;
}

function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txComplete(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function readLocalFallback(): {
  db: ERPDatabase | null;
  sessionUserId: string | null;
  meta: OfflineMeta;
} {
  let db: ERPDatabase | null = null;
  let sessionUserId: string | null = null;
  let meta: OfflineMeta = { schemaVersion: DB_VERSION, lastSavedAt: null, lastSyncedAt: null };
  try {
    const raw = localStorage.getItem(LEGACY_LS_KEY);
    if (raw) {
      const parsed = normalizeP1Database(JSON.parse(raw) as ERPDatabase);
      if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.stations)) db = parsed;
    }
    sessionUserId = localStorage.getItem(SESSION_LS_KEY);
    const rawMeta = localStorage.getItem(META_LS_KEY);
    if (rawMeta) meta = { ...meta, ...(JSON.parse(rawMeta) as Partial<OfflineMeta>) };
  } catch {
    // Ignore storage errors and use the in-memory fallback.
  }
  return { db, sessionUserId, meta };
}

function mirrorLocalFallback(db: ERPDatabase, meta?: Partial<OfflineMeta>): void {
  try {
    localStorage.setItem(LEGACY_LS_KEY, JSON.stringify(db));
    if (meta) {
      const existing = readLocalFallback().meta;
      localStorage.setItem(META_LS_KEY, JSON.stringify({ ...existing, ...meta }));
    }
  } catch {
    // IndexedDB remains primary when localStorage is full or unavailable.
  }
}

async function ensurePersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage && typeof navigator.storage.persisted === 'function') {
      const already = await navigator.storage.persisted();
      if (already) return true;
      if (typeof navigator.storage.persist === 'function') return await navigator.storage.persist();
    }
  } catch {
    // Unsupported browsers simply use the default storage policy.
  }
  return false;
}

export async function getKv<T>(key: string): Promise<KvRecord<T> | null> {
  const idb = await openOfflineDB();
  if (!idb) return readFallbackKv<T>(key);
  try {
    const tx = idb.transaction(STORE_KV, 'readonly');
    const rec = await requestToPromise(tx.objectStore(STORE_KV).get(key));
    return (rec as KvRecord<T> | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function setKv<T>(key: string, value: T): Promise<boolean> {
  const idb = await openOfflineDB();
  if (!idb) {
    writeFallbackKv(key, value);
    return true;
  }
  try {
    const tx = idb.transaction(STORE_KV, 'readwrite');
    tx.objectStore(STORE_KV).put({ key, value, updatedAt: new Date().toISOString() } satisfies KvRecord<T>);
    await txComplete(tx);
    return true;
  } catch {
    return false;
  }
}

const MAX_SYNC_RETRIES = 5;
const FINANCIAL_ENTITIES = new Set<SyncEntity>([
  'ticket',
  'cashSession',
  'expense',
  'payroll',
  'fleetInvoice',
  'paymentIntent',
]);

class SyncConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SyncConflictError';
  }
}

function isRetryablePendingStatus(status: SyncItemStatus): boolean {
  return (
    status === 'pending' ||
    status === 'syncing' ||
    status === 'processing' ||
    status === 'retry' ||
    status === 'conflict' ||
    status === 'failed' ||
    status === 'error'
  );
}

function normalizeQueueItem(item: SyncQueueItem): SyncQueueItem {
  const payload = item.payload ?? {};
  const entityId =
    item.entityId ??
    (typeof payload.id === 'string' ? payload.id : undefined) ??
    item.id;
  const clientUpdatedAt =
    item.clientUpdatedAt ??
    (typeof payload.updatedAt === 'string' ? payload.updatedAt : undefined) ??
    item.createdAt ??
    new Date().toISOString();
  const stationId =
    item.stationId ??
    (typeof payload.stationId === 'string' ? payload.stationId : undefined);
  const idempotencyKey =
    item.idempotencyKey ??
    `${item.entity}:${item.action}:${item.localId ?? entityId}`;
  return {
    ...item,
    payload,
    entityId,
    localId: item.localId ?? entityId,
    stationId,
    idempotencyKey,
    maxRetries: item.maxRetries ?? MAX_SYNC_RETRIES,
    clientUpdatedAt,
  };
}

function readFallbackQueue(): SyncQueueItem[] {
  try {
    const raw = localStorage.getItem(QUEUE_LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SyncQueueItem[];
    return Array.isArray(parsed) ? parsed.map(normalizeQueueItem) : [];
  } catch {
    return [];
  }
}

function writeFallbackQueue(items: SyncQueueItem[]): void {
  try {
    localStorage.setItem(QUEUE_LS_KEY, JSON.stringify(items));
  } catch {
    // Ignore quota errors.
  }
}

export async function hydrateOfflineDatabase(): Promise<HydrationResult> {
  const isPersistent = await ensurePersistentStorage();
  const fallback = readLocalFallback();
  const idb = await openOfflineDB();
  const seed = await getSeedDatabase();

  if (!idb) {
    return {
      db: sanitizeDatabaseForEnvironment(fallback.db ?? seed),
      sessionUserId: fallback.sessionUserId,
      meta: fallback.meta,
      pendingCount: (await getPendingSyncMutations()).length,
      engine: 'localStorage',
      isPersistent,
    };
  }

  try {
    const [dbRec, sessionRec, metaRec, pending] = await Promise.all([
      getKv<ERPDatabase>('erp_db_snapshot'),
      getKv<string | null>('session_user_id'),
      getKv<OfflineMeta>('sync_meta'),
      getPendingSyncMutations(),
    ]);

    let resolvedDb = dbRec?.value;
    if (!resolvedDb || !Array.isArray(resolvedDb.users) || !Array.isArray(resolvedDb.stations)) {
      resolvedDb = fallback.db ?? seed;
      await setKv('erp_db_snapshot', resolvedDb);
      mirrorLocalFallback(resolvedDb);
    }

    const resolvedSession = sessionRec && sessionRec.value !== undefined ? sessionRec.value : fallback.sessionUserId;
    if (!sessionRec && resolvedSession) await setKv('session_user_id', resolvedSession);

    const resolvedMeta: OfflineMeta = metaRec?.value ?? {
      schemaVersion: DB_VERSION,
      lastSavedAt: dbRec?.updatedAt ?? fallback.meta.lastSavedAt ?? new Date().toISOString(),
      lastSyncedAt: fallback.meta.lastSyncedAt ?? null,
    };

    resolvedDb = sanitizeDatabaseForEnvironment(resolvedDb);
    return {
      db: resolvedDb,
      sessionUserId: resolvedSession ?? null,
      meta: resolvedMeta,
      pendingCount: pending.length,
      engine: 'indexeddb',
      isPersistent,
    };
  } catch {
    return {
      db: sanitizeDatabaseForEnvironment(fallback.db ?? seed),
      sessionUserId: fallback.sessionUserId,
      meta: fallback.meta,
      pendingCount: (await getPendingSyncMutations()).length,
      engine: 'localStorage',
      isPersistent,
    };
  }
}

export async function saveDatabaseToIDB(db: ERPDatabase): Promise<OfflineMeta> {
  const nowIso = new Date().toISOString();
  const prevMeta = (await getKv<OfflineMeta>('sync_meta'))?.value ?? readLocalFallback().meta;
  const nextMeta: OfflineMeta = {
    schemaVersion: DB_VERSION,
    lastSavedAt: nowIso,
    lastSyncedAt: prevMeta.lastSyncedAt,
  };
  mirrorLocalFallback(db, nextMeta);

  const idb = await openOfflineDB();
  if (!idb) return nextMeta;
  try {
    const tx = idb.transaction(STORE_KV, 'readwrite');
    const store = tx.objectStore(STORE_KV);
    store.put({ key: 'erp_db_snapshot', value: db, updatedAt: nowIso } satisfies KvRecord<ERPDatabase>);
    store.put({ key: 'sync_meta', value: nextMeta, updatedAt: nowIso } satisfies KvRecord<OfflineMeta>);
    await txComplete(tx);
  } catch {
    // The localStorage mirror is already safe.
  }
  return nextMeta;
}

export async function saveSessionToIDB(userId: string | null): Promise<void> {
  try {
    if (userId) localStorage.setItem(SESSION_LS_KEY, userId);
    else localStorage.removeItem(SESSION_LS_KEY);
  } catch {
    // Ignore storage errors.
  }
  await setKv('session_user_id', userId);
}

/**
 * Add or coalesce a mutation. A create followed by several offline updates is
 * replayed as one create with the latest full payload; a create followed by a
 * delete is cancelled because no remote row was ever created.
 */
type NormalizedMutationInput = SyncMutationInput & {
  entityId: string;
  clientUpdatedAt: string;
};

function normalizeMutationInput(
  input: SyncMutationInput,
  entityId: string,
  clientUpdatedAt: string
): NormalizedMutationInput {
  const payload = { ...input.payload, id: input.payload.id ?? entityId };
  return {
    ...input,
    entityId,
    payload,
    clientUpdatedAt,
  };
}

function sameMutation(a: SyncMutationInput, b: SyncMutationInput): boolean {
  return a.action === b.action && JSON.stringify(a.payload) === JSON.stringify(b.payload);
}

/** Coalesce follow-up edits without losing the operation currently in flight. */
function mergeFollowUp(
  current: SyncMutationInput | undefined,
  incoming: SyncMutationInput
): SyncMutationInput {
  if (!current || sameMutation(current, incoming)) return incoming;
  if (current.action === 'create' && incoming.action !== 'delete') {
    return {
      ...incoming,
      action: 'create',
      payload: { ...current.payload, ...incoming.payload },
    };
  }
  if (current.action === 'delete' && incoming.action !== 'delete') {
    return { ...incoming, action: 'update' };
  }
  return incoming;
}

function matchesQueueEntity(
  item: SyncQueueItem,
  entity: SyncEntity,
  entityId: string,
  localId: string
): boolean {
  return item.entity === entity && (
    item.entityId === entityId ||
    item.localId === localId ||
    item.entityId === localId
  );
}

function coalesceQueueItem(
  existing: SyncQueueItem,
  input: SyncMutationInput,
  nowIso: string
): SyncQueueItem | null {
  const incoming = normalizeMutationInput(input, existing.entityId, input.clientUpdatedAt ?? nowIso);

  // Never overwrite an in-flight request. The follow-up is promoted only after
  // the current request succeeds; if it fails, retrying resumes the original.
  if (existing.status === 'syncing' || existing.followUp) {
    if (existing.status === 'syncing' && sameMutation(existing.followUp ?? {
      entity: existing.entity,
      action: existing.action,
      label: existing.label,
      payload: existing.payload,
      entityId: existing.entityId,
      clientUpdatedAt: existing.clientUpdatedAt,
    }, incoming)) return existing;
    return {
      ...existing,
      followUp: mergeFollowUp(existing.followUp, incoming),
    };
  }

  // A pending create followed by a delete cancels cleanly. For an error, the
  // create may have reached the server despite a lost response, so retain it
  // and queue the delete as a follow-up instead of risking an orphan row.
  if (existing.action === 'create' && incoming.action === 'delete') {
    if (existing.status === 'pending') return null;
    return { ...existing, followUp: mergeFollowUp(existing.followUp, incoming) };
  }

  let action = incoming.action;
  let payload = incoming.action === 'delete'
    ? { ...incoming.payload, id: existing.entityId, updatedAt: incoming.clientUpdatedAt }
    : incoming.payload;
  if (existing.action === 'create' && incoming.action !== 'delete') {
    action = 'create';
    payload = { ...existing.payload, ...incoming.payload };
  } else if (existing.action === 'delete' && incoming.action === 'update') {
    action = 'update';
  }

  return {
    ...existing,
    ...incoming,
    id: existing.id,
    entityId: existing.entityId,
    localId: existing.localId ?? existing.entityId,
    createdAt: existing.createdAt,
    retries: existing.retries,
    status: 'pending',
    lastError: undefined,
    action,
    payload,
    clientUpdatedAt: incoming.clientUpdatedAt,
    baseUpdatedAt: incoming.baseUpdatedAt ?? existing.baseUpdatedAt,
    followUp: undefined,
  };
}

/**
 * Add or coalesce a mutation. A create followed by several offline updates is
 * replayed as one create with the latest full payload; a create followed by a
 * delete is cancelled only while it is still pending.
 */
export async function enqueueSyncMutation(
  input: SyncMutationInput
): Promise<SyncQueueItem | null> {
  const nowIso = new Date().toISOString();
  const payload = { ...input.payload };
  const entityId =
    input.entityId ??
    (typeof payload.id === 'string' ? payload.id : undefined) ??
    `local_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const clientUpdatedAt =
    input.clientUpdatedAt ??
    (typeof payload.updatedAt === 'string' ? payload.updatedAt : undefined) ??
    nowIso;
  payload.id = payload.id ?? entityId;
  const normalized = normalizeMutationInput(input, entityId, clientUpdatedAt);
  const localIdValue = normalized.payload.localId ?? normalized.payload.id;
  const localId = typeof localIdValue === 'string' ? localIdValue : entityId;

  const idb = await openOfflineDB();
  if (!idb) {
    const fallback = readFallbackQueue();
    const index = fallback.findIndex((item) =>
      matchesQueueEntity(item, normalized.entity, entityId, localId)
    );
    if (index < 0) {
      const entry: SyncQueueItem = {
        ...normalized,
        id: `sq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        entityId,
        localId,
        idempotencyKey: normalized.idempotencyKey ?? `${normalized.entity}:${normalized.action}:${localId}`,
        maxRetries: normalized.maxRetries ?? MAX_SYNC_RETRIES,
        createdAt: nowIso,
        retries: 0,
        status: 'pending',
      };
      writeFallbackQueue([...fallback, entry]);
      return entry;
    }
    const next = coalesceQueueItem(fallback[index], normalized, nowIso);
    if (next === null) writeFallbackQueue(fallback.filter((_, itemIndex) => itemIndex !== index));
    else {
      fallback[index] = next;
      writeFallbackQueue(fallback);
    }
    return next;
  }

  try {
    const tx = idb.transaction(STORE_QUEUE, 'readwrite');
    const store = tx.objectStore(STORE_QUEUE);
    const all = ((await requestToPromise(store.getAll())) as SyncQueueItem[]).map(normalizeQueueItem);
    const existing = all.find((item) => matchesQueueEntity(item, normalized.entity, entityId, localId));
    if (!existing) {
      const entry: SyncQueueItem = {
        ...normalized,
        id: `sq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        entityId,
        localId,
        idempotencyKey: normalized.idempotencyKey ?? `${normalized.entity}:${normalized.action}:${localId}`,
        maxRetries: normalized.maxRetries ?? MAX_SYNC_RETRIES,
        createdAt: nowIso,
        retries: 0,
        status: 'pending',
      };
      store.put(entry);
      await txComplete(tx);
      return entry;
    }
    const next = coalesceQueueItem(existing, normalized, nowIso);
    if (next === null) store.delete(existing.id);
    else store.put(next);
    await txComplete(tx);
    return next;
  } catch {
    return null;
  }
}

export async function enqueueSyncMutations(inputs: SyncMutationInput[]): Promise<void> {
  for (const input of inputs) await enqueueSyncMutation(input);
}

export async function getPendingSyncMutations(): Promise<SyncQueueItem[]> {
  const idb = await openOfflineDB();
  if (!idb) {
    return readFallbackQueue()
      .filter((item) => isRetryablePendingStatus(item.status))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  try {
    const tx = idb.transaction(STORE_QUEUE, 'readonly');
    const all = ((await requestToPromise(tx.objectStore(STORE_QUEUE).getAll())) as SyncQueueItem[]).map(
      normalizeQueueItem
    );
    return all
      .filter((item) => isRetryablePendingStatus(item.status))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch (err) {
    console.warn('[LavePro Sync] Lecture IndexedDB échouée :', err);
    return [];
  }
}

export async function getRecentSyncMutations(limit = 20): Promise<SyncQueueItem[]> {
  const idb = await openOfflineDB();
  if (!idb) {
    return readFallbackQueue()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }
  try {
    const tx = idb.transaction(STORE_QUEUE, 'readonly');
    const all = ((await requestToPromise(tx.objectStore(STORE_QUEUE).getAll())) as SyncQueueItem[]).map(
      normalizeQueueItem
    );
    return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  } catch {
    return [];
  }
}

export async function getSyncMutationById(id: string): Promise<SyncQueueItem | null> {
  const idb = await openOfflineDB();
  if (!idb) return readFallbackQueue().find((item) => item.id === id) ?? null;
  try {
    const tx = idb.transaction(STORE_QUEUE, 'readonly');
    const item = (await requestToPromise(tx.objectStore(STORE_QUEUE).get(id))) as SyncQueueItem | undefined;
    return item ? normalizeQueueItem(item) : null;
  } catch {
    return null;
  }
}

async function updateQueueItem(item: SyncQueueItem): Promise<void> {
  const idb = await openOfflineDB();
  if (!idb) {
    const fallback = readFallbackQueue();
    const index = fallback.findIndex((entry) => entry.id === item.id);
    if (index >= 0) fallback[index] = item;
    else fallback.push(item);
    writeFallbackQueue(fallback);
    return;
  }
  try {
    const tx = idb.transaction(STORE_QUEUE, 'readwrite');
    tx.objectStore(STORE_QUEUE).put(item);
    await txComplete(tx);
  } catch {
    // Ignore storage errors; the next hydration can retry the operation.
  }
}

async function patchQueueItem(id: string, patch: Partial<SyncQueueItem>): Promise<void> {
  const current = await getSyncMutationById(id);
  if (current) await updateQueueItem({ ...current, ...patch, id });
}

export async function retrySyncMutation(id: string): Promise<void> {
  await patchQueueItem(id, { status: 'pending', nextRetryAt: undefined, lastError: undefined });
}

export async function retryFailedSyncMutations(): Promise<void> {
  const failed = (await getPendingSyncMutations()).filter(
    (item) => item.status === 'error' || item.status === 'retry' || item.status === 'failed'
  );
  for (const item of failed) await retrySyncMutation(item.id);
}

export async function discardSyncMutation(id: string): Promise<void> {
  const idb = await openOfflineDB();
  if (!idb) {
    writeFallbackQueue(readFallbackQueue().filter((item) => item.id !== id));
    return;
  }
  try {
    const tx = idb.transaction(STORE_QUEUE, 'readwrite');
    tx.objectStore(STORE_QUEUE).delete(id);
    await txComplete(tx);
  } catch {
    // Ignore.
  }
}

async function pruneOldSyncedItems(keepMax = 40): Promise<void> {
  const idb = await openOfflineDB();
  if (!idb) {
    const fallback = readFallbackQueue();
    const synced = fallback
      .filter((item) => item.status === 'synced')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const staleIds = new Set(synced.slice(keepMax).map((item) => item.id));
    writeFallbackQueue(fallback.filter((item) => !staleIds.has(item.id)));
    return;
  }
  try {
    const tx = idb.transaction(STORE_QUEUE, 'readwrite');
    const store = tx.objectStore(STORE_QUEUE);
    const all = ((await requestToPromise(store.getAll())) as SyncQueueItem[]).map(normalizeQueueItem);
    const synced = all
      .filter((item) => item.status === 'synced')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    for (const stale of synced.slice(keepMax)) store.delete(stale.id);
    await txComplete(tx);
  } catch {
    // Ignore.
  }
}

export async function getIdMappings(): Promise<Record<string, string>> {
  return (await getKv<Record<string, string>>('sync_id_map'))?.value ?? {};
}

async function remapStoredDatabase(mappings: Record<string, string>): Promise<ERPDatabase | null> {
  if (Object.keys(mappings).length === 0) return null;
  const snapshot = await getKv<ERPDatabase>('erp_db_snapshot');
  if (!snapshot?.value) return null;
  const mapped = replaceIdReferences(snapshot.value, mappings);
  await setKv('erp_db_snapshot', mapped);
  mirrorLocalFallback(mapped);
  return mapped;
}

async function registerIdMapping(tempId: string, remoteId: string): Promise<Record<string, string>> {
  if (!tempId || !remoteId || tempId === remoteId) return getIdMappings();
  const mappings = { ...(await getIdMappings()), [tempId]: remoteId };
  await setKv('sync_id_map', mappings);

  const idb = await openOfflineDB();
  if (idb) {
    try {
      const tx = idb.transaction(STORE_QUEUE, 'readwrite');
      const store = tx.objectStore(STORE_QUEUE);
      const all = ((await requestToPromise(store.getAll())) as SyncQueueItem[]).map(normalizeQueueItem);
      for (const item of all) {
        const payload = replaceIdReferences(item.payload, mappings);
        const entityId = mappings[item.entityId] ?? item.entityId;
        const followUp = item.followUp
          ? {
              ...item.followUp,
              entityId: mappings[item.followUp.entityId ?? item.entityId] ?? (item.followUp.entityId ?? item.entityId),
              payload: replaceIdReferences(item.followUp.payload, mappings),
            }
          : undefined;
        if (payload !== item.payload || entityId !== item.entityId || followUp !== item.followUp) {
          store.put({ ...item, payload, entityId, followUp });
        }
      }
      await txComplete(tx);
    } catch {
      // The mapping is still persisted and will be applied on the next flush.
    }
  }
  await remapStoredDatabase(mappings);
  return mappings;
}

function resolveQueuedItem(item: SyncQueueItem, mappings: Record<string, string>): SyncQueueItem {
  return {
    ...item,
    entityId: mappings[item.entityId] ?? item.entityId,
    payload: replaceIdReferences(item.payload, mappings),
  };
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

interface PushResult {
  remoteId?: string;
  remoteRow?: Record<string, unknown>;
  remoteWins?: boolean;
}

async function pushItemToSupabase(item: SyncQueueItem): Promise<PushResult> {
  if (!isSupabaseConfigured || !supabase) throw new Error('Supabase non configuré.');
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) throw new Error('Session Supabase requise.');

  const mappings = await getIdMappings();
  const resolved = resolveQueuedItem(item, mappings);
  const table = ENTITY_TABLES[resolved.entity];
  const payload = resolved.payload;
  const localId = item.localId ?? String(payload.localId ?? payload.id ?? resolved.entityId);
  const clientUpdatedAt = resolved.clientUpdatedAt;

  const queuedPaymentMethod = String(payload.paymentMethod ?? '').toLowerCase();
  const queuedProvider = String(payload.provider ?? '').toLowerCase();
  const isCashSubscription = resolved.entity === 'subscription'
    && (queuedPaymentMethod === 'cash' || queuedProvider === 'cash');

  // Cash subscription creation is replayed through the same transactional RPC as
  // the online modal. This preserves offline retry/idempotency without writing a
  // directly approved row or bypassing the admin reference workflow.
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

    // A UUID in an old queue item denotes an already-remote row, not a new local request.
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
      if (localId !== remoteId) await registerIdMapping(localId, remoteId);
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
    if (localId !== remoteId) await registerIdMapping(localId, remoteId);
    const remoteRow = await findById('subscription_requests', remoteId);
    return {
      remoteId,
      remoteRow: remoteRow ?? { ...request, id: remoteId },
      // Reconcile the authoritative row even when this is the first successful RPC.
      remoteWins: true,
    };
  }

  if (resolved.action === 'create') {
    const row = toSupabaseRow(resolved.entity, payload);
    row.local_id = localId;
    if (hasUnresolvedTemporaryId(row)) {
      throw new Error('Une référence locale est encore en attente de synchronisation.');
    }

    // local_id makes retries idempotent, including a lost network response.
    const existing = await findByLocalId(table, localId);
    if (existing) {
      const remoteId = String(existing.id);
      if (localId !== remoteId) await registerIdMapping(localId, remoteId);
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
    if (localId !== remoteId) await registerIdMapping(localId, remoteId);
    return { remoteId, remoteRow: data as Record<string, unknown> };
  }

  let remoteId = isUuid(resolved.entityId) ? resolved.entityId : mappings[resolved.entityId];
  let remoteRow = remoteId ? await findById(table, remoteId) : null;
  if (!remoteRow && !isUuid(localId)) {
    const byLocalId = await findByLocalId(table, localId);
    if (byLocalId) {
      remoteRow = byLocalId;
      remoteId = String(byLocalId.id);
      if (localId !== remoteId) await registerIdMapping(localId, remoteId);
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

async function finishSyncItem(
  item: SyncQueueItem,
  outcome: 'synced' | 'error',
  error?: unknown
): Promise<void> {
  const current = await getSyncMutationById(item.id);
  // A retry/discard or a newer attempt must not be overwritten by this flush.
  if (!current || current.status !== 'syncing' || current.clientUpdatedAt !== item.clientUpdatedAt) return;

  if (outcome === 'error') {
    const nextRetries = current.retries + 1;
    const maxRetries = current.maxRetries ?? MAX_SYNC_RETRIES;
    if (error instanceof SyncConflictError) {
      await patchQueueItem(item.id, {
        status: 'conflict',
        retries: nextRetries,
        nextRetryAt: undefined,
        lastError: error.message,
      });
      return;
    }
    const permanentlyFailed = nextRetries >= maxRetries;
    const backoffMs = Math.min(1_000 * 2 ** Math.min(nextRetries, 6), 60_000);
    await patchQueueItem(item.id, {
      status: permanentlyFailed ? 'failed' : 'error',
      retries: nextRetries,
      nextRetryAt: permanentlyFailed ? undefined : new Date(Date.now() + backoffMs).toISOString(),
      lastError: error instanceof Error ? error.message : 'Erreur réseau',
    });
    return;
  }

  if (!current.followUp) {
    await patchQueueItem(item.id, { status: 'synced', lastError: undefined });
    return;
  }

  // The request which just succeeded is complete. Promote the latest local
  // mutation to pending; it will be sent by the next serialized flush.
  const mappings = await getIdMappings();
  const followUp = current.followUp;
  const followUpEntityId = followUp.entityId ?? current.entityId;
  await updateQueueItem({
    ...current,
    ...followUp,
    id: current.id,
    entityId: mappings[followUpEntityId] ?? followUpEntityId,
    localId: current.localId ?? followUpEntityId,
    createdAt: current.createdAt,
    retries: current.retries,
    status: 'pending',
    lastError: undefined,
    payload: replaceIdReferences(followUp.payload, mappings),
    clientUpdatedAt: followUp.clientUpdatedAt ?? new Date().toISOString(),
    followUp: undefined,
  });
}

async function flushSyncQueueInternal(): Promise<FlushSyncResult> {
  const pending = await getPendingSyncMutations();
  const emptyResult = (lastSyncedAt: string | null = null): FlushSyncResult => ({
    syncedCount: 0,
    failedCount: 0,
    remainingCount: pending.length,
    lastSyncedAt,
    idMappings: {},
    remoteChanges: [],
  });

  if (typeof navigator !== 'undefined' && !navigator.onLine) return emptyResult();
  if (!isSupabaseConfigured || !supabase) return emptyResult();
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) return emptyResult();

  let syncedCount = 0;
  let failedCount = 0;
  const remoteChanges: RemoteSyncChange[] = [];

  const sessionUserId = sessionData.session.user.id;
  for (const original of pending) {
    // Isolation multi-utilisateurs : ne jamais rejouer la mutation d'un autre compte.
    if (original.userId && original.userId !== sessionUserId) continue;
    // Respecter le statut conflict / failed permanent jusqu'à intervention manuelle.
    if (original.status === 'conflict' || original.status === 'failed') continue;
    // Respecter le backoff exponentiel sur les erreurs temporaires.
    if (original.nextRetryAt && Date.parse(original.nextRetryAt) > Date.now()) continue;

    const item = resolveQueuedItem(original, await getIdMappings());
    // Persist the in-flight state so an interrupted flush is retried after reload.
    await patchQueueItem(item.id, { status: 'syncing', lastError: undefined });
    try {
      const result = await pushItemToSupabase(item);
      await finishSyncItem(item, 'synced');
      syncedCount += 1;
      if (result.remoteWins && result.remoteRow) {
        remoteChanges.push({
          entity: item.entity,
          id: result.remoteId ?? String(result.remoteRow.id),
          localId: item.localId ?? item.entityId,
          row: result.remoteRow,
        });
      }
    } catch (err) {
      failedCount += 1;
      await finishSyncItem(item, 'error', err);
    }
  }

  const mappings = await getIdMappings();
  await remapStoredDatabase(mappings);
  const nowIso = new Date().toISOString();
  const remaining = await getPendingSyncMutations();
  const prevMeta = (await getKv<OfflineMeta>('sync_meta'))?.value ?? readLocalFallback().meta;
  const nextMeta: OfflineMeta = {
    schemaVersion: DB_VERSION,
    lastSavedAt: prevMeta.lastSavedAt,
    lastSyncedAt: failedCount === 0 && remaining.length === 0 ? nowIso : prevMeta.lastSyncedAt,
  };
  await setKv('sync_meta', nextMeta);
  await pruneOldSyncedItems(40);

  return {
    syncedCount,
    failedCount,
    remainingCount: remaining.length,
    lastSyncedAt: nextMeta.lastSyncedAt,
    idMappings: mappings,
    remoteChanges,
  };
}

let activeFlush: Promise<FlushSyncResult> | null = null;

/** Serialize flushes across manual, online and automatic callers. */
export function flushSyncQueue(): Promise<FlushSyncResult> {
  if (activeFlush) return activeFlush;
  const operation = flushSyncQueueInternal().finally(() => {
    if (activeFlush === operation) activeFlush = null;
  });
  activeFlush = operation;
  return operation;
}

// Kept for callers which used the old fallback constant directly.
export { INITIAL_DB };
