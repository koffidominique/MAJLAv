import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { RealtimeChange, RealtimeTable } from '../store/realtime';

export const REALTIME_TABLES: RealtimeTable[] = [
  'stations',
  'bays',
  'washers',
  'wash_tickets',
  'inventory_items',
  'fleet_clients',
  'daily_tasks',
  'subscription_requests',
  'support_tickets',
  'support_messages',
  'cash_sessions',
  'expenses',
  'payroll_entries',
  'manager_invites',
  'payment_intents',
  'fleet_accounts',
  'fleet_invoices',
  'audit_entries',
];

export type RealtimeSyncStatus = 'disabled' | 'connecting' | 'subscribed' | 'error';

export interface UseRealtimeSyncOptions {
  enabled: boolean;
  userId: string | null;
  onChange: (change: RealtimeChange) => void | Promise<void>;
  onError?: (error: Error) => void;
  onStatusChange?: (status: RealtimeSyncStatus) => void;
}

export interface RealtimeSyncState {
  status: RealtimeSyncStatus;
  retry: () => void;
}

/**
 * Subscribe to all supported Postgres tables and forward each incremental change.
 * The caller applies the change to its store; the existing IndexedDB effect then
 * mirrors that same snapshot without enqueueing a second remote mutation.
 */
export function useRealtimeSync({
  enabled,
  userId,
  onChange,
  onError,
  onStatusChange,
}: UseRealtimeSyncOptions): RealtimeSyncState {
  const [status, setStatus] = useState<RealtimeSyncStatus>('disabled');
  const [retryKey, setRetryKey] = useState(0);
  const callbackRef = useRef(onChange);
  const errorRef = useRef(onError);
  const statusRef = useRef(onStatusChange);
  callbackRef.current = onChange;
  errorRef.current = onError;
  statusRef.current = onStatusChange;

  const updateStatus = useCallback((next: RealtimeSyncStatus) => {
    setStatus(next);
    statusRef.current?.(next);
  }, []);

  const retry = useCallback(() => setRetryKey((key) => key + 1), []);

  useEffect(() => {
    if (!enabled || !userId || !supabase) {
      updateStatus('disabled');
      return;
    }

    const client = supabase;
    let disposed = false;
    let channel: ReturnType<typeof client.channel> | null = null;
    let reconnectTimer: number | undefined;
    let attempt = 0;

    const reportError = (error: Error) => errorRef.current?.(error);

    function scheduleReconnect() {
      if (disposed || reconnectTimer !== undefined) return;
      const delay = Math.min(1_000 * 2 ** attempt, 10_000);
      attempt += 1;
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = undefined;
        connect();
      }, delay);
    }

    function connect() {
      if (disposed) return;
      if (channel) {
        void client.removeChannel(channel);
        channel = null;
      }
      updateStatus('connecting');
      const nextChannel = client.channel(`lavepro-live-${userId}-${retryKey}-${attempt}`);
      channel = nextChannel;

      for (const table of REALTIME_TABLES) {
        nextChannel.on(
          'postgres_changes',
          { event: '*', schema: 'public', table },
          (payload) => {
            const row = (payload.new && Object.keys(payload.new).length > 0 ? payload.new : payload.old) as Record<
              string,
              unknown
            >;
            const change: RealtimeChange = {
              table,
              eventType: payload.eventType as RealtimeChange['eventType'],
              row,
              oldRow: payload.old as Record<string, unknown> | undefined,
            };
            void Promise.resolve(callbackRef.current(change)).catch((error) => {
              reportError(error instanceof Error ? error : new Error('Realtime update failed'));
            });
          }
        );
      }

      nextChannel.subscribe((sessionStatus) => {
        if (disposed) return;
        if (sessionStatus === 'SUBSCRIBED') {
          attempt = 0;
          updateStatus('subscribed');
        }
        if (sessionStatus === 'CHANNEL_ERROR' || sessionStatus === 'TIMED_OUT' || sessionStatus === 'CLOSED') {
          updateStatus('error');
          reportError(new Error(`Canal Realtime ${sessionStatus.toLowerCase()}.`));
          scheduleReconnect();
        }
      });
    }

    connect();
    return () => {
      disposed = true;
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      if (channel) void client.removeChannel(channel);
      updateStatus('disabled');
    };
  }, [enabled, userId, retryKey, updateStatus]);

  return { status, retry };
}

/** Backward-compatible status-only API used by older screens. */
export function useSupabaseRealtime(options: UseRealtimeSyncOptions): RealtimeSyncStatus {
  return useRealtimeSync(options).status;
}
