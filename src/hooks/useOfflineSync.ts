import { useCallback, useEffect, useRef, useState } from 'react';
import {
  enqueueSyncMutation,
  flushSyncQueue,
  getPendingSyncMutations,
  getRecentSyncMutations,
  type SyncAction,
  type SyncEntity,
  type SyncQueueItem,
} from '../store/offlineDb';

interface Options {
  onSynced?: (syncedCount: number) => void;
  onOffline?: () => void;
}

export function useOfflineSync(options: Options = {}) {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [recentItems, setRecentItems] = useState<SyncQueueItem[]>([]);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [storageEngine, setStorageEngine] = useState<'indexeddb' | 'localStorage'>('indexeddb');
  const [isPersistent, setIsPersistent] = useState<boolean>(false);

  const onSyncedRef = useRef(options.onSynced);
  const onOfflineRef = useRef(options.onOffline);
  onSyncedRef.current = options.onSynced;
  onOfflineRef.current = options.onOffline;

  const refreshQueue = useCallback(async () => {
    const [pending, recent] = await Promise.all([
      getPendingSyncMutations(),
      getRecentSyncMutations(12),
    ]);
    setPendingCount(pending.length);
    setRecentItems(recent);
  }, []);

  const syncNow = useCallback(
    async (silent = false) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await refreshQueue();
        return { syncedCount: 0, remainingCount: pendingCount };
      }
      setSyncing(true);
      try {
        const res = await flushSyncQueue();
        setPendingCount(res.remainingCount);
        if (res.lastSyncedAt) {
          setLastSyncedAt(res.lastSyncedAt);
        }
        await refreshQueue();
        if (!silent && res.syncedCount > 0) {
          onSyncedRef.current?.(res.syncedCount);
        }
        return { syncedCount: res.syncedCount, remainingCount: res.remainingCount };
      } finally {
        setSyncing(false);
      }
    },
    [pendingCount, refreshQueue]
  );

  const enqueueChange = useCallback(
    async (
      entity: SyncEntity,
      action: SyncAction,
      label: string,
      payload: Record<string, unknown>
    ) => {
      await enqueueSyncMutation({ entity, action, label, payload });
      await refreshQueue();
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        // Defer slightly so IDB snapshot settles before remote flush
        window.setTimeout(() => {
          void syncNow(true);
        }, 350);
      }
    },
    [refreshQueue, syncNow]
  );

  useEffect(() => {
    void refreshQueue();
  }, [refreshQueue]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void syncNow(false);
    };
    const handleOffline = () => {
      setIsOnline(false);
      onOfflineRef.current?.();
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
    pendingCount,
    recentItems,
    syncing,
    lastSyncedAt,
    setLastSyncedAt,
    lastSavedAt,
    setLastSavedAt,
    storageEngine,
    setStorageEngine,
    isPersistent,
    setIsPersistent,
    enqueueChange,
    syncNow,
    refreshQueue,
  };
}
