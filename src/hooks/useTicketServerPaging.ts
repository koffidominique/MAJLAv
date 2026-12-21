import { useEffect } from 'react';
import type { Station, UserAccount } from '../types';
import type { OwnerTab } from '../router';
import type { AppState } from '../store/app/types';
import type { useAppActions } from '../store/app';
import type { useDatabaseSyncBridge } from './useDatabaseSyncBridge';
import { isSupabaseConfigured } from '../lib/supabase';
import { isUuid } from '../store/entityMapper';
import { fetchSupabaseTicketPage } from '../store/supabaseRepository';
import { erpQueryKeys } from '../lib/queryKeys';
import { useServerQuery } from './useServerQuery';

type TicketPageSetter = ReturnType<typeof useAppActions>['setTicketPage'];
type TicketErrorSetter = ReturnType<typeof useAppActions>['setTicketError'];
type TicketLoadingSetter = ReturnType<typeof useAppActions>['setTicketLoading'];
type ReplaceDatabase = ReturnType<typeof useDatabaseSyncBridge>['replaceDatabaseWithoutQueue'];

interface TicketServerPagingDeps {
  activeTab: OwnerTab;
  activeStation: Station | null;
  currentUser: UserAccount | null;
  isOnline: boolean;
  ticketQuery: AppState['operations']['ticketQuery'];
  ticketRefreshKey: number;
  setTicketPage: TicketPageSetter;
  setTicketError: TicketErrorSetter;
  setTicketLoading: TicketLoadingSetter;
  replaceDatabaseWithoutQueue: ReplaceDatabase;
}

interface TicketServerPagingResult {
  serverTicketsMode: boolean;
}

/**
 * Pagination serveur des tickets (Supabase) : active le mode serveur selon le
 * contexte, interroge la page courante et applique le résultat à la base
 * locale sans passer par la file de synchronisation.
 */
export function useTicketServerPaging({
  activeTab,
  activeStation,
  currentUser,
  isOnline,
  ticketQuery,
  ticketRefreshKey,
  setTicketPage,
  setTicketError,
  setTicketLoading,
  replaceDatabaseWithoutQueue,
}: TicketServerPagingDeps): TicketServerPagingResult {
  const serverTicketsMode =
    isSupabaseConfigured &&
    isOnline &&
    activeTab === 'tickets' &&
    Boolean(activeStation && isUuid(activeStation.id)) &&
    Boolean(currentUser);

  const ticketStationId = serverTicketsMode && activeStation ? activeStation.id : undefined;
  const ticketServerQuery = useServerQuery({
    queryKey: [...erpQueryKeys.tickets(ticketStationId, ticketQuery), ticketRefreshKey],
    queryFn: () => {
      if (!ticketStationId) return Promise.reject(new Error('Station requise.'));
      return fetchSupabaseTicketPage({ ...ticketQuery, stationId: ticketStationId });
    },
    enabled: serverTicketsMode && Boolean(ticketStationId),
  });

  useEffect(() => {
    if (!serverTicketsMode || !activeStation) {
      setTicketPage(null);
      setTicketError(null);
      setTicketLoading(false);
      return;
    }
    setTicketLoading(ticketServerQuery.isFetching);
    setTicketError(ticketServerQuery.errorMessage);
    if (ticketServerQuery.data) {
      const page = ticketServerQuery.data;
      setTicketPage(page);
      replaceDatabaseWithoutQueue((previous) => ({
        ...previous,
        tickets: [
          ...page.tickets.filter((ticket) => !previous.tickets.some((local) => local.id === ticket.id)),
          ...previous.tickets,
        ],
      }));
    } else if (ticketServerQuery.state === 'empty') {
      setTicketPage(null);
    }
  }, [
    serverTicketsMode,
    activeStation?.id,
    ticketServerQuery.data,
    ticketServerQuery.errorMessage,
    ticketServerQuery.isFetching,
    ticketServerQuery.state,
    replaceDatabaseWithoutQueue,
    setTicketPage,
    setTicketError,
    setTicketLoading,
  ]);

  return { serverTicketsMode };
}
