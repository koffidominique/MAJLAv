import type { TicketQuery } from '../store/supabaseRepository';

/** Central cache keys make invalidation explicit after Realtime/sync events. */
export const erpQueryKeys = {
  all: ['erp'] as const,
  database: (userId: string | null) => ['erp', 'database', userId ?? 'local'] as const,
  tickets: (stationId: string | undefined, query: TicketQuery) =>
    ['erp', 'tickets', stationId ?? null, query] as const,
};

export function invalidateErpCache(client: { invalidateQueries: (filters: { queryKey: readonly unknown[] }) => unknown }, userId?: string | null): Promise<unknown> {
  return Promise.resolve(client.invalidateQueries({ queryKey: userId === undefined ? erpQueryKeys.all : erpQueryKeys.database(userId) }));
}
