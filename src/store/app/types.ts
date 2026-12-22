import type { Session } from '@supabase/supabase-js';
import type {
  AuditEntry,
  Bay,
  CashSession,
  ERPDatabase,
  Expense,
  FleetAccount,
  FleetClient,
  FleetInvoice,
  InventoryItem,
  ManagerInvite,
  PaymentIntent,
  PayrollEntry,
  PlanId,
  PowerUpEvent,
  Station,
  SupportTicket,
  DailyTask,
  SubscriptionRequest,
  UserAccount,
  WashTicket,
  Washer,
  WasherAttendance,
  WasherPerformance,
} from '../../types';
import type { TicketPage, TicketQuery } from '../supabaseRepository';

export type AuthSessionStatus = 'loading' | 'authenticated' | 'unauthenticated';
export type AppTheme = 'light' | 'dark' | 'contrast';

export interface AuthSliceState {
  users: UserAccount[];
  currentUserId: string | null;
  sessionStatus: AuthSessionStatus;
  /** Latest Supabase session; null for local/offline demo sessions. */
  session: Session | null;
}

export interface StationSliceState {
  stations: Station[];
  activeStationId: string;
  bays: Bay[];
  washers: Washer[];
  managerInvites: ManagerInvite[];
}

export interface OperationsSliceState {
  tickets: WashTicket[];
  tasks: DailyTask[];
  auditEntries: AuditEntry[];
  ticketQuery: TicketQuery;
  ticketPage: TicketPage | null;
  ticketLoading: boolean;
  ticketError: string | null;
  ticketRefreshKey: number;
  newTicketInitialPlate: string;
}

export interface FinanceSliceState {
  inventory: InventoryItem[];
  cashSessions: CashSession[];
  expenses: Expense[];
  payrollEntries: PayrollEntry[];
  attendances: WasherAttendance[];
  washerPerformances: WasherPerformance[];
}

export interface LoyaltySliceState {
  clients: FleetClient[];
  fleetAccounts: FleetAccount[];
  fleetInvoices: FleetInvoice[];
  selectedClientId: string | null;
}

export interface SaasSliceState {
  subscriptionRequests: SubscriptionRequest[];
  supportTickets: SupportTicket[];
  paymentIntents: PaymentIntent[];
  selectedOffer: Extract<PlanId, 'starter' | 'pro'>;
}

export type AppModal = 'new-ticket' | 'scanner' | 'audit' | 'receipt' | null;

export interface UiSliceState {
  mobileMenuOpen: boolean;
  modal: AppModal;
  modalTicketId: string | null;
  toast: PowerUpEvent | null;
  nowMs: number;
  idbHydrated: boolean;
  notificationsOpen: boolean;
  theme: AppTheme;
}

export interface AppState {
  auth: AuthSliceState;
  station: StationSliceState;
  operations: OperationsSliceState;
  finance: FinanceSliceState;
  loyalty: LoyaltySliceState;
  saas: SaasSliceState;
  ui: UiSliceState;
}

export type AppAction =
  | { type: 'database/update'; updater: (database: ERPDatabase) => ERPDatabase }
  | { type: 'auth/update'; updater: (state: AuthSliceState) => AuthSliceState }
  | { type: 'station/update'; updater: (state: StationSliceState) => StationSliceState }
  | { type: 'operations/update'; updater: (state: OperationsSliceState) => OperationsSliceState }
  | { type: 'finance/update'; updater: (state: FinanceSliceState) => FinanceSliceState }
  | { type: 'loyalty/update'; updater: (state: LoyaltySliceState) => LoyaltySliceState }
  | { type: 'saas/update'; updater: (state: SaasSliceState) => SaasSliceState }
  | { type: 'auth/setUser'; updater: (currentUserId: string | null) => string | null }
  | { type: 'auth/setSession'; session: Session | null }
  | { type: 'auth/signOut' }
  | { type: 'auth/setStatus'; status: AuthSessionStatus }
  | { type: 'station/setActive'; updater: (stationId: string) => string }
  | { type: 'operations/setTicketQuery'; updater: (current: TicketQuery) => TicketQuery }
  | { type: 'operations/setTicketPage'; page: TicketPage | null }
  | { type: 'operations/setTicketLoading'; loading: boolean }
  | { type: 'operations/setTicketError'; error: string | null }
  | { type: 'operations/setTicketRefreshKey'; updater: (current: number) => number }
  | { type: 'ui/setNewTicketOpen'; open: boolean }
  | { type: 'operations/setNewTicketPlate'; plate: string }
  | { type: 'ui/setScannerOpen'; open: boolean }
  | { type: 'ui/setAuditTicket'; ticketId: string | null }
  | { type: 'loyalty/setSelectedClient'; clientId: string | null }
  | { type: 'saas/setSelectedOffer'; offer: Extract<PlanId, 'starter' | 'pro'> }
  | { type: 'ui/setMobileMenu'; open: boolean }
  | { type: 'ui/setModal'; modal: AppModal; ticketId?: string | null }
  | { type: 'ui/setToast'; toast: PowerUpEvent | null }
  | { type: 'ui/setNowMs'; nowMs: number }
  | { type: 'ui/setIdbHydrated'; hydrated: boolean }
  | { type: 'ui/setNotificationsOpen'; open: boolean }
  | { type: 'ui/setTheme'; theme: AppTheme };
