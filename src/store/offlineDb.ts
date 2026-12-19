import type { ERPDatabase } from '../types';
import { INITIAL_DB } from './seedData';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

const DB_NAME = 'lavepro_ci_offline_v1';
const DB_VERSION = 1;
const STORE_KV = 'kv';
const STORE_QUEUE = 'sync_queue';

const LEGACY_LS_KEY = 'lavepro_ci_erp_v3';
const SESSION_LS_KEY = 'lavepro_ci_session_v1';
const META_LS_KEY = 'lavepro_ci_sync_meta_v1';

export type SyncEntity =
  | 'ticket'
  | 'bay'
  | 'loyalty'
  | 'task'
  | 'washer'
  | 'inventory'
  | 'station'
  | 'subscription'
  | 'support';

export type SyncAction = 'create' | 'update' | 'delete';

export type SyncItemStatus = 'pending' | 'synced' | 'error';

export interface SyncQueueItem {
  id: string;
  entity: SyncEntity;
  action: SyncAction;
  label: string;
  payload: Record<string, unknown>;
  createdAt: string;
  retries: number;
  status: SyncItemStatus;
  lastError?: string;
}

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

interface KvRecord<T = unknown> {
  key: string;
  value: T;
  updatedAt: string;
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

      request.onblocked = () => {
        resolve(null);
      };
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
      const parsed = JSON.parse(raw) as ERPDatabase;
      if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.stations)) {
        db = parsed;
      }
    }
    sessionUserId = localStorage.getItem(SESSION_LS_KEY);
    const rawMeta = localStorage.getItem(META_LS_KEY);
    if (rawMeta) {
      meta = { ...meta, ...(JSON.parse(rawMeta) as Partial<OfflineMeta>) };
    }
  } catch {
    // Ignore storage errors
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
    // Ignore quota errors gracefully — IndexedDB remains primary store
  }
}

async function ensurePersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage && typeof navigator.storage.persisted === 'function') {
      const already = await navigator.storage.persisted();
      if (already) return true;
      if (typeof navigator.storage.persist === 'function') {
        return await navigator.storage.persist();
      }
    }
  } catch {
    // Ignore unsupported browsers
  }
  return false;
}

export async function getKv<T>(key: string): Promise<KvRecord<T> | null> {
  const idb = await openOfflineDB();
  if (!idb) return null;
  try {
    const tx = idb.transaction(STORE_KV, 'readonly');
    const store = tx.objectStore(STORE_KV);
    const rec = await requestToPromise(store.get(key));
    return (rec as KvRecord<T> | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function setKv<T>(key: string, value: T): Promise<boolean> {
  const idb = await openOfflineDB();
  if (!idb) return false;
  try {
    const tx = idb.transaction(STORE_KV, 'readwrite');
    tx.objectStore(STORE_KV).put({
      key,
      value,
      updatedAt: new Date().toISOString(),
    } satisfies KvRecord<T>);
    await txComplete(tx);
    return true;
  } catch {
    return false;
  }
}

export async function hydrateOfflineDatabase(): Promise<HydrationResult> {
  const isPersistent = await ensurePersistentStorage();
  const fallback = readLocalFallback();
  const idb = await openOfflineDB();

  if (!idb) {
    return {
      db: fallback.db ?? INITIAL_DB,
      sessionUserId: fallback.sessionUserId,
      meta: fallback.meta,
      pendingCount: 0,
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
      resolvedDb = fallback.db ?? INITIAL_DB;
      await setKv('erp_db_snapshot', resolvedDb);
      mirrorLocalFallback(resolvedDb);
    }

    const resolvedSession =
      sessionRec && sessionRec.value !== undefined ? sessionRec.value : fallback.sessionUserId;
    if (!sessionRec && resolvedSession) {
      await setKv('session_user_id', resolvedSession);
    }

    const resolvedMeta: OfflineMeta = metaRec?.value ?? {
      schemaVersion: DB_VERSION,
      lastSavedAt: dbRec?.updatedAt ?? fallback.meta.lastSavedAt ?? new Date().toISOString(),
      lastSyncedAt: fallback.meta.lastSyncedAt ?? null,
    };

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
      db: fallback.db ?? INITIAL_DB,
      sessionUserId: fallback.sessionUserId,
      meta: fallback.meta,
      pendingCount: 0,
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
    store.put({
      key: 'erp_db_snapshot',
      value: db,
      updatedAt: nowIso,
    } satisfies KvRecord<ERPDatabase>);
    store.put({
      key: 'sync_meta',
      value: nextMeta,
      updatedAt: nowIso,
    } satisfies KvRecord<OfflineMeta>);
    await txComplete(tx);
  } catch {
    // Fallback mirror already saved
  }
  return nextMeta;
}

export async function saveSessionToIDB(userId: string | null): Promise<void> {
  try {
    if (userId) localStorage.setItem(SESSION_LS_KEY, userId);
    else localStorage.removeItem(SESSION_LS_KEY);
  } catch {
    // Ignore
  }
  await setKv('session_user_id', userId);
}

export async function enqueueSyncMutation(
  item: Omit<SyncQueueItem, 'id' | 'createdAt' | 'retries' | 'status'>
): Promise<SyncQueueItem | null> {
  const entry: SyncQueueItem = {
    ...item,
    id: `sq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
    retries: 0,
    status: 'pending',
  };

  const idb = await openOfflineDB();
  if (!idb) return entry;

  try {
    const tx = idb.transaction(STORE_QUEUE, 'readwrite');
    tx.objectStore(STORE_QUEUE).put(entry);
    await txComplete(tx);
    return entry;
  } catch {
    return null;
  }
}

export async function getPendingSyncMutations(): Promise<SyncQueueItem[]> {
  const idb = await openOfflineDB();
  if (!idb) return [];
  try {
    const tx = idb.transaction(STORE_QUEUE, 'readonly');
    const store = tx.objectStore(STORE_QUEUE);
    const all = (await requestToPromise(store.getAll())) as SyncQueueItem[];
    return all
      .filter((x) => x.status === 'pending' || x.status === 'error')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [];
  }
}

export async function getRecentSyncMutations(limit = 20): Promise<SyncQueueItem[]> {
  const idb = await openOfflineDB();
  if (!idb) return [];
  try {
    const tx = idb.transaction(STORE_QUEUE, 'readonly');
    const all = (await requestToPromise(tx.objectStore(STORE_QUEUE).getAll())) as SyncQueueItem[];
    return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  } catch {
    return [];
  }
}

async function updateQueueItem(item: SyncQueueItem): Promise<void> {
  const idb = await openOfflineDB();
  if (!idb) return;
  try {
    const tx = idb.transaction(STORE_QUEUE, 'readwrite');
    tx.objectStore(STORE_QUEUE).put(item);
    await txComplete(tx);
  } catch {
    // Ignore
  }
}

async function pruneOldSyncedItems(keepMax = 40): Promise<void> {
  const idb = await openOfflineDB();
  if (!idb) return;
  try {
    const tx = idb.transaction(STORE_QUEUE, 'readwrite');
    const store = tx.objectStore(STORE_QUEUE);
    const all = (await requestToPromise(store.getAll())) as SyncQueueItem[];
    const synced = all
      .filter((x) => x.status === 'synced')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    for (const stale of synced.slice(keepMax)) {
      store.delete(stale.id);
    }
    await txComplete(tx);
  } catch {
    // Ignore
  }
}

async function pushItemToSupabase(item: SyncQueueItem): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) return;

  const p = item.payload;
  switch (item.entity) {
    case 'task': {
      if (item.action === 'update' && typeof p.id === 'string') {
        const { error } = await supabase
          .from('daily_tasks')
          .update({
            completed: Boolean(p.completed),
            completed_at: p.completedAt ?? null,
          })
          .eq('id', p.id);
        if (error) throw error;
      }
      break;
    }
    case 'inventory': {
      if (item.action === 'update' && typeof p.id === 'string') {
        const { error } = await supabase
          .from('inventory_items')
          .update({
            quantity: Number(p.quantity),
            updated_at: new Date().toISOString(),
          })
          .eq('id', p.id);
        if (error) throw error;
      }
      break;
    }
    case 'loyalty': {
      if (item.action === 'update' && typeof p.id === 'string') {
        const updateBody: Record<string, unknown> = {
          washes_count: Number(p.washesCount),
          last_visit: p.lastVisit ?? new Date().toISOString(),
        };
        if (typeof p.freeWashesRedeemed === 'number') {
          updateBody.free_washes_redeemed = p.freeWashesRedeemed;
        }
        const { error } = await supabase
          .from('fleet_clients')
          .update(updateBody)
          .eq('id', p.id);
        if (error) throw error;
      } else if (item.action === 'delete' && typeof p.id === 'string') {
        const { error } = await supabase.from('fleet_clients').delete().eq('id', p.id);
        if (error) throw error;
      }
      break;
    }
    case 'ticket': {
      if (item.action === 'update' && typeof p.id === 'string') {
        const patch: Record<string, unknown> = {};
        if (typeof p.paid === 'boolean') patch.paid = p.paid;
        if (typeof p.status === 'string') patch.status = p.status;
        if (p.completedAt !== undefined) patch.completed_at = p.completedAt;
        if (Object.keys(patch).length > 0) {
          const { error } = await supabase.from('wash_tickets').update(patch).eq('id', p.id);
          if (error) throw error;
        }
      }
      break;
    }
    default:
      // Other mutations remain safely archived in the local IndexedDB snapshot
      break;
  }
}

export interface FlushSyncResult {
  syncedCount: number;
  failedCount: number;
  remainingCount: number;
  lastSyncedAt: string | null;
}

export async function flushSyncQueue(): Promise<FlushSyncResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const pending = await getPendingSyncMutations();
    return {
      syncedCount: 0,
      failedCount: 0,
      remainingCount: pending.length,
      lastSyncedAt: null,
    };
  }

  const pending = await getPendingSyncMutations();
  let syncedCount = 0;
  let failedCount = 0;

  for (const item of pending) {
    try {
      await pushItemToSupabase(item);
      await updateQueueItem({ ...item, status: 'synced', lastError: undefined });
      syncedCount += 1;
    } catch (err) {
      failedCount += 1;
      await updateQueueItem({
        ...item,
        status: 'error',
        retries: item.retries + 1,
        lastError: err instanceof Error ? err.message : 'Erreur réseau',
      });
    }
  }

  const nowIso = new Date().toISOString();
  const remaining = await getPendingSyncMutations();
  const prevMeta = (await getKv<OfflineMeta>('sync_meta'))?.value ?? readLocalFallback().meta;
  const nextMeta: OfflineMeta = {
    schemaVersion: DB_VERSION,
    lastSavedAt: prevMeta.lastSavedAt,
    lastSyncedAt: failedCount === 0 ? nowIso : prevMeta.lastSyncedAt,
  };
  await setKv('sync_meta', nextMeta);
  await pruneOldSyncedItems(40);

  return {
    syncedCount,
    failedCount,
    remainingCount: remaining.length,
    lastSyncedAt: nextMeta.lastSyncedAt,
  };
}
