import { useCallback, useEffect, useRef, useState } from 'react';
import {
  refreshSyncQueueStore,
  flushSyncQueueStore,
  enqueueSyncMutationToStore,
  enqueueSyncMutationsToStore,
  retrySyncMutationInStore,
  retryFailedSyncMutationsInStore,
  discardSyncMutationInStore,
  syncQueueStore,
  useSyncQueueStore,
} from '../store/syncQueueStore';
import type {
  FlushSyncResult,
  RemoteSyncChange,
  SyncAction,
  SyncEntity,
  SyncMutationInput,
  SyncQueueItem,
} from '../store/offlineDb';

interface Options {
  onSynced?: (syncedCount: number, result?: FlushSyncResult) => void;
  onOffline?: () => void;
  onIdsResolved?: (mappings: Record<string, string>) => void;
  onRemoteChanges?: (changes: RemoteSyncChange[]) => void;
}

export function useOfflineSync(options: Options = {}) {
  const queue = useSyncQueueStore();
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [storageEngine, setStorageEngine] = useState<'indexeddb' | 'localStorage'>('indexeddb');
  const [isPersistent, setIsPersistent] = useState<boolean>(false);

  const optionsRef = useRef(options);
  optionsRef.current = options;

  const refreshQueue = useCallback(async () => {
    await refreshSyncQueueStore();
  }, []);

  const syncNow = useCallback(
    async (silent = false) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await refreshQueue();
        return { syncedCount: 0, remainingCount: queueRef.current.pendingCount };
      }
      const result = await flushSyncQueueStore();
      if (result.lastSyncedAt) setLastSyncedAt(result.lastSyncedAt);
      if (Object.keys(result.idMappings).length > 0) {
        optionsRef.current.onIdsResolved?.(result.idMappings);
      }
      if (result.remoteChanges.length > 0) {
        optionsRef.current.onRemoteChanges?.(result.remoteChanges);
      }
      await refreshQueue();
      if (!silent && result.syncedCount > 0) {
        optionsRef.current.onSynced?.(result.syncedCount, result);
      }
      return { syncedCount: result.syncedCount, remainingCount: result.remainingCount };
    },
    [refreshQueue]
  );

  const scheduleSync = useCallback(() => {
    if (typeof window === 'undefined' || !navigator.onLine) return;
    // Let the IndexedDB snapshot settle before the remote flush.
    window.setTimeout(() => {
      void syncNow(true).catch(() => undefined);
    }, 350);
  }, [syncNow]);

  const enqueueChanges = useCallback(
    async (changes: SyncMutationInput[]) => {
      if (changes.length === 0) return;
      await enqueueSyncMutationsToStore(changes);
      scheduleSync();
    },
    [scheduleSync]
  );

  const enqueueChange = useCallback(
    async (
      entity: SyncEntity,
      action: SyncAction,
      label: string,
      payload: Record<string, unknown>,
      entityId?: string
    ) => {
      await enqueueSyncMutationToStore({ entity, action, label, payload, entityId });
      scheduleSync();
    },
    [scheduleSync]
  );

  const retryItem = useCallback(
    async (id: string) => {
      await retrySyncMutationInStore(id);
      if (navigator.onLine) await syncNow(true).catch(() => undefined);
    },
    [syncNow]
  );

  const retryAllFailed = useCallback(async () => {
    await retryFailedSyncMutationsInStore();
    if (navigator.onLine) await syncNow(true).catch(() => undefined);
  }, [syncNow]);

  const discardItem = useCallback(async (id: string) => {
    await discardSyncMutationInStore(id);
  }, []);

  useEffect(() => {
    void refreshQueue();
  }, [refreshQueue]);

  const queueSignature = queue.pending
    .map((item) => `${item.id}:${item.status}:${item.retries}:${item.clientUpdatedAt}`)
    .join('|');
  const failedItems = queue.pending.filter((item) => item.status === 'error');
  const shouldContinue = Boolean(
    queue.lastResult && queue.lastResult.syncedCount > 0 && queue.lastResult.remainingCount > 0
  );

  useEffect(() => {
    if (!isOnline || queue.syncing || queue.pendingCount === 0) return;
    if (failedItems.length === 0 && !shouldContinue) return;
    const backoffDelay = failedItems.length > 0
      ? Math.min(1_000 * 2 ** Math.max(0, ...failedItems.map((item) => item.retries)), 30_000)
      : 0;
    const now = Date.now();
    const scheduledDeltas = failedItems
      .map((item) => (item.nextRetryAt ? Date.parse(item.nextRetryAt) - now : 0))
      .filter((delta) => Number.isFinite(delta) && delta > 0);
    const delay = scheduledDeltas.length > 0
      ? Math.min(Math.max(backoffDelay, Math.min(...scheduledDeltas)), 60_000)
      : backoffDelay;
    const timer = window.setTimeout(() => {
      void syncNow(true).catch(() => undefined);
    }, delay);
    return () => window.clearTimeout(timer);
    // The signature changes only when a mutation or its retry state changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline, queue.syncing, queue.pendingCount, queueSignature, shouldContinue, syncNow]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void syncNow(false).catch(() => undefined);
    };
    const handleOffline = () => {
      setIsOnline(false);
      optionsRef.current.onOffline?.();
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncNow]);

  return {
    isOnline,
    pendingCount: queue.pendingCount,
    pendingItems: queue.pending as SyncQueueItem[],
    recentItems: queue.items as SyncQueueItem[],
    syncing: queue.syncing,
    lastSyncedAt,
    setLastSyncedAt,
    lastSavedAt,
    setLastSavedAt,
    storageEngine,
    setStorageEngine,
    isPersistent,
    setIsPersistent,
    enqueueChange,
    enqueueChanges,
    syncNow,
    refreshQueue,
    retryItem,
    retryAllFailed,
    discardItem,
    /** Observable queue state for new sync panels and background workers. */
    syncQueue: queue,
    queueStore: syncQueueStore,
  };
}
