import { useSyncExternalStore } from 'react';
import {
  discardSyncMutation,
  enqueueSyncMutation,
  enqueueSyncMutations,
  flushSyncQueue,
  getPendingSyncMutations,
  getRecentSyncMutations,
  retryFailedSyncMutations,
  retrySyncMutation,
  type FlushSyncResult,
  type SyncMutationInput,
  type SyncQueueItem,
} from './offlineDb';

export type { SyncQueueItem } from './offlineDb';

export interface SyncQueueStoreState {
  /** Recent journal entries, including synced entries. */
  items: SyncQueueItem[];
  /** Pending, in-flight and failed mutations. */
  pending: SyncQueueItem[];
  pendingCount: number;
  syncing: boolean;
  lastError: string | null;
  lastResult: FlushSyncResult | null;
}

const initialState: SyncQueueStoreState = {
  items: [],
  pending: [],
  pendingCount: 0,
  syncing: false,
  lastError: null,
  lastResult: null,
};

let state: SyncQueueStoreState = initialState;
let refreshSequence = 0;
let flushPromise: Promise<FlushSyncResult> | null = null;
const listeners = new Set<() => void>();

function publish(patch: Partial<SyncQueueStoreState>): void {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): SyncQueueStoreState {
  return state;
}

/** Re-read IndexedDB (or its localStorage fallback) into the observable store. */
export async function refreshSyncQueueStore(): Promise<SyncQueueStoreState> {
  const sequence = ++refreshSequence;
  const [items, pending] = await Promise.all([
    getRecentSyncMutations(50),
    getPendingSyncMutations(),
  ]);
  if (sequence !== refreshSequence) return state;
  publish({
    items,
    pending,
    pendingCount: pending.length,
    lastError:
      pending.find((item) => item.status === 'conflict' || item.status === 'failed' || item.status === 'error')?.lastError ?? null,
  });
  return state;
}

export function useSyncQueueStore(): SyncQueueStoreState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export async function enqueueSyncMutationToStore(input: SyncMutationInput): Promise<SyncQueueItem | null> {
  const item = await enqueueSyncMutation(input);
  await refreshSyncQueueStore();
  return item;
}

export async function enqueueSyncMutationsToStore(inputs: SyncMutationInput[]): Promise<void> {
  await enqueueSyncMutations(inputs);
  await refreshSyncQueueStore();
}

/** Only one flush may mutate the queue at a time. */
export function flushSyncQueueStore(): Promise<FlushSyncResult> {
  if (flushPromise) return flushPromise;
  publish({ syncing: true, lastError: null });
  const operation = (async () => {
    try {
      const result = await flushSyncQueue();
      publish({
        lastResult: result,
        lastError: result.failedCount > 0
          ? `${result.failedCount} opération${result.failedCount > 1 ? 's' : ''} en erreur.`
          : null,
      });
      await refreshSyncQueueStore();
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erreur de synchronisation.';
      publish({ lastError: message });
      await refreshSyncQueueStore();
      throw error;
    } finally {
      publish({ syncing: false });
      flushPromise = null;
    }
  })();
  flushPromise = operation;
  return operation;
}

export async function retrySyncMutationInStore(id: string): Promise<void> {
  if (state.syncing) return;
  await retrySyncMutation(id);
  await refreshSyncQueueStore();
}

export async function retryFailedSyncMutationsInStore(): Promise<void> {
  if (state.syncing) return;
  await retryFailedSyncMutations();
  await refreshSyncQueueStore();
}

export async function discardSyncMutationInStore(id: string): Promise<void> {
  if (state.syncing) return;
  await discardSyncMutation(id);
  await refreshSyncQueueStore();
}

/** A small imperative façade for non-React sync workers and tests. */
export const syncQueueStore = {
  getState: getSnapshot,
  subscribe,
  refresh: refreshSyncQueueStore,
  enqueue: enqueueSyncMutationToStore,
  enqueueMany: enqueueSyncMutationsToStore,
  flush: flushSyncQueueStore,
  retry: retrySyncMutationInStore,
  retryAll: retryFailedSyncMutationsInStore,
  discard: discardSyncMutationInStore,
};
