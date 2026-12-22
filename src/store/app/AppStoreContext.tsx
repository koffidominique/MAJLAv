import type { Session } from '@supabase/supabase-js';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import type { ERPDatabase, PlanId, PowerUpEvent } from '../../types';
import { loadDatabase } from '../erpStore';
import type { TicketPage, TicketQuery } from '../supabaseRepository';
import { authReducer, initialAuthState } from './authStore';
import { financeReducer, initialFinanceState } from './financeStore';
import { initialLoyaltyState, loyaltyReducer } from './loyaltyStore';
import { initialOperationsState, operationsReducer } from './operationsStore';
import { selectErpDatabase } from './selectors';
import { initialSaasState, saasReducer } from './saasStore';
import { initialStationState, stationReducer } from './stationStore';
import { getInitialTheme, initialUiState, THEME_STORAGE_KEY, uiReducer } from './uiStore';
import type {
  AppAction,
  AppModal,
  AppState,
  AppTheme,
  AuthSliceState,
  FinanceSliceState,
  LoyaltySliceState,
  OperationsSliceState,
  SaasSliceState,
  StationSliceState,
  UiSliceState,
} from './types';

export function createInitialAppState(initialUserId: string | null = null): AppState {
  const database = loadDatabase();
  return {
    auth: {
      ...initialAuthState,
      users: database.users,
      currentUserId: initialUserId,
      sessionStatus: initialUserId ? 'authenticated' : 'unauthenticated',
    },
    station: {
      ...initialStationState,
      stations: database.stations,
      bays: database.bays,
      washers: database.washers,
      managerInvites: database.managerInvites,
    },
    operations: {
      ...initialOperationsState,
      tickets: database.tickets,
      tasks: database.tasks,
      auditEntries: database.auditEntries,
    },
    finance: {
      ...initialFinanceState,
      inventory: database.inventory,
      cashSessions: database.cashSessions,
      expenses: database.expenses,
      payrollEntries: database.payrollEntries,
    },
    loyalty: {
      ...initialLoyaltyState,
      clients: database.clients,
      fleetAccounts: database.fleetAccounts,
      fleetInvoices: database.fleetInvoices,
    },
    saas: {
      ...initialSaasState,
      subscriptionRequests: database.subscriptionRequests,
      supportTickets: database.supportTickets,
      paymentIntents: database.paymentIntents,
    },
    ui: { ...initialUiState, nowMs: Date.now(), theme: getInitialTheme() },
  };
}

/** Split a complete ERP snapshot into its domain slices. */
export function replaceDatabaseInState(state: AppState, database: ERPDatabase): AppState {
  const stationChanged = state.station.stations !== database.stations
    || state.station.bays !== database.bays
    || state.station.washers !== database.washers
    || state.station.managerInvites !== database.managerInvites;
  const operationsChanged = state.operations.tickets !== database.tickets
    || state.operations.tasks !== database.tasks
    || state.operations.auditEntries !== database.auditEntries;
  const financeChanged = state.finance.inventory !== database.inventory
    || state.finance.cashSessions !== database.cashSessions
    || state.finance.expenses !== database.expenses
    || state.finance.payrollEntries !== database.payrollEntries;
  const loyaltyChanged = state.loyalty.clients !== database.clients
    || state.loyalty.fleetAccounts !== database.fleetAccounts
    || state.loyalty.fleetInvoices !== database.fleetInvoices;
  const saasChanged = state.saas.subscriptionRequests !== database.subscriptionRequests
    || state.saas.supportTickets !== database.supportTickets
    || state.saas.paymentIntents !== database.paymentIntents;

  const auth = state.auth.users === database.users
    ? state.auth
    : { ...state.auth, users: database.users };
  if (auth === state.auth && !stationChanged && !operationsChanged && !financeChanged
    && !loyaltyChanged && !saasChanged) return state;

  return {
    ...state,
    auth,
    station: stationChanged ? {
      ...state.station,
      stations: database.stations,
      bays: database.bays,
      washers: database.washers,
      managerInvites: database.managerInvites,
    } : state.station,
    operations: operationsChanged ? {
      ...state.operations,
      tickets: database.tickets,
      tasks: database.tasks,
      auditEntries: database.auditEntries,
    } : state.operations,
    finance: financeChanged ? {
      ...state.finance,
      inventory: database.inventory,
      cashSessions: database.cashSessions,
      expenses: database.expenses,
      payrollEntries: database.payrollEntries,
    } : state.finance,
    loyalty: loyaltyChanged ? {
      ...state.loyalty,
      clients: database.clients,
      fleetAccounts: database.fleetAccounts,
      fleetInvoices: database.fleetInvoices,
    } : state.loyalty,
    saas: saasChanged ? {
      ...state.saas,
      subscriptionRequests: database.subscriptionRequests,
      supportTickets: database.supportTickets,
      paymentIntents: database.paymentIntents,
    } : state.saas,
  };
}

export function appReducer(state: AppState, action: AppAction): AppState {
  if (action.type === 'database/update') {
    return replaceDatabaseInState(state, action.updater(selectErpDatabase(state)));
  }

  const auth = authReducer(state.auth, action);
  const station = stationReducer(state.station, action);
  const operations = operationsReducer(state.operations, action);
  const finance = financeReducer(state.finance, action);
  const loyalty = loyaltyReducer(state.loyalty, action);
  const saas = saasReducer(state.saas, action);
  const ui = uiReducer(state.ui, action);
  if (auth === state.auth && station === state.station && operations === state.operations
    && finance === state.finance && loyalty === state.loyalty && saas === state.saas && ui === state.ui) {
    return state;
  }
  return { ...state, auth, station, operations, finance, loyalty, saas, ui };
}

export interface AppStoreApi {
  getState: () => AppState;
  dispatch: Dispatch<AppAction>;
  subscribe: (listener: () => void) => () => void;
}

/** Create an isolated external store so components can subscribe to selected state. */
export function createAppStore(initialState: AppState): AppStoreApi {
  let state = initialState;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    dispatch: (action) => {
      const nextState = appReducer(state, action);
      if (nextState === state) return;
      state = nextState;
      [...listeners].forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const AppStoreContext = createContext<AppStoreApi | null>(null);

function AppStoreEffects() {
  const theme = useAppSelector((state) => state.ui.theme);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const isDark = theme === 'dark';
    const isContrast = theme === 'contrast';
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', isDark ? '#020617' : isContrast ? '#ffffff' : '#0f172a');
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage access errors in restricted previews
    }
  }, [theme]);
  return null;
}

export function AppStoreProvider({
  children,
  initialUserId = null,
}: {
  children: ReactNode;
  initialUserId?: string | null;
}) {
  const [store] = useState(() => createAppStore(createInitialAppState(initialUserId)));
  return (
    <AppStoreContext.Provider value={store}>
      <AppStoreEffects />
      {children}
    </AppStoreContext.Provider>
  );
}

/** Compare flat selector results to keep derived object selections referentially stable. */
export function shallowEqual<T extends object>(previous: T, next: T): boolean {
  if (Object.is(previous, next)) return true;
  const previousKeys = Object.keys(previous) as Array<keyof T>;
  const nextKeys = Object.keys(next) as Array<keyof T>;
  return previousKeys.length === nextKeys.length
    && previousKeys.every((key) => Object.hasOwn(next, key) && Object.is(previous[key], next[key]));
}

export function useAppSelector<T>(
  selector: (state: AppState) => T,
  isEqual: (previous: T, next: T) => boolean = Object.is
): T {
  const store = useContext(AppStoreContext);
  if (!store) throw new Error('useAppSelector must be used inside AppStoreProvider');
  const selectorRef = useRef(selector);
  const equalityRef = useRef(isEqual);
  const cacheRef = useRef<{
    state: AppState;
    selector: typeof selector;
    equality: typeof isEqual;
    value: T;
  } | null>(null);
  selectorRef.current = selector;
  equalityRef.current = isEqual;

  const getSnapshot = useMemo(() => () => {
    const state = store.getState();
    const currentSelector = selectorRef.current;
    const cached = cacheRef.current;
    const currentEquality = equalityRef.current;
    if (cached?.state === state && cached.selector === currentSelector
      && cached.equality === currentEquality) return cached.value;

    const nextValue = currentSelector(state);
    const value = cached && currentEquality(cached.value, nextValue) ? cached.value : nextValue;
    cacheRef.current = { state, selector: currentSelector, equality: currentEquality, value };
    return value;
  }, [store]);

  return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot);
}

/** Compatibility hook for consumers that intentionally need the complete state. */
export function useAppStore(): AppState {
  return useAppSelector((state) => state);
}

/** Select a single domain slice so components re-render only on that slice. */
export function useAuthStore(): AuthSliceState {
  return useAppSelector((state) => state.auth);
}

export function useStationStore(): StationSliceState {
  return useAppSelector((state) => state.station);
}

export function useOperationsStore(): OperationsSliceState {
  return useAppSelector((state) => state.operations);
}

export function useFinanceStore(): FinanceSliceState {
  return useAppSelector((state) => state.finance);
}

export function useLoyaltyStore(): LoyaltySliceState {
  return useAppSelector((state) => state.loyalty);
}

export function useSaasStore(): SaasSliceState {
  return useAppSelector((state) => state.saas);
}

export function useUiStore(): UiSliceState {
  return useAppSelector((state) => state.ui);
}

const selectErpDatabaseSlice = (state: AppState): ERPDatabase => selectErpDatabase(state);

/** Build the persistence snapshot from the store without subscribing to the full state. */
export function useErpDatabaseFromStore(): ERPDatabase {
  return useAppSelector(selectErpDatabaseSlice, shallowEqual);
}

export function useAppDispatch(): Dispatch<AppAction> {
  const store = useContext(AppStoreContext);
  if (!store) throw new Error('useAppDispatch must be used inside AppStoreProvider');
  return store.dispatch;
}

function stateAction<T>(value: SetStateAction<T>, current: T): T {
  return typeof value === 'function' ? (value as (previous: T) => T)(current) : value;
}

/**
 * Typed domain actions plus the atomic ERP adapter. `setDb` remains for remote
 * snapshots and transactions that intentionally update several slices.
 */
export function useAppActions() {
  const dispatch = useAppDispatch();
  return useMemo(() => ({
    setDb: (update: SetStateAction<ERPDatabase>) => dispatch({
      type: 'database/update',
      updater: (database) => stateAction(update, database),
    }),
    updateAuth: (update: SetStateAction<AppState['auth']>) => dispatch({
      type: 'auth/update', updater: (current) => stateAction(update, current),
    }),
    updateStation: (update: SetStateAction<AppState['station']>) => dispatch({
      type: 'station/update', updater: (current) => stateAction(update, current),
    }),
    updateOperations: (update: SetStateAction<AppState['operations']>) => dispatch({
      type: 'operations/update', updater: (current) => stateAction(update, current),
    }),
    updateFinance: (update: SetStateAction<AppState['finance']>) => dispatch({
      type: 'finance/update', updater: (current) => stateAction(update, current),
    }),
    updateLoyalty: (update: SetStateAction<AppState['loyalty']>) => dispatch({
      type: 'loyalty/update', updater: (current) => stateAction(update, current),
    }),
    updateSaas: (update: SetStateAction<AppState['saas']>) => dispatch({
      type: 'saas/update', updater: (current) => stateAction(update, current),
    }),
    setCurrentUserId: (update: SetStateAction<string | null>) => dispatch({
      type: 'auth/setUser',
      updater: (current) => stateAction(update, current),
    }),
    setAuthSession: (session: Session | null) => dispatch({ type: 'auth/setSession', session }),
    signOut: () => dispatch({ type: 'auth/signOut' }),
    setSelectedStationId: (update: SetStateAction<string>) => dispatch({
      type: 'station/setActive',
      updater: (current) => stateAction(update, current),
    }),
    setTicketQuery: (update: SetStateAction<TicketQuery>) => dispatch({
      type: 'operations/setTicketQuery',
      updater: (current) => stateAction(update, current),
    }),
    setTicketPage: (page: TicketPage | null) => dispatch({ type: 'operations/setTicketPage', page }),
    setTicketLoading: (loading: boolean) => dispatch({ type: 'operations/setTicketLoading', loading }),
    setTicketError: (error: string | null) => dispatch({ type: 'operations/setTicketError', error }),
    setTicketRefreshKey: (update: SetStateAction<number>) => dispatch({
      type: 'operations/setTicketRefreshKey',
      updater: (current) => stateAction(update, current),
    }),
    setNewTicketOpen: (open: boolean) => dispatch({ type: 'ui/setNewTicketOpen', open }),
    setNewTicketPlate: (plate: string) => dispatch({ type: 'operations/setNewTicketPlate', plate }),
    setScannerOpen: (open: boolean) => dispatch({ type: 'ui/setScannerOpen', open }),
    setAuditTicketId: (ticketId: string | null) => dispatch({ type: 'ui/setAuditTicket', ticketId }),
    setSelectedClientId: (clientId: string | null) => dispatch({ type: 'loyalty/setSelectedClient', clientId }),
    setSelectedOffer: (offer: Extract<PlanId, 'starter' | 'pro'>) => dispatch({ type: 'saas/setSelectedOffer', offer }),
    setMobileMenuOpen: (open: boolean) => dispatch({ type: 'ui/setMobileMenu', open }),
    setModal: (modal: AppModal, ticketId: string | null = null) => dispatch({
      type: 'ui/setModal', modal, ticketId,
    }),
    setToast: (toast: PowerUpEvent | null) => dispatch({ type: 'ui/setToast', toast }),
    setNowMs: (nowMs: number) => dispatch({ type: 'ui/setNowMs', nowMs }),
    setIdbHydrated: (hydrated: boolean) => dispatch({ type: 'ui/setIdbHydrated', hydrated }),
    setNotificationsOpen: (open: boolean) => dispatch({ type: 'ui/setNotificationsOpen', open }),
    setTheme: (theme: AppTheme) => dispatch({ type: 'ui/setTheme', theme }),
  }), [dispatch]);
}
