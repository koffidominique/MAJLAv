import type { TicketStatus } from '../../types';
import type { AppAction, OperationsSliceState } from './types';

export const initialOperationsState: OperationsSliceState = {
  tickets: [],
  tasks: [],
  auditEntries: [],
  ticketQuery: { page: 1, pageSize: 50 },
  ticketPage: null,
  ticketLoading: false,
  ticketError: null,
  ticketRefreshKey: 0,
  newTicketInitialPlate: '',
};

const TICKET_QUERY_FIELDS = [
  'stationId', 'fromDate', 'toDate', 'plate', 'search', 'status', 'paymentMethod', 'page', 'pageSize',
] as const;

function sameTicketQuery(previous: OperationsSliceState['ticketQuery'], next: OperationsSliceState['ticketQuery']) {
  return TICKET_QUERY_FIELDS.every((field) => previous[field] === next[field]);
}

const ACTIVE_TICKET_STATUSES: ReadonlySet<TicketStatus> = new Set([
  'waiting', 'washing', 'drying', 'ready',
]);

export function selectStationTickets(state: { operations: OperationsSliceState }, stationId: string) {
  return state.operations.tickets.filter((ticket) => ticket.stationId === stationId);
}

export function selectActiveTickets(state: { operations: OperationsSliceState }, stationId?: string) {
  return state.operations.tickets.filter((ticket) =>
    ACTIVE_TICKET_STATUSES.has(ticket.status) && (!stationId || ticket.stationId === stationId)
  );
}

export function selectTicketHistory(state: { operations: OperationsSliceState }, stationId?: string) {
  return state.operations.tickets.filter((ticket) =>
    !ACTIVE_TICKET_STATUSES.has(ticket.status) && (!stationId || ticket.stationId === stationId)
  );
}

export function selectStationTasks(state: { operations: OperationsSliceState }, stationId: string) {
  return state.operations.tasks.filter((task) => task.stationId === stationId);
}

/** Derive a live timer from the persisted ticket instead of duplicating timer state. */
export function selectTicketTimer(
  state: { operations: OperationsSliceState },
  ticketId: string,
  nowMs: number
) {
  const ticket = state.operations.tickets.find((item) => item.id === ticketId);
  if (!ticket?.startedAt) return null;
  const startedAt = Date.parse(ticket.startedAt);
  if (!Number.isFinite(startedAt)) return null;
  const elapsedSeconds = Math.max(0, Math.floor((nowMs - startedAt) / 1000));
  const totalSeconds = Math.max(0, ticket.estimatedMinutes * 60);
  return {
    elapsedSeconds,
    remainingSeconds: Math.max(0, totalSeconds - elapsedSeconds),
    isOverdue: elapsedSeconds > totalSeconds,
  };
}

export function operationsReducer(state: OperationsSliceState, action: AppAction): OperationsSliceState {
  switch (action.type) {
    case 'operations/update':
      return action.updater(state);
    case 'operations/setTicketQuery': {
      const ticketQuery = action.updater(state.ticketQuery);
      return sameTicketQuery(state.ticketQuery, ticketQuery) ? state : { ...state, ticketQuery };
    }
    case 'operations/setTicketPage':
      return state.ticketPage === action.page ? state : { ...state, ticketPage: action.page };
    case 'operations/setTicketLoading':
      return state.ticketLoading === action.loading ? state : { ...state, ticketLoading: action.loading };
    case 'operations/setTicketError':
      return state.ticketError === action.error ? state : { ...state, ticketError: action.error };
    case 'operations/setTicketRefreshKey': {
      const ticketRefreshKey = action.updater(state.ticketRefreshKey);
      return ticketRefreshKey === state.ticketRefreshKey ? state : { ...state, ticketRefreshKey };
    }
    case 'operations/setNewTicketPlate':
      return state.newTicketInitialPlate === action.plate
        ? state
        : { ...state, newTicketInitialPlate: action.plate };
    default: return state;
  }
}
