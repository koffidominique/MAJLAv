import { useCallback, useEffect, useRef } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import {
  getIdMappings,
  getPendingSyncMutations,
  type RemoteSyncChange,
} from '../store/offlineDb';
import { ENTITY_TABLES, replaceIdReferences } from '../store/entityMapper';
import {
  applyRealtimeChange,
  type RealtimeChange,
  type RealtimeTable,
} from '../store/realtime';
import { useOfflineSync } from './useOfflineSync';
import {
  useOfflineChanges,
  useOfflineDatabaseSave,
  useOfflineHydration,
} from './useOfflinePersistence';
import { useSupabaseSessionSync } from './useSupabaseSessionSync';
import { isSupabaseConfigured } from '../lib/supabase';
import { fetchSupabaseDatabase } from '../store/supabaseRepository';
import { useRealtimeSync } from './useRealtimeSync';
import { useServerQuery } from './useServerQuery';
import { erpQueryKeys } from '../lib/queryKeys';
import type { ERPDatabase } from '../types';
import type { AppActions, FireToast } from './appDeps';

export type ReplaceDatabaseWithoutQueue = (
  updater: (previous: ERPDatabase) => ERPDatabase
) => void;

export type MergeRemoteDatabase = (remote: Partial<ERPDatabase>) => Promise<void>;

/** Offline/realtime/server-snapshot bridge — the sync domain of AppContent. */
export interface DatabaseSyncBridgeDeps {
  /** ERP snapshot the offline journal and hydration read from. */
  db: ERPDatabase;
  idbHydrated: boolean;
  currentUserId: string | null;
  queryClient: QueryClient;
  setDb: AppActions['setDb'];
  setCurrentUserId: AppActions['setCurrentUserId'];
  setIdbHydrated: AppActions['setIdbHydrated'];
  setAuthSession: AppActions['setAuthSession'];
  signOut: AppActions['signOut'];
  setMobileMenuOpen: AppActions['setMobileMenuOpen'];
  setTicketRefreshKey: AppActions['setTicketRefreshKey'];
  fireToast: FireToast;
}

export function useDatabaseSyncBridge(deps: DatabaseSyncBridgeDeps) {
  const {
    db,
    idbHydrated,
    currentUserId,
    queryClient,
    setDb,
    setCurrentUserId,
    setIdbHydrated,
    setAuthSession,
    signOut,
    setMobileMenuOpen,
    setTicketRefreshKey,
    fireToast,
  } = deps;
  const previousDbRef = useRef<ERPDatabase | null>(null);
  const previousPendingCountRef = useRef<number | null>(null);
  const suppressQueueRef = useRef(false);

  /** Remote/realtime updates must not become new offline mutations. */
  const replaceDatabaseWithoutQueue = useCallback(
    (updater: (previous: ERPDatabase) => ERPDatabase) => {
      suppressQueueRef.current = true;
      setDb((previous) => {
        const next = updater(previous);
        previousDbRef.current = next;
        return next;
      });
    },
    []
  );

  const mergeRemoteDatabase = useCallback(
    async (remote: Partial<ERPDatabase>) => {
      try {
        const [pending, mappings] = await Promise.all([
          getPendingSyncMutations(),
          getIdMappings(),
        ]);
        replaceDatabaseWithoutQueue((previous) => {
          const base = Object.keys(mappings).length > 0
            ? replaceIdReferences(previous, mappings)
            : previous;
          const pendingEntities = new Set(pending.map((item) => item.entity));
          const remoteOrLocal = <K extends keyof ERPDatabase>(
            key: K,
            entity?: (typeof pending)[number]['entity']
          ): ERPDatabase[K] =>
            entity && pendingEntities.has(entity)
              ? base[key]
              : (remote[key] ?? base[key]);
          return {
            ...base,
            ...remote,
            users: remote.users && remote.users.length > 0 ? remote.users : base.users,
            stations: remoteOrLocal('stations', 'station'),
            bays: remoteOrLocal('bays', 'bay'),
            washers: remoteOrLocal('washers', 'washer'),
            tickets: remoteOrLocal('tickets', 'ticket'),
            inventory: remoteOrLocal('inventory', 'inventory'),
            clients: remoteOrLocal('clients', 'loyalty'),
            tasks: remoteOrLocal('tasks', 'task'),
            subscriptionRequests: remoteOrLocal('subscriptionRequests', 'subscription'),
            supportTickets:
              pendingEntities.has('support') || pendingEntities.has('supportMessage')
                ? base.supportTickets
                : (remote.supportTickets ?? base.supportTickets),
            cashSessions: remoteOrLocal('cashSessions', 'cashSession'),
            expenses: remoteOrLocal('expenses', 'expense'),
            payrollEntries: remoteOrLocal('payrollEntries', 'payroll'),
            managerInvites: remoteOrLocal('managerInvites', 'managerInvite'),
            paymentIntents: remoteOrLocal('paymentIntents', 'paymentIntent'),
            fleetAccounts: remoteOrLocal('fleetAccounts', 'fleetAccount'),
            fleetInvoices: remoteOrLocal('fleetInvoices', 'fleetInvoice'),
            auditEntries: remoteOrLocal('auditEntries', 'auditEntry'),
          };
        });
      } catch {
        // Keep the last good local snapshot if the queue cannot be read.
      }
    },
    [replaceDatabaseWithoutQueue]
  );

  const refreshCashWorkflow = async () => {
    try {
      const remote = await fetchSupabaseDatabase();
      if (remote) await mergeRemoteDatabase(remote);
    } finally {
      if (currentUserId) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: erpQueryKeys.database(currentUserId) }),
          queryClient.invalidateQueries({ queryKey: ['cash-subscription-messages', currentUserId] }),
          queryClient.invalidateQueries({ queryKey: ['cash-subscription-references', currentUserId] }),
        ]);
      }
    }
  };

  const applyRemoteChanges = useCallback(
    (changes: RemoteSyncChange[]) => {
      void Promise.all([getPendingSyncMutations(), getIdMappings()])
        .then(([pending, mappings]) => {
          replaceDatabaseWithoutQueue((previous) => {
            let next = previous;
            for (const change of changes) {
              const table = ENTITY_TABLES[change.entity];
              if (!table) continue;
              next = applyRealtimeChange(
                next,
                { table: table as RealtimeTable, eventType: 'UPDATE', row: change.row },
                pending,
                {
                  ...mappings,
                  ...(change.localId ? { [change.localId]: change.id } : {}),
                }
              );
            }
            return next;
          });
        })
        .catch(() => {
          // The next realtime event or manual sync can reconcile this conflict.
        });
    },
    [replaceDatabaseWithoutQueue]
  );

  const handleRealtimeChange = useCallback(
    (change: RealtimeChange) => {
      void Promise.all([getPendingSyncMutations(), getIdMappings()])
        .then(([pending, mappings]) => {
          if (change.table === 'wash_tickets') {
            setTicketRefreshKey((key) => key + 1);
            void queryClient.invalidateQueries({ queryKey: ['erp', 'tickets'] });
          }
          replaceDatabaseWithoutQueue((previous) =>
            applyRealtimeChange(previous, change, pending, mappings)
          );
          // Keep the React Query snapshot aligned with the incremental local
          // update. This also refreshes profiles after a payment webhook,
          // although profiles are not part of the Realtime publication.
          void queryClient.invalidateQueries({ queryKey: erpQueryKeys.database(currentUserId) });
        })
        .catch(() => {
          // Keep the last good snapshot if a realtime payload cannot be read.
        });
    },
    [replaceDatabaseWithoutQueue, queryClient, currentUserId]
  );

  const offlineSync = useOfflineSync({
    onSynced: (count) => {
      setTicketRefreshKey((key) => key + 1);
      void queryClient.invalidateQueries({ queryKey: ['erp', 'tickets'] });
      void queryClient.invalidateQueries({ queryKey: erpQueryKeys.database(currentUserId) });
      fireToast(
        'Connexion rétablie',
        `${count} opération${count > 1 ? 's' : ''} hors ligne synchronisée${count > 1 ? 's' : ''}.`,
        'success'
      );
    },
    onOffline: () => {
      fireToast(
        'Mode hors ligne activé',
        'Vos actions sont sauvegardées localement sur cet appareil.',
        'warning'
      );
    },
    onIdsResolved: (mappings) => {
      replaceDatabaseWithoutQueue((previous) => replaceIdReferences(previous, mappings));
    },
    onRemoteChanges: applyRemoteChanges,
  });

  useRealtimeSync({
    enabled: isSupabaseConfigured && offlineSync.isOnline && Boolean(currentUserId),
    userId: currentUserId,
    onChange: handleRealtimeChange,
  });

  const databaseQuery = useServerQuery({
    queryKey: erpQueryKeys.database(currentUserId),
    queryFn: fetchSupabaseDatabase,
    enabled: isSupabaseConfigured && offlineSync.isOnline && Boolean(currentUserId),
  });

  useEffect(() => {
    if (databaseQuery.data) void mergeRemoteDatabase(databaseQuery.data);
  }, [databaseQuery.data, mergeRemoteDatabase]);

  useOfflineHydration({
    offlineSync,
    replaceDatabaseWithoutQueue,
    allowLocalSessionRestore: !isSupabaseConfigured,
    setCurrentUserId,
    setIdbHydrated,
  });

  useSupabaseSessionSync({
    currentUserId,
    isOnline: offlineSync.isOnline,
    setAuthSession,
    setCurrentUserId,
    signOut,
    setMobileMenuOpen,
  });

  useOfflineChanges({
    db,
    currentUserId,
    idbHydrated,
    previousDbRef,
    suppressQueueRef,
    offlineSync,
  });

  // Once the offline journal has drained, invalidate and reconcile the cached snapshot.
  useEffect(() => {
    const previousPending = previousPendingCountRef.current;
    previousPendingCountRef.current = offlineSync.pendingCount;
    if (!isSupabaseConfigured || !offlineSync.isOnline || !currentUserId) return;
    if (offlineSync.pendingCount !== 0 || previousPending === null || previousPending === 0) return;
    void queryClient.invalidateQueries({ queryKey: erpQueryKeys.database(currentUserId) });
  }, [currentUserId, offlineSync.isOnline, offlineSync.pendingCount, queryClient]);

  useOfflineDatabaseSave({ db, idbHydrated, offlineSync });

  return {
    offlineSync,
    databaseQuery,
    replaceDatabaseWithoutQueue,
    mergeRemoteDatabase,
    refreshCashWorkflow,
  };
}
