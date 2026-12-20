import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type { ERPDatabase } from '../types';
import { diffDatabases } from '../store/databaseDiff';
import { hydrateOfflineDatabase, saveDatabaseToIDB } from '../store/offlineDb';
import type { useOfflineSync } from './useOfflineSync';

type OfflineSyncController = ReturnType<typeof useOfflineSync>;

interface UseOfflineHydrationOptions {
  offlineSync: OfflineSyncController;
  replaceDatabaseWithoutQueue: (updater: (previous: ERPDatabase) => ERPDatabase) => void;
  allowLocalSessionRestore: boolean;
  setCurrentUserId: Dispatch<SetStateAction<string | null>>;
  setIdbHydrated: (hydrated: boolean) => void;
}

interface UseOfflineChangesOptions {
  db: ERPDatabase;
  currentUserId: string | null;
  idbHydrated: boolean;
  previousDbRef: MutableRefObject<ERPDatabase | null>;
  suppressQueueRef: MutableRefObject<boolean>;
  offlineSync: OfflineSyncController;
}

interface UseOfflineDatabaseSaveOptions {
  db: ERPDatabase;
  idbHydrated: boolean;
  offlineSync: OfflineSyncController;
}

export function useOfflineHydration({
  offlineSync,
  replaceDatabaseWithoutQueue,
  allowLocalSessionRestore,
  setCurrentUserId,
  setIdbHydrated,
}: UseOfflineHydrationOptions): void {
  useEffect(() => {
    let cancelled = false;
    hydrateOfflineDatabase().then((res) => {
      if (cancelled) return;
      replaceDatabaseWithoutQueue(() => res.db);
      if (import.meta.env.DEV && allowLocalSessionRestore && res.sessionUserId) {
        setCurrentUserId(res.sessionUserId);
      }
      offlineSync.setStorageEngine(res.engine);
      offlineSync.setIsPersistent(res.isPersistent);
      offlineSync.setLastSavedAt(res.meta.lastSavedAt);
      offlineSync.setLastSyncedAt(res.meta.lastSyncedAt);
      setIdbHydrated(true);
      void offlineSync.refreshQueue();
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

export function useOfflineChanges({
  db,
  currentUserId,
  idbHydrated,
  previousDbRef,
  suppressQueueRef,
  offlineSync,
}: UseOfflineChangesOptions): void {
  useEffect(() => {
    if (!idbHydrated) return;
    const previous = previousDbRef.current;
    previousDbRef.current = db;
    if (!previous || suppressQueueRef.current) {
      suppressQueueRef.current = false;
      return;
    }
    const changes = diffDatabases(previous, db, currentUserId);
    if (changes.length > 0) void offlineSync.enqueueChanges(changes);
    // The queue function is intentionally read from the current hook render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, idbHydrated, currentUserId]);
}

export function useOfflineDatabaseSave({
  db,
  idbHydrated,
  offlineSync,
}: UseOfflineDatabaseSaveOptions): void {
  useEffect(() => {
    if (!idbHydrated) return;
    let cancelled = false;
    saveDatabaseToIDB(db).then((meta) => {
      if (!cancelled) {
        offlineSync.setLastSavedAt(meta.lastSavedAt);
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, idbHydrated]);
}
