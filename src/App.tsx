import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  LayoutDashboard,
  CarFront,
  ReceiptText,
  Award,
  Users,
  Wallet,
  CreditCard,
  LifeBuoy,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  Plus,
  WifiOff,
  Building2,
  FileBarChart,
  ScanLine,
  Settings2,
  WalletCards,
} from 'lucide-react';
import type {
  AccountStatus,
  Bay,
  CashSession,
  Expense,
  ManagerInvite,
  ManagerPermissions,
  BayStatus,
  ERPDatabase,
  InventoryItem,
  PaymentMethod,
  PayrollEntry,
  PlanId,
  PowerUpEvent,
  SupportPriority,
  SupportStatus,
  StationPricing,
  TicketStatus,
  UserAccount,
  VehicleType,
  WashFormulaId,
  WashTicket,
  FleetAccount,
  FleetInvoice,
  CashSubscriptionReference,
  CashReferenceTransmissionChannel,
  SubscriptionMessage,
} from './types';
import {
  PAYMENT_METHODS,
  CASH_ONLY_PAYMENTS,
  PLANS,
} from './constants';
import { loadSessionUserId, saveSessionUserId, SESSION_KEY } from './store/erpStore';
import {
  getIdMappings,
  getPendingSyncMutations,
  saveSessionToIDB,
  discardSyncMutation,
  type RemoteSyncChange,
} from './store/offlineDb';
import { ENTITY_TABLES, isUuid, replaceIdReferences } from './store/entityMapper';
import { applyRealtimeChange, type RealtimeChange, type RealtimeTable } from './store/realtime';
import { useOfflineSync } from './hooks/useOfflineSync';
import {
  useOfflineChanges,
  useOfflineDatabaseSave,
  useOfflineHydration,
} from './hooks/useOfflinePersistence';
import { useSupabaseSessionSync } from './hooks/useSupabaseSessionSync';
import { isSupabaseConfigured } from './lib/supabase';
import {
  fetchSupabaseDatabase,
  getSupabaseSessionUserId,
  getSupabaseAuthUser,
  requestPasswordResetSupabase,
  signInWithSupabase,
  signOutFromSupabase,
  signUpWithSupabase,
  updateProfileStatusSupabase,
  updatePasswordSupabase,
  updateProfileSupabase,
  updateStationSupabase,
  resendVerificationSupabase,
  saveOnboardingToSupabase,
} from './store/supabaseRepository';
import {
  fetchCashSubscriptionReferences,
  fetchSubscriptionMessages,
  confirmCashPaymentAndIssue,
  rejectCashSubscriptionRequest,
  requestCashSubscription,
  redeemCashSubscriptionReference,
  transmitCashReference,
  revokeCashSubscriptionReference,
  reviewNonCashSubscriptionRequest,
} from './store/cashSubscriptionRepository';
import { containsCashReferenceCode, isCashSubscriptionRequest, normalizeCashReference, type PaidPlan } from './lib/cashSubscriptionUtils';
import {
  applyTicketDiscountRpc,
  cancelWashTicketRpc,
  closeCashSessionRpc,
  completeWashTicketRpc,
  openCashSessionRpc,
  payWashTicketRpc,
} from './lib/financialRpc';
import { generateId, sanitizeText } from './utils/format';
import {
  calculateCashReport,
  getFormulaDetails,
  getFormulaPrice,
  isManagerInviteExpired,
  managerInviteLink,
} from './utils/p1';
import { acceptManagerInvite, createWaveCheckout, requestManagerMagicLink, sendManagerInviteEmail } from './lib/wave';
import { fetchSupabaseTicketPage } from './store/supabaseRepository';
import { useRealtimeSync } from './hooks/useRealtimeSync';
import { usePermissions } from './hooks/usePermissions';
import { useServerQuery } from './hooks/useServerQuery';
import { erpQueryKeys } from './lib/queryKeys';
import {
  expenseSchema,
  fcfAmountSchema,
  fleetAccountSchema,
  managerInviteSchema,
  normalizePlate,
  passwordSchema,
  positiveFcfAmountSchema,
  profileSchema,
  stationSchema,
  ticketSchema,
} from './lib/validation/schemas';
import { type RegisterPayload } from './components/AuthScreen';
import { type OnboardingSubmission } from './components/OnboardingWizard';
import { type SuperAdminTab } from './components/SuperAdminWorkspace';
import { type FleetAccountForm } from './components/FleetBillingView';
import { type ActionResult } from './components/ResetPasswordView';
import { type StationSettingsInput, type SettingsResult } from './components/AccountSettingsView';
import { type CashExpenseInput, type RegisterResult } from './components/CashRegisterView';
import { TrialCountdownBar } from './components/TrialCountdownBar';
import { PowerUpToast } from './components/PowerUpToast';
import { EmailAvatar } from './components/EmailAvatar';
import { UrgentTasksStack } from './components/UrgentTasksStack';
import { OfflineSyncPanel } from './components/OfflineSyncPanel';
import { MobileBottomNav } from './components/MobileBottomNav';
import { PWAInstallButton } from './components/PWAInstallButton';
import { MOTION_SPRING, PageStage } from './components/MotionPrimitives';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { QueryBoundary } from './components/QueryState';
import { TicketQrCode } from './components/TicketQrCode';
import { buildNotifications, createAuditEntry, createFleetInvoice, ticketNetAmount } from './lib/p2';
import {
  AppStoreProvider,
  selectActiveStationForUser,
  selectAuthProfile,
  selectPlanQuotas,
  selectStationBays,
  selectStationCashSessions,
  selectStationClients,
  selectStationExpenses,
  selectStationInventory,
  selectStationManagerInvites,
  selectStationPayroll,
  selectStationTasks,
  selectStationTickets,
  selectStationWashers,
  selectUserPaymentIntents,
  selectUserStations,
  selectUserSubscriptionRequests,
  selectUserSupportTickets,
  useAppActions,
  useAppStore,
  useErpDatabase,
} from './store/app';
import {
  AppRouterProvider,
  AuthGuard,
  OnboardingGuard,
  PlanGuard,
  Redirect,
  WebmasterGuard,
  useAppRouter,
  type OwnerTab,
  type WebmasterTab,
} from './router';

const AuthScreen = lazy(() => import('./components/AuthScreen').then((module) => ({ default: module.AuthScreen })));
const OnboardingWizard = lazy(() => import('./components/OnboardingWizard').then((module) => ({ default: module.OnboardingWizard })));
const WebmasterGate = lazy(() => import('./components/WebmasterGate').then((module) => ({ default: module.WebmasterGate })));
const DashboardView = lazy(() => import('./components/DashboardView').then((module) => ({ default: module.DashboardView })));
const BaysView = lazy(() => import('./components/BaysView').then((module) => ({ default: module.BaysView })));
const TicketsView = lazy(() => import('./components/TicketsView').then((module) => ({ default: module.TicketsView })));
const LoyaltyView = lazy(() => import('./components/LoyaltyView').then((module) => ({ default: module.LoyaltyView })));
const NewTicketModal = lazy(() => import('./components/NewTicketModal').then((module) => ({ default: module.NewTicketModal })));
const TeamView = lazy(() => import('./components/TeamView').then((module) => ({ default: module.TeamView })));
const FinanceStockView = lazy(() => import('./components/FinanceStockView').then((module) => ({ default: module.FinanceStockView })));
const FinanceP1View = lazy(() => import('./components/FinanceP1View').then((module) => ({ default: module.FinanceP1View })));
const PayrollView = lazy(() => import('./components/PayrollView').then((module) => ({ default: module.PayrollView })));
const PricingCatalogView = lazy(() => import('./components/PricingCatalogView').then((module) => ({ default: module.PricingCatalogView })));
const WavePaymentPanel = lazy(() => import('./components/WavePaymentPanel').then((module) => ({ default: module.WavePaymentPanel })));
const ManagerInviteView = lazy(() => import('./components/ManagerInviteView').then((module) => ({ default: module.ManagerInviteView })));
const SubscriptionView = lazy(() => import('./components/SubscriptionView').then((module) => ({ default: module.SubscriptionView })));
const CashSubscriptionModal = lazy(() => import('./components/CashSubscriptionModal').then((module) => ({ default: module.CashSubscriptionModal })));
const SupportView = lazy(() => import('./components/SupportView').then((module) => ({ default: module.SupportView })));
const SuperAdminWorkspace = lazy(() => import('./components/SuperAdminWorkspace').then((module) => ({ default: module.SuperAdminWorkspace })));
const TicketScannerModal = lazy(() => import('./components/TicketScannerModal').then((module) => ({ default: module.TicketScannerModal })));
const TicketAuditModal = lazy(() => import('./components/TicketAuditModal').then((module) => ({ default: module.TicketAuditModal })));
const FleetBillingView = lazy(() => import('./components/FleetBillingView').then((module) => ({ default: module.FleetBillingView })));
const ReportsView = lazy(() => import('./components/ReportsView').then((module) => ({ default: module.ReportsView })));
const AuditView = lazy(() => import('./components/AuditView').then((module) => ({ default: module.AuditView })));
const AuditLogView = lazy(() => import('./components/AuditLogView').then((module) => ({ default: module.AuditLogView })));
const LandingPage = lazy(() => import('./components/LandingPage').then((module) => ({ default: module.LandingPage })));
const LegalView = lazy(() => import('./components/LegalView').then((module) => ({ default: module.LegalView })));
const ResetPasswordView = lazy(() => import('./components/ResetPasswordView').then((module) => ({ default: module.ResetPasswordView })));
const EmailVerificationView = lazy(() => import('./components/EmailVerificationView').then((module) => ({ default: module.EmailVerificationView })));
const AccountSettingsView = lazy(() => import('./components/AccountSettingsView').then((module) => ({ default: module.AccountSettingsView })));
const CashRegisterView = lazy(() => import('./components/CashRegisterView').then((module) => ({ default: module.CashRegisterView })));

const WEBMASTER_TAB_MAP: Record<WebmasterTab, SuperAdminTab> = {
  console: 'dashboard',
  audit: 'audit',
  dashboard: 'dashboard',
  clients: 'clients',
  payments: 'payments',
  support: 'support',
  access: 'access',
  password: 'password',
};

function AppChunkFallback() {
  return (
    <div role="status" className="flex min-h-[12rem] items-center justify-center p-8 text-sm text-slate-500">
      Chargement…
    </div>
  );
}

function normalizePlateKey(plate: string): string {
  return plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function formatCleanPlate(plate: string): string {
  return plate.trim().toUpperCase().replace(/\s+/g, ' ');
}

export default function App(props: { initialAuthError?: string | null }) {
  const initialUserId = import.meta.env.DEV && !isSupabaseConfigured ? loadSessionUserId() : null;
  return (
    <AppStoreProvider initialUserId={initialUserId}>
      <AppRouterProvider>
        <AppContent {...props} />
      </AppRouterProvider>
    </AppStoreProvider>
  );
}

function AppContent({ initialAuthError = null }: { initialAuthError?: string | null }) {
  const appState = useAppStore();
  const queryClient = useQueryClient();
  const appActions = useAppActions();
  const { location, navigate } = useAppRouter();
  const db = useErpDatabase(appState);
  const setDb = appActions.setDb;
  const updateFinance = appActions.updateFinance;
  const updateAuth = appActions.updateAuth;
  const updateStation = appActions.updateStation;
  const updateOperations = appActions.updateOperations;
  const updateLoyalty = appActions.updateLoyalty;
  const updateSaas = appActions.updateSaas;
  const idbHydrated = appState.ui.idbHydrated;
  const setIdbHydrated = appActions.setIdbHydrated;
  const currentUserId = appState.auth.currentUserId;
  const setCurrentUserId = appActions.setCurrentUserId;
  const setAuthSession = appActions.setAuthSession;
  const signOut = appActions.signOut;
  const activeTab: OwnerTab = location.route.name === 'app' ? location.route.tab : 'dashboard';
  const setActiveTab = useCallback((tab: OwnerTab) => navigate(`/app/${tab}`), [navigate]);
  const selectedStationId = appState.station.activeStationId;
  const setSelectedStationId = appActions.setSelectedStationId;
  const mobileMenuOpen = appState.ui.mobileMenuOpen;
  const setMobileMenuOpen = appActions.setMobileMenuOpen;
  const notificationsOpen = appState.ui.notificationsOpen;
  const setNotificationsOpen = appActions.setNotificationsOpen;
  const theme = appState.ui.theme;
  const newTicketOpen = appState.ui.modal === 'new-ticket';
  const setNewTicketOpen = appActions.setNewTicketOpen;
  const newTicketInitialPlate = appState.operations.newTicketInitialPlate;
  const setNewTicketInitialPlate = appActions.setNewTicketPlate;
  const scannerOpen = appState.ui.modal === 'scanner';
  const setScannerOpen = appActions.setScannerOpen;
  const auditTicketId = appState.ui.modal === 'audit' ? appState.ui.modalTicketId : null;
  const setAuditTicketId = appActions.setAuditTicketId;
  const selectedOffer = appState.saas.selectedOffer;
  const setSelectedOffer = appActions.setSelectedOffer;
  const [cashPlan, setCashPlan] = useState<PaidPlan | null>(null);
  const cashRequestLocalIdRef = useRef<{
    ownerId: string;
    plan: PaidPlan;
    localId: string;
  } | null>(null);
  const toast = appState.ui.toast;
  const setToast = appActions.setToast;
  const nowMs = appState.ui.nowMs;
  const setNowMs = appActions.setNowMs;
  const isWebmasterRoute = location.route.name === 'webmaster';

  const fireToast = (
    label: string,
    sublabel: string,
    tone: PowerUpEvent['tone'] = 'success',
    icon?: PowerUpEvent['icon']
  ) => {
    setToast({
      id: generateId('toast'),
      label,
      sublabel,
      tone,
      ...(icon ? { icon } : {}),
    });
  };

  const previousDbRef = useRef<ERPDatabase | null>(null);
  const previousPendingCountRef = useRef<number | null>(null);
  const suppressQueueRef = useRef(false);
  const inFlightFinanceRef = useRef<Set<string>>(new Set());
  const ticketPage = appState.operations.ticketPage;
  const setTicketPage = appActions.setTicketPage;
  const ticketQuery = appState.operations.ticketQuery;
  const setTicketQuery = appActions.setTicketQuery;
  const ticketLoading = appState.operations.ticketLoading;
  const setTicketLoading = appActions.setTicketLoading;
  const ticketError = appState.operations.ticketError;
  const setTicketError = appActions.setTicketError;
  const ticketRefreshKey = appState.operations.ticketRefreshKey;
  const setTicketRefreshKey = appActions.setTicketRefreshKey;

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
        'Vos actions sont sauvegardées localement dans IndexedDB.',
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

  // Live 1-second clock for 5-day trial countdown & bay timers
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Auto-dismiss power-up toast
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== SESSION_KEY || event.newValue !== null) return;
      signOut();
      void saveSessionToIDB(null);
      setMobileMenuOpen(false);
      if (isSupabaseConfigured) void signOutFromSupabase().catch(() => undefined);
      navigate('/login', { replace: true });
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [navigate, signOut, setMobileMenuOpen]);

  const sessionUser = selectAuthProfile(appState);
  const currentUser = sessionUser;
  const cashWorkflowQueriesEnabled = isSupabaseConfigured && offlineSync.isOnline && Boolean(currentUserId);
  const canReadCashMessages = currentUser?.role === 'owner' || currentUser?.role === 'super_admin';
  const subscriptionMessagesQuery = useServerQuery<SubscriptionMessage[]>({
    queryKey: ['cash-subscription-messages', currentUserId],
    queryFn: fetchSubscriptionMessages,
    enabled: cashWorkflowQueriesEnabled && canReadCashMessages,
  });
  const cashReferencesQuery = useServerQuery<CashSubscriptionReference[]>({
    queryKey: ['cash-subscription-references', currentUserId],
    queryFn: fetchCashSubscriptionReferences,
    enabled: cashWorkflowQueriesEnabled && currentUser?.role === 'super_admin',
  });
  const subscriptionMessages = subscriptionMessagesQuery.data ?? [];
  const cashReferences = cashReferencesQuery.data ?? [];

  // Realtime request changes should also refresh the durable workflow inbox/reference list.
  useEffect(() => {
    if (!cashWorkflowQueriesEnabled || !currentUserId) return;
    if (canReadCashMessages) {
      void queryClient.invalidateQueries({ queryKey: ['cash-subscription-messages', currentUserId] });
    }
    if (currentUser?.role === 'super_admin') {
      void queryClient.invalidateQueries({ queryKey: ['cash-subscription-references', currentUserId] });
    }
  }, [cashWorkflowQueriesEnabled, canReadCashMessages, currentUserId, currentUser?.role, db.subscriptionRequests, queryClient]);

  useEffect(() => {
    if (currentUser?.plan === 'pro') setSelectedOffer('starter');
    if (currentUser?.plan === 'starter') setSelectedOffer('pro');
  }, [currentUser?.plan]);
  const userStations = selectUserStations(appState, currentUser);
  const activeStation = selectActiveStationForUser(appState, currentUser, selectedStationId);
  const serverTicketsMode =
    isSupabaseConfigured &&
    offlineSync.isOnline &&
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

  // Shared ERP selectors stay in the component scope so existing handlers keep
  // the same dependencies; only the private JSX is rendered by the guards.
  const plan = selectPlanQuotas(appState, currentUser)?.plan ?? PLANS.free_trial;
  const stationId = activeStation?.id ?? '';
  const stationBays = selectStationBays(appState, stationId);
  const stationTickets = selectStationTickets(appState, stationId);
  const stationWashers = selectStationWashers(appState, stationId);
  const stationInventory = selectStationInventory(appState, stationId);
  const stationClients = selectStationClients(appState, stationId);
  const stationTasks = selectStationTasks(appState, stationId);
  const userRequests = selectUserSubscriptionRequests(appState, currentUser?.id ?? '');
  const userSupport = selectUserSupportTickets(appState, currentUser?.id ?? '');
  const permissions = usePermissions(currentUser, currentUser?.plan);
  const stationExpenses = selectStationExpenses(appState, stationId);
  const stationCashSessions = selectStationCashSessions(appState, stationId);
  const stationPayroll = selectStationPayroll(appState, stationId);
  const stationInvites = selectStationManagerInvites(appState, stationId);
  const userPaymentIntents = selectUserPaymentIntents(appState, currentUser?.id ?? '');
  const canCollectPayment = permissions.canCollectPayment;
  const notifications = currentUser && activeStation ? buildNotifications(db, activeStation, currentUser, new Date(nowMs)) : [];
  const auditTicket = auditTicketId ? db.tickets.find((ticket) => ticket.id === auditTicketId) ?? null : null;
  const receiptTicket = appState.ui.modal === 'receipt'
    ? db.tickets.find((ticket) => ticket.id === appState.ui.modalTicketId) ?? null
    : null;

  // Public client login — Supabase Auth is the only production identity provider.
  const handleLogin = async (email: string, password: string) => {
    if (!isSupabaseConfigured) {
      return { ok: false, error: 'La connexion Supabase Auth n’est pas configurée.' };
    }
    if (!offlineSync.isOnline) {
      return { ok: false, error: 'La connexion nécessite une connexion internet.' };
    }
    const authRes = await signInWithSupabase(email, password);
    if ('error' in authRes) {
      return { ok: false, error: 'Adresse e-mail ou mot de passe incorrect.' };
    }
    const remote = await fetchSupabaseDatabase().catch(() => null);
    const profile = remote?.users?.find((u) => u.id === authRes.userId);
    if (!profile || profile.role === 'super_admin') {
      await signOutFromSupabase();
      return { ok: false, error: 'Adresse e-mail ou mot de passe incorrect.' };
    }
    if (profile.status === 'suspended') {
      await signOutFromSupabase();
      return { ok: false, error: 'Ce compte a été suspendu. Contactez le support.' };
    }
    if (remote) await mergeRemoteDatabase(remote);
    setCurrentUserId(profile.id);
    saveSessionUserId(profile.id);
    void saveSessionToIDB(profile.id);
    setSelectedStationId('');
    navigate('/app/dashboard');
    const needsOnb =
      profile.role === 'owner' &&
      (!profile.onboardingCompleted || !remote?.stations?.some((s) => s.ownerId === profile.id));
    fireToast(
      `Bienvenue, ${profile.fullName}`,
      needsOnb ? 'Terminons la configuration de votre station.' : 'Connecté via Supabase Auth.',
      'info'
    );
    return { ok: true };
  };

  // Restricted Webmaster login (#/webmaster only), always through Supabase Auth.
  const handleWebmasterLogin = async (email: string, password: string) => {
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      return { ok: false, error: 'Supabase Auth et une connexion internet sont requis.' };
    }
    const authRes = await signInWithSupabase(email, password);
    if ('error' in authRes) return { ok: false, error: 'Identifiants webmaster invalides.' };
    const remote = await fetchSupabaseDatabase().catch(() => null);
    const profile = remote?.users?.find((u) => u.id === authRes.userId);
    if (!profile || profile.role !== 'super_admin') {
      await signOutFromSupabase();
      return { ok: false, error: 'Accès réservé exclusivement au webmaster.' };
    }
    if (remote) await mergeRemoteDatabase(remote);
    setCurrentUserId(profile.id);
    saveSessionUserId(profile.id);
    void saveSessionToIDB(profile.id);
    fireToast('Espace Webmaster ouvert', 'Administration sécurisée des comptes clients.', 'upgrade');
    return { ok: true };
  };

  const handleQuickLogin = (userId: string) => {
    if (!import.meta.env.DEV || isSupabaseConfigured) return;
    const found = db.users.find((u) => u.id === userId);
    if (!found || found.role === 'super_admin') return;
    setCurrentUserId(found.id);
    saveSessionUserId(found.id);
    void saveSessionToIDB(found.id);
    setActiveTab('dashboard');
    setSelectedStationId('');
    fireToast(`Connecté : ${found.fullName}`, `Plan ${PLANS[found.plan].name}`, 'upgrade');
  };

  const handleLogout = async () => {
    if (isSupabaseConfigured) {
      await signOutFromSupabase().catch(() => undefined);
    }
    signOut();
    saveSessionUserId(null);
    void saveSessionToIDB(null);
    setMobileMenuOpen(false);
    if (isWebmasterRoute) {
      navigate('/');
    }
  };

  const handleRegister = async (payload: RegisterPayload) => {
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      return { ok: false, error: 'L’inscription nécessite Supabase Auth et une connexion internet.' };
    }
    const cleanEmail = payload.email.trim().toLowerCase();
    const nowIso = new Date().toISOString();
    const trialEnds = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
    const res = await signUpWithSupabase({
      fullName: payload.fullName,
      email: cleanEmail,
      phone: payload.phone,
      password: payload.password,
      city: payload.city,
      requestedPlan: payload.requestedPlan,
    });
    if ('error' in res) return { ok: false, error: res.error };
    if (res.needsEmailConfirmation) return { ok: true, needsEmailConfirmation: true };

    const remote = await fetchSupabaseDatabase().catch(() => null);
    if (remote) await mergeRemoteDatabase(remote);
    const localProfile: import('./types').UserAccount = {
      id: res.userId,
      fullName: sanitizeText(payload.fullName, 100),
      email: cleanEmail,
      phone: sanitizeText(payload.phone, 30),
      role: 'owner',
      plan: 'free_trial',
      status: 'active',
      trialStartsAt: nowIso,
      trialEndsAt: trialEnds,
      createdAt: nowIso,
      city: payload.city,
      onboardingCompleted: false,
    };
    replaceDatabaseWithoutQueue((previous) => ({
      ...previous,
      users: previous.users.some((user) => user.id === res.userId)
        ? previous.users
        : [...previous.users, localProfile],
    }));
    setCurrentUserId(res.userId);
    saveSessionUserId(res.userId);
    void saveSessionToIDB(res.userId);
    navigate('/');
    fireToast('Compte créé !', 'Configurons votre station en 4 étapes rapides.', 'upgrade');
    return { ok: true };
  };

  const handleForgotPassword = async (email: string) => {
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      return { ok: false, error: 'La réinitialisation nécessite Supabase Auth et internet.' };
    }
    const res = await requestPasswordResetSupabase(email);
    if ('error' in res) return { ok: false, error: res.error };
    return { ok: true };
  };

  const handleResetPassword = async (password: string): Promise<ActionResult> => {
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      return { ok: false, error: 'La réinitialisation nécessite Supabase Auth et internet.' };
    }
    const result = await updatePasswordSupabase(password);
    if ('error' in result) return { ok: false, error: result.error };
    return { ok: true };
  };

  const handleResendVerification = async (email: string): Promise<ActionResult> => {
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      return { ok: false, error: 'Le renvoi nécessite Supabase Auth et internet.' };
    }
    const result = await resendVerificationSupabase(email);
    if ('error' in result) return { ok: false, error: result.error };
    return { ok: true };
  };

  const handleEmailVerified = async (userId: string): Promise<void> => {
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      throw new Error('La vérification du profil nécessite une connexion internet.');
    }
    const remote = await fetchSupabaseDatabase();
    const profile = remote?.users?.find((user) => user.id === userId);
    if (!profile) throw new Error('Le profil associé à ce compte est introuvable.');
    if (remote) await mergeRemoteDatabase(remote);
    setCurrentUserId(profile.id);
    saveSessionUserId(profile.id);
    void saveSessionToIDB(profile.id);
    navigate('/app/dashboard');
    fireToast('E-mail vérifié', `Bienvenue, ${profile.fullName}.`, 'success');
  };

  const handleAuthBack = async (): Promise<void> => {
    await handleLogout();
    navigate('/login');
  };

  const handleCompleteOnboarding = async (data: OnboardingSubmission) => {
    if (!currentUser) return { ok: false, error: 'Session expirée.' };
    if (currentUser.role === 'owner' && currentUser.plan === 'free_trial' && data.payment) {
      return {
        ok: false,
        error: 'Le plan gratuit est obligatoire pendant l’onboarding. Vous pourrez choisir un plan payant depuis Abonnement après la configuration.',
      };
    }
    const nowIso = new Date().toISOString();

    const starterTasks: Array<{
      title: string;
      description: string;
      kind: 'urgent' | 'routine';
      icon: 'droplets' | 'clock' | 'users' | 'shield' | 'wallet' | 'wrench' | 'sparkles' | 'package';
    }> = [
      {
        title: 'Vérifier la pression d’eau et la cuve',
        description: 'Contrôle obligatoire avant l’ouverture des premières baies.',
        kind: 'urgent',
        icon: 'droplets',
      },
      {
        title: 'Tester les terminaux Wave & Orange Money',
        description: 'Valider la réception des paiements digitaux.',
        kind: 'urgent',
        icon: 'wallet',
      },
      {
        title: 'Brief matinal avec les laveurs',
        description: 'Répartir les équipes sur les baies et rappeler les standards qualité.',
        kind: 'routine',
        icon: 'users',
      },
      {
        title: 'Inventaire rapide shampoing & microfibres',
        description: 'Vérifier le niveau des produits pour la journée.',
        kind: 'routine',
        icon: 'package',
      },
    ];

    const remoteSaved = isSupabaseConfigured && offlineSync.isOnline && isUuid(currentUser.id)
      ? await saveOnboardingToSupabase({
          userId: currentUser.id,
          currentPlan: currentUser.plan,
          fullName: currentUser.fullName,
          phone: sanitizeText(data.station.phone, 30),
          city: data.station.city,
          station: {
            ...data.station,
            name: sanitizeText(data.station.name, 100),
            phone: sanitizeText(data.station.phone, 30),
            openingHours: sanitizeText(data.station.openingHours, 40),
            managerName: sanitizeText(data.station.managerName, 100),
            managerPhone: sanitizeText(data.station.managerPhone, 30),
          },
          bays: data.bays,
          washers: data.washers.map((washer) => ({
            ...washer,
            fullName: sanitizeText(washer.fullName, 100),
            phone: sanitizeText(washer.phone, 30),
          })),
          tasks: starterTasks,
          ...(data.payment ? {
            subscriptionRequest: {
              requestedPlan: data.payment.requestedPlan,
              amount: PLANS[data.payment.requestedPlan].priceMonthly,
              paymentMethod: CASH_ONLY_PAYMENTS ? 'cash' as const : data.payment.paymentMethod,
              paymentReference: sanitizeText(
                data.payment.paymentReference || `CSH-ONBOARDING-${currentUser.id}`,
                120,
              ),
            },
          } : {}),
        })
      : null;
    if (remoteSaved && 'error' in remoteSaved) {
      return { ok: false, error: remoteSaved.error };
    }
    const remoteOnboarding = remoteSaved && !('error' in remoteSaved) ? remoteSaved : null;

    if (remoteOnboarding) {
      try {
        // The RPC may have committed before a lost response. Prefer the
        // authoritative remote snapshot on both the first call and a retry;
        // appending the returned IDs to an existing snapshot would duplicate
        // the station, its children, or the subscription request.
        const remote = await fetchSupabaseDatabase();
        if (remote?.stations?.some((station) => station.id === remoteOnboarding.stationId)) {
          await mergeRemoteDatabase(remote);
          setSelectedStationId(remoteOnboarding.stationId);
          setActiveTab('dashboard');
          fireToast(
            `Station ${data.station.name} prête !`,
            `${data.bays.length} baies et ${data.washers.length} laveur(s) configurés.`,
            'upgrade'
          );
          return { ok: true };
        }
      } catch {
        // Fall back to the returned IDs below if the reconciliation read fails.
      }
    }

    const stationId = remoteOnboarding?.stationId ?? generateId('st');
    const bayIds = remoteOnboarding ? remoteOnboarding.bayIds : data.bays.map(() => generateId('bay'));
    const washerIds = remoteOnboarding ? remoteOnboarding.washerIds : data.washers.map(() => generateId('wsh'));
    const taskIds = remoteOnboarding ? remoteOnboarding.taskIds : starterTasks.map(() => generateId('tsk'));
    const applyOnboarding = (updater: (previous: ERPDatabase) => ERPDatabase) => {
      if (remoteOnboarding) replaceDatabaseWithoutQueue(updater);
      else setDb(updater);
    };

    applyOnboarding((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === currentUser.id
          ? {
              ...u,
              city: data.station.city,
              phone: sanitizeText(data.station.phone, 30),
              onboardingCompleted: true,
            }
          : u
      ),
      stations: [
        ...prev.stations,
        {
          id: stationId,
          ownerId: currentUser.id,
          name: sanitizeText(data.station.name, 100),
          city: data.station.city,
          commune: data.station.commune,
          phone: sanitizeText(data.station.phone, 30),
          openingHours: sanitizeText(data.station.openingHours, 40),
          managerName: sanitizeText(data.station.managerName, 100),
          managerPhone: sanitizeText(data.station.managerPhone, 30),
          commissionRate: data.station.commissionRate,
          createdAt: nowIso,
        },
      ],
      bays: [
        ...prev.bays,
        ...data.bays.map((b, idx) => ({
          id: bayIds[idx],
          stationId,
          number: b.number,
          name: b.name,
          type: b.type,
          status: 'available' as const,
          assignedWasherIds: [],
          estimatedMinutes: b.estimatedMinutes,
        })),
      ],
      washers: [
        ...prev.washers,
        ...data.washers.map((w, idx) => ({
          id: washerIds[idx],
          stationId,
          fullName: sanitizeText(w.fullName, 100),
          phone: sanitizeText(w.phone, 30),
          specialty: w.specialty,
          status: 'disponible' as const,
          commissionPercent: w.commissionPercent,
          washesToday: 0,
          earnedToday: 0,
          hiredAt: nowIso,
        })),
      ],
      tasks: [
        ...prev.tasks,
        ...starterTasks.map((t, idx) => ({
          id: taskIds[idx],
          stationId,
          title: t.title,
          description: t.description,
          kind: t.kind,
          completed: false,
          icon: t.icon,
        })),
      ],
      subscriptionRequests: data.payment
        ? [
            {
              id: remoteOnboarding?.subscriptionRequestId ?? generateId('req'),
              localId: `onboarding-${currentUser.id}`,
              userId: currentUser.id,
              ownerName: currentUser.fullName,
              stationName: sanitizeText(data.station.name, 100),
              city: `${data.station.city} · ${data.station.commune}`,
              phone: sanitizeText(data.station.phone, 30),
              currentPlan: currentUser.plan,
              requestedPlan: data.payment.requestedPlan,
              amount: PLANS[data.payment.requestedPlan].priceMonthly,
              paymentMethod: CASH_ONLY_PAYMENTS ? 'cash' : data.payment.paymentMethod,
              paymentReference: sanitizeText(
                data.payment.paymentReference || `CSH-ONBOARDING-${currentUser.id}`,
                120,
              ),
              provider: CASH_ONLY_PAYMENTS ? 'cash' : 'manual',
              status: 'pending',
              createdAt: nowIso,
            },
            ...prev.subscriptionRequests,
          ]
        : prev.subscriptionRequests,
    }));

    setSelectedStationId(stationId);
    setActiveTab('dashboard');
    fireToast(
      `Station ${data.station.name} prête !`,
      `${data.bays.length} baies et ${data.washers.length} laveur(s) configurés.`,
      'upgrade'
    );
    return { ok: true };
  };

  const handleOpenCash = (
    openingFloat: number,
    stationId = activeStation?.id,
    notes?: string
  ): RegisterResult => {
    const station = db.stations.find((item) => item.id === stationId);
    if (!station) return { ok: false, error: 'Station introuvable.' };
    if (!permissions.canViewProfit && !permissions.canCloseCash) {
      fireToast('Ouverture non autorisée', 'Votre rôle ne peut pas ouvrir une caisse.', 'warning', 'cash');
      return { ok: false, error: 'Votre rôle ne peut pas ouvrir une caisse.' };
    }
    if (db.cashSessions.some((session) => session.stationId === station.id && session.status === 'open')) {
      fireToast('Caisse déjà ouverte', 'Clôturez la session en cours avant d’en ouvrir une autre.', 'warning', 'cash');
      return { ok: false, error: 'Une caisse est déjà ouverte pour cette station.' };
    }
    const amountValidation = fcfAmountSchema.safeParse(openingFloat);
    if (!amountValidation.success) {
      return { ok: false, error: amountValidation.error.issues[0]?.message ?? 'Fond de caisse invalide.' };
    }
    const lockKey = `cash_open:${station.id}`;
    if (inFlightFinanceRef.current.has(lockKey)) {
      return { ok: false, error: 'Ouverture de caisse déjà en cours.' };
    }
    inFlightFinanceRef.current.add(lockKey);
    const now = new Date().toISOString();
    const session: CashSession = {
      id: generateId('cash'),
      stationId: station.id,
      openedAt: now,
      openingFloat: amountValidation.data,
      actualByMethod: Object.fromEntries(PAYMENT_METHODS.map((method) => [method.id, 0])),
      status: 'open',
      notes: notes?.trim() || undefined,
      createdAt: now,
    };
    updateFinance((finance) => ({ ...finance, cashSessions: [session, ...finance.cashSessions] }));
    void openCashSessionRpc({
      stationId: station.id,
      openingFloat: session.openingFloat,
      notes: session.notes,
      idempotencyKey: `cash_open:${session.id}`,
    })
      .then((result) => {
        if (!result.ok && !result.rpcUnavailable) {
          updateFinance((finance) => ({
            ...finance,
            cashSessions: finance.cashSessions.filter((item) => item.id !== session.id),
          }));
          fireToast('Ouverture refusée par le serveur', result.error ?? 'Vérifiez vos droits et la caisse en cours.', 'warning', 'cash');
        }
      })
      .finally(() => {
        inFlightFinanceRef.current.delete(lockKey);
      });
    fireToast('Caisse ouverte', `Fond de caisse : ${session.openingFloat.toLocaleString('fr-FR')} FCFA.`, 'success', 'cash');
    return { ok: true };
  };

  const handleCloseCash = (
    sessionId: string,
    actualByMethod: Partial<Record<PaymentMethod, number>>,
    notes?: string,
    stationId = activeStation?.id
  ): RegisterResult => {
    const station = db.stations.find((item) => item.id === stationId);
    if (!station || !currentUser || !permissions.canCloseCash) {
      fireToast('Clôture non autorisée', 'Votre rôle ne peut pas valider une clôture Z.', 'warning', 'cash');
      return { ok: false, error: 'Votre rôle ne peut pas valider une clôture Z.' };
    }
    const session = db.cashSessions.find((item) => item.id === sessionId && item.stationId === station.id);
    if (!session || session.status === 'closed') return { ok: false, error: 'Session de caisse introuvable ou déjà clôturée.' };
    const lockKey = `cash_close:${sessionId}`;
    if (inFlightFinanceRef.current.has(lockKey)) {
      return { ok: false, error: 'Clôture déjà en cours.' };
    }
    inFlightFinanceRef.current.add(lockKey);
    const previousSession = { ...session };
    const closedAt = new Date().toISOString();
    const report = calculateCashReport(
      { ...session, closedAt, actualByMethod },
      db.tickets.filter((ticket) => ticket.stationId === station.id),
      db.expenses.filter((expense) => expense.stationId === station.id),
      db.payrollEntries.filter((entry) => entry.stationId === station.id)
    );
    updateFinance((finance) => ({
      ...finance,
      cashSessions: finance.cashSessions.map((item) =>
        item.id === sessionId
          ? {
              ...item,
              status: 'closed',
              closedAt,
              closureDate: closedAt.slice(0, 10),
              actualByMethod,
              theoreticalByMethod: report.theoreticalByMethod,
              expectedByMethod: report.expectedByMethod,
              theoreticalTotal: report.theoreticalTotal,
              expectedTotal: report.expectedTotal,
              countedTotal: report.actualTotal,
              difference: report.differenceTotal,
              locked: true,
              lockedBy: currentUser.id,
              lockedAt: closedAt,
              notes,
              closedBy: currentUser.fullName,
              updatedAt: closedAt,
            }
          : item
      ),
    }));
    void closeCashSessionRpc({
      sessionId,
      actualByMethod,
      notes,
    })
      .then((result) => {
        if (!result.ok && !result.rpcUnavailable) {
          updateFinance((finance) => ({
            ...finance,
            cashSessions: finance.cashSessions.map((item) =>
              item.id === sessionId ? previousSession : item
            ),
          }));
          fireToast('Clôture Z refusée par le serveur', result.error ?? 'La session reste ouverte.', 'warning', 'cash');
        }
      })
      .finally(() => {
        inFlightFinanceRef.current.delete(lockKey);
      });
    fireToast(
      'Clôture Z validée',
      `Écart théorique/réel : ${report.differenceTotal > 0 ? '+' : ''}${report.differenceTotal.toLocaleString('fr-FR')} FCFA.`,
      report.differenceTotal === 0 ? 'success' : 'warning', 'cash'
    );
    return { ok: true };
  };

  const handleAddExpense = (
    input: CashExpenseInput,
    stationId = activeStation?.id
  ): RegisterResult => {
    const station = db.stations.find((item) => item.id === stationId);
    if (!station) return { ok: false, error: 'Station introuvable.' };
    if (!permissions.canViewProfit && !permissions.canCloseCash) {
      fireToast('Action non autorisée', 'Votre rôle ne peut pas enregistrer de dépense.', 'warning', 'cash');
      return { ok: false, error: 'Votre rôle ne peut pas enregistrer de dépense.' };
    }
    if (input.category === 'washer_advance' && !input.washerId) {
      fireToast('Avance incomplète', 'Sélectionnez le laveur concerné.', 'warning', 'cash');
      return { ok: false, error: 'Sélectionnez le laveur concerné par l’avance.' };
    }
    const validation = expenseSchema.safeParse(input);
    if (!validation.success) {
      return { ok: false, error: validation.error.issues[0]?.message ?? 'Dépense invalide.' };
    }
    const values = validation.data;
    const now = new Date().toISOString();
    const expense: Expense = {
      ...values,
      // Cash-only mode remains a hard operating constraint. If it is later
      // disabled deliberately, the existing payment-method model is used.
      paymentMethod: CASH_ONLY_PAYMENTS ? 'cash' : values.paymentMethod,
      id: generateId('exp'),
      stationId: station.id,
      authorId: currentUser?.id,
      label: sanitizeText(values.label, 120),
      amount: values.amount,
      createdAt: now,
    };
    updateFinance((finance) => ({ ...finance, expenses: [expense, ...finance.expenses] }));
    fireToast('Dépense enregistrée', `${expense.label} · ${expense.amount.toLocaleString('fr-FR')} FCFA`, 'success', 'cash');
    return { ok: true };
  };

  const handleUpdateProfileSettings = async (
    input: { fullName: string; phone: string; city: string }
  ): Promise<SettingsResult> => {
    if (!currentUser) return { ok: false, error: 'Session expirée.' };
    const validation = profileSchema.safeParse(input);
    if (!validation.success) {
      return { ok: false, error: validation.error.issues[0]?.message ?? 'Profil invalide.' };
    }
    if (isSupabaseConfigured) {
      if (!offlineSync.isOnline) return { ok: false, error: 'La modification du profil nécessite une connexion internet.' };
      if (!isUuid(currentUser.id)) return { ok: false, error: 'Le profil Supabase est introuvable.' };
      const result = await updateProfileSupabase({ userId: currentUser.id, ...input });
      if ('error' in result) return { ok: false, error: result.error };
    }
    updateAuth((auth) => ({
      ...auth,
      users: auth.users.map((user) => user.id === currentUser.id
        ? {
            ...user,
            fullName: sanitizeText(input.fullName, 100),
            phone: sanitizeText(input.phone, 30),
            city: input.city,
          }
        : user
      ),
    }));
    fireToast('Profil mis à jour', 'Vos informations personnelles sont enregistrées.', 'success', 'settings');
    return { ok: true };
  };

  const handleUpdatePasswordSettings = async (password: string): Promise<SettingsResult> => {
    const result = await handleResetPassword(password);
    if (result.ok) {
      fireToast('Mot de passe mis à jour', 'Votre mot de passe a été modifié.', 'success', 'settings');
    }
    return result;
  };

  const handleWebmasterPasswordChange = async (password: string): Promise<SettingsResult> => {
    if (currentUser?.role !== 'super_admin') {
      return { ok: false, error: 'Accès réservé au webmaster.' };
    }
    return handleUpdatePasswordSettings(password);
  };

  const handleUpdateStationSettings = async (
    stationId: string,
    input: StationSettingsInput
  ): Promise<SettingsResult> => {
    const station = db.stations.find((item) => item.id === stationId);
    if (!station || !currentUser) return { ok: false, error: 'Station introuvable.' };
    const canManage = permissions.canManageStations && (
      currentUser.role === 'super_admin' || station.ownerId === currentUser.id
    );
    if (!canManage) return { ok: false, error: 'Seul le propriétaire peut modifier cette station.' };
    const validation = stationSchema.safeParse(input);
    if (!validation.success) {
      return { ok: false, error: validation.error.issues[0]?.message ?? 'Informations de station invalides.' };
    }
    let remoteUpdated = false;
    if (isSupabaseConfigured && offlineSync.isOnline && isUuid(station.id)) {
      const result = await updateStationSupabase(station.id, input);
      if ('error' in result) return { ok: false, error: result.error };
      remoteUpdated = true;
    }
    const changes = {
      name: sanitizeText(input.name, 100),
      city: input.city,
      commune: input.commune,
      phone: sanitizeText(input.phone, 30),
      openingHours: sanitizeText(input.openingHours, 40),
      managerName: sanitizeText(input.managerName, 100),
      managerPhone: sanitizeText(input.managerPhone, 30),
      commissionRate: Math.round(input.commissionRate),
      updatedAt: new Date().toISOString(),
    };
    const updateStationDatabase = (previous: ERPDatabase): ERPDatabase => ({
      ...previous,
      stations: previous.stations.map((item) => item.id === stationId
        ? { ...item, ...changes }
        : item
      ),
    });
    if (remoteUpdated) {
      replaceDatabaseWithoutQueue(updateStationDatabase);
    } else {
      updateStation((station) => ({
        ...station,
        stations: station.stations.map((item) => item.id === stationId
          ? { ...item, ...changes }
          : item
        ),
      }));
    }
    fireToast('Station mise à jour', changes.name, 'success', 'settings');
    return { ok: true, stationId };
  };

  const handleCreateStation = async (input: StationSettingsInput): Promise<SettingsResult> => {
    if (!currentUser || !permissions.canManageStations) {
      return { ok: false, error: 'Seul le propriétaire peut créer une station.' };
    }
    const planDefinition = PLANS[currentUser.plan];
    if (planDefinition.maxStations !== -1 && userStations.length >= planDefinition.maxStations) {
      return { ok: false, error: `La limite de ${planDefinition.name} est atteinte.` };
    }
    const validation = stationSchema.safeParse(input);
    if (!validation.success) {
      return { ok: false, error: validation.error.issues[0]?.message ?? 'Informations de station invalides.' };
    }
    const now = new Date().toISOString();
    const newStationId = generateId('st');
    updateStation((station) => ({
      ...station,
      stations: [
        ...station.stations,
        {
          id: newStationId,
          ownerId: currentUser.id,
          name: sanitizeText(input.name, 100),
          city: input.city,
          commune: input.commune,
          phone: sanitizeText(input.phone, 30),
          openingHours: sanitizeText(input.openingHours, 40),
          managerName: sanitizeText(input.managerName, 100),
          managerPhone: sanitizeText(input.managerPhone, 30),
          commissionRate: Math.round(input.commissionRate),
          createdAt: now,
        },
      ],
      bays: [
        ...station.bays,
        {
          id: generateId('bay'),
          stationId: newStationId,
          number: 1,
          name: 'Baie 1 · Principale',
          type: 'haute_pression',
          status: 'available',
          assignedWasherIds: [],
          estimatedMinutes: 30,
        },
      ],
    }));
    setSelectedStationId(newStationId);
    fireToast('Nouvelle station créée !', `${input.name} (${input.commune})`, 'upgrade', 'settings');
    return { ok: true, stationId: newStationId };
  };

  const handleDeleteExpense = (expenseId: string) => {
    if (!permissions.canViewProfit || !activeStation) return;
    const expense = db.expenses.find((item) => item.id === expenseId);
    if (!expense || expense.stationId !== activeStation.id) return;
    updateFinance((finance) => ({
      ...finance,
      expenses: finance.expenses.filter((item) => item.id !== expenseId),
    }));
    fireToast('Dépense supprimée', 'Le rapport a été recalculé.', 'info', 'cash');
  };

  const handleUpdatePricing = (pricing: StationPricing) => {
    if (!activeStation || !currentUser || !permissions.canManagePricing) return;
    const entry = createAuditEntry({
      stationId: activeStation.id,
      actorId: currentUser.id,
      actorName: currentUser.fullName,
      action: 'pricing_changed',
      label: `Tarifs · ${activeStation.name}`,
      oldValue: activeStation.pricing ? JSON.stringify(activeStation.pricing.formulas) : '',
      newValue: JSON.stringify(pricing.formulas),
    });
    setDb((previous) => ({
      ...previous,
      stations: previous.stations.map((station) =>
        station.id === activeStation.id ? { ...station, pricing, updatedAt: new Date().toISOString() } : station
      ),
      auditEntries: [entry, ...previous.auditEntries],
    }));
    fireToast('Tarifs enregistrés', 'Les nouveaux tickets utiliseront les prix de cette station.', 'success', 'settings');
  };

  const handleCreatePayroll = (
    washer: (typeof db.washers)[number],
    calculation: { grossCommission: number; advanceAmount: number; netPay: number },
    periodStart: string,
    periodEnd: string
  ) => {
    if (!activeStation || !permissions.canManageTeam || washer.stationId !== activeStation.id) return;
    if (!periodStart || !periodEnd || periodStart.slice(0, 10) > periodEnd.slice(0, 10)) {
      fireToast('Période de paie invalide', 'La date de fin doit suivre la date de début.', 'warning', 'cash');
      return;
    }
    if (![calculation.grossCommission, calculation.advanceAmount, calculation.netPay].every((value) => Number.isFinite(value) && value >= 0)) return;
    const duplicate = db.payrollEntries.some(
      (entry) =>
        entry.stationId === activeStation.id &&
        entry.washerId === washer.id &&
        entry.periodStart.slice(0, 10) === periodStart.slice(0, 10) &&
        entry.periodEnd.slice(0, 10) === periodEnd.slice(0, 10)
    );
    if (duplicate) {
      fireToast('Versement déjà préparé', 'Modifiez la période ou validez le versement existant.', 'warning', 'cash');
      return;
    }
    const now = new Date().toISOString();
    const entry: PayrollEntry = {
      id: generateId('pay'),
      stationId: activeStation.id,
      washerId: washer.id,
      periodStart,
      periodEnd,
      ...calculation,
      status: 'pending',
      receiptNumber: `PAY-${Date.now()}-${washer.id.slice(-4).toUpperCase()}`,
      createdAt: now,
    };
    updateFinance((finance) => ({ ...finance, payrollEntries: [entry, ...finance.payrollEntries] }));
    fireToast('Versement préparé', `${washer.fullName} · net ${calculation.netPay.toLocaleString('fr-FR')} FCFA`, 'success', 'cash');
  };

  const handleMarkPayrollPaid = (entry: PayrollEntry, paymentMethod: PayrollEntry['paymentMethod']) => {
    if (!permissions.canManageTeam || paymentMethod !== 'cash' || !activeStation || entry.stationId !== activeStation.id) return;
    const paidAt = new Date().toISOString();
    updateFinance((finance) => ({
      ...finance,
      payrollEntries: finance.payrollEntries.map((item) =>
        item.id === entry.id
          ? { ...item, status: 'paid', paidAt, paymentMethod, updatedAt: paidAt }
          : item
      ),
    }));
    fireToast('Versement marqué payé', `Reçu ${entry.receiptNumber ?? entry.id} disponible par WhatsApp.`, 'success', 'cash');
  };

  const handleInvite = async (input: {
    email: string;
    role: 'manager' | 'cashier';
    permissions: ManagerPermissions;
  }): Promise<string> => {
    if (!activeStation || !currentUser || !permissions.canManageTeam) {
      throw new Error('Vous ne pouvez pas inviter de membre sur cette station.');
    }
    const validation = managerInviteSchema.safeParse(input);
    if (!validation.success) {
      throw new Error(validation.error.issues[0]?.message ?? 'Invitation invalide.');
    }
    const now = new Date().toISOString();
    const inviteToken = generateId('invite');
    const invite: ManagerInvite = {
      id: generateId('inv'),
      stationId: activeStation.id,
      ownerId: activeStation.ownerId,
      email: validation.data.email,
      role: validation.data.role,
      permissions: validation.data.permissions,
      status: 'pending',
      inviteToken,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      createdAt: now,
    };
    updateStation((station) => ({ ...station, managerInvites: [invite, ...station.managerInvites] }));
    let link = managerInviteLink(inviteToken);
    if (isSupabaseConfigured) {
      try {
        const result = await sendManagerInviteEmail({
          email: invite.email,
          stationId: activeStation.id,
          inviteToken,
          localId: invite.id,
          role: invite.role,
          permissions: invite.permissions,
        });
        if (result.inviteLink) link = result.inviteLink;
        // The function has upserted the same local_id. Reconcile its UUID and
        // remove only the already-persisted create from the offline journal.
        const remote = await fetchSupabaseDatabase().catch(() => null);
        if (remote) {
          await mergeRemoteDatabase(remote);
          const saved = remote.managerInvites?.some((item) =>
            item.inviteToken === inviteToken || item.localId === invite.id
          );
          if (saved) {
            const pending = await getPendingSyncMutations();
            await Promise.all(
              pending
                .filter((item) =>
                  item.entity === 'managerInvite' &&
                  (item.entityId === invite.id || item.payload.id === invite.id ||
                    item.payload.localId === invite.id || item.payload.inviteToken === inviteToken)
                )
                .map((item) => discardSyncMutation(item.id))
            );
            await offlineSync.refreshQueue();
          }
        }
        fireToast('Invitation envoyée', `Magic link envoyé à ${invite.email}.`, 'success');
      } catch (error) {
        fireToast(
          'Invitation locale créée',
          error instanceof Error ? `${error.message} Le lien reste disponible.` : 'Le lien reste disponible.',
          'warning'
        );
      }
    } else {
      fireToast('Invitation locale créée', 'Copiez le lien ou ouvrez le mailto pour la partager.', 'info');
    }
    return link;
  };

  const handleRevokeInvite = (inviteId: string) => {
    if (!permissions.canManageTeam || !activeStation) return;
    const invite = db.managerInvites.find((item) => item.id === inviteId);
    if (!invite || invite.stationId !== activeStation.id) return;
    updateStation((station) => ({
      ...station,
      managerInvites: station.managerInvites.map((invite) =>
        invite.id === inviteId ? { ...invite, status: 'revoked', updatedAt: new Date().toISOString() } : invite
      ),
    }));
    fireToast('Invitation révoquée', 'Le lien ne pourra plus activer ce rôle.', 'info');
  };

  const openCashConfirmation = (requestedPlan: PaidPlan) => {
    const previous = cashRequestLocalIdRef.current;
    const previousRequest = previous
      ? db.subscriptionRequests.find((request) => request.localId === previous.localId)
      : undefined;
    if (!previous
      || previous.ownerId !== currentUser?.id
      || previous.plan !== requestedPlan
      || (previousRequest && previousRequest.status !== 'pending')) {
      cashRequestLocalIdRef.current = {
        ownerId: currentUser?.id ?? '',
        plan: requestedPlan,
        localId: generateId('req'),
      };
    }
    setCashPlan(requestedPlan);
  };

  const handleConfirmCashSubscription = async (requestedPlan: PaidPlan): Promise<void> => {
    if (!currentUser) throw new Error('Session expirée. Reconnectez-vous.');
    if (currentUser.role !== 'owner') throw new Error('Seul un compte owner peut demander un abonnement espèces.');
    if (!isSupabaseConfigured) {
      throw new Error('L’envoi au webmaster nécessite Supabase Auth. Aucune demande locale n’a été activée.');
    }
    if (!isUuid(currentUser.id)) {
      throw new Error('Le profil Supabase est introuvable. Reconnectez-vous avant de demander une souscription.');
    }
    const previous = cashRequestLocalIdRef.current;
    const localId = previous?.ownerId === currentUser.id && previous.plan === requestedPlan
      ? previous.localId
      : generateId('req');
    cashRequestLocalIdRef.current = { ownerId: currentUser.id, plan: requestedPlan, localId };
    const existingPending = db.subscriptionRequests.find((request) =>
      request.userId === currentUser.id
      && request.requestedPlan === requestedPlan
      && request.status === 'pending'
      && isCashSubscriptionRequest(request)
    );
    if (existingPending) {
      if (offlineSync.isOnline) await offlineSync.syncNow(true).catch(() => undefined);
      fireToast(
        'Demande déjà en attente',
        'Une demande espèces pour ce plan existe déjà. Elle sera synchronisée sans doublon.',
        'info',
      );
      return;
    }
    if (!offlineSync.isOnline) {
      const now = new Date().toISOString();
      const station = db.stations.find((item) => item.id === selectedStationId && item.ownerId === currentUser.id)
        ?? db.stations.find((item) => item.ownerId === currentUser.id);
      updateSaas((saas) => ({
        ...saas,
        subscriptionRequests: [{
          id: localId,
          localId,
          userId: currentUser.id,
          ownerName: currentUser.fullName,
          stationName: station?.name ?? 'Station non renseignée',
          city: station ? `${station.city} · ${station.commune}` : currentUser.city,
          phone: station?.phone || currentUser.phone,
          currentPlan: currentUser.plan,
          requestedPlan,
          amount: PLANS[requestedPlan].priceMonthly,
          paymentMethod: 'cash',
          paymentReference: `CSH-${localId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}`,
          provider: 'cash',
          status: 'pending',
          createdAt: now,
          updatedAt: now,
        }, ...saas.subscriptionRequests],
      }));
      fireToast(
        'Demande enregistrée hors ligne',
        'Le chat privé avec le super admin sera créé au retour de connexion. Le plan reste en attente.',
        'info'
      );
      return;
    }
    const result = await requestCashSubscription(requestedPlan, localId);
    try {
      await refreshCashWorkflow();
    } catch {
      // The RPC committed the request. Realtime/manual sync will reconcile if the read fails.
    }
    fireToast(
      result.duplicate ? 'Demande déjà envoyée' : 'Demande envoyée et chat privé créé',
      `Référence de suivi ${result.paymentReference}. Échangez avec le super admin dans Support ; le plan reste en attente.`,
      'success'
    );
  };

  const handleRedeemCashReference = async (value: string): Promise<{ duplicate: boolean }> => {
    if (!currentUser) throw new Error('Session expirée. Reconnectez-vous.');
    if (currentUser.role !== 'owner' || currentUser.status !== 'active') {
      throw new Error('Votre compte owner doit être actif pour utiliser une référence.');
    }
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      throw new Error('La validation de la référence nécessite une connexion internet. Aucun plan local n’a été activé.');
    }
    const result = await redeemCashSubscriptionReference(normalizeCashReference(value));
    // The RPC only returns a duplicate while the original activation is still
    // active, so reconciling the snapshot is safe even after a lost response.
    replaceDatabaseWithoutQueue((previous) => ({
      ...previous,
      users: previous.users.map((user) => user.id === currentUser.id
        ? { ...user, plan: result.plan, status: 'active' }
        : user),
      subscriptionRequests: previous.subscriptionRequests.map((request) => request.id === result.requestId
        ? { ...request, status: 'approved' as const, updatedAt: result.activatedAt }
        : request),
    }));
    try {
      await refreshCashWorkflow();
    } catch {
      // The activation response is authoritative; a later sync can reconcile the full snapshot.
    }
    fireToast(
      result.duplicate ? 'Référence déjà utilisée' : 'Souscription activée',
      result.duplicate
        ? 'Actualisez l’onglet Abonnement pour vérifier l’état du compte.'
        : `${PLANS[result.plan].name} et ses avantages sont maintenant disponibles.`,
      result.duplicate ? 'info' : 'success'
    );
    return { duplicate: result.duplicate };
  };

  const handleWaveCheckout = async (requestedPlan: Extract<PlanId, 'starter' | 'pro'>): Promise<string> => {
    if (CASH_ONLY_PAYMENTS) {
      throw new Error('Le Checkout Wave est désactivé en mode espèces. Demandez une référence au webmaster.');
    }
    if (!currentUser) throw new Error('Offre invalide.');
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      throw new Error('Le Checkout Wave nécessite une connexion et une session Supabase. Aucune activation locale n’a été effectuée.');
    }
    const requestId = generateId('req');
    const intentId = generateId('pay');
    const reference = `WV-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    let result;
    try {
      result = await createWaveCheckout(requestedPlan, reference, {
        intentId,
        subscriptionRequestId: requestId,
      });
    } catch (error) {
      // The server may have saved a pending intent before Wave rejected the
      // request. Reconcile it without inventing a local paid/pending record.
      void fetchSupabaseDatabase()
        .then((remote) => { if (remote) void mergeRemoteDatabase(remote); })
        .catch(() => undefined);
      fireToast('Checkout non créé', 'Aucun plan n’a été activé. Vérifiez la configuration Wave.', 'warning');
      throw error;
    }

    // Payment intents and subscription requests are server-owned. Reconcile
    // their real UUIDs instead of queueing a second local create/update.
    try {
      const remote = await fetchSupabaseDatabase();
      if (remote) await mergeRemoteDatabase(remote);
    } catch {
      // The launch URL is still valid; Realtime/manual sync will reconcile.
    }
    fireToast('Checkout Wave créé', 'Finalisez le paiement dans Wave ; l’activation attend le webhook.', 'info');
    return result.waveLaunchUrl;
  };

  const inviteToken = location.route.name === 'invite' ? location.route.token : null;
  const isResetPasswordRoute = location.route.name === 'reset-password';
  const isEmailVerificationRoute = location.route.name === 'verify-email';

  if (isResetPasswordRoute) {
    return (
      <MotionConfig reducedMotion="user">
        <Suspense fallback={<AppChunkFallback />}>
          <ResetPasswordView
            supabaseConfigured={isSupabaseConfigured}
            initialError={initialAuthError}
            onReset={handleResetPassword}
            onRequestReset={handleForgotPassword}
            onBack={() => void handleAuthBack()}
          />
        </Suspense>
        <PowerUpToast event={toast} onDismiss={() => setToast(null)} />
      </MotionConfig>
    );
  }

  if (isEmailVerificationRoute) {
    return (
      <MotionConfig reducedMotion="user">
        <Suspense fallback={<AppChunkFallback />}>
          <EmailVerificationView
            supabaseConfigured={isSupabaseConfigured}
            initialError={initialAuthError}
            onVerified={handleEmailVerified}
            onResend={handleResendVerification}
            onBack={() => void handleAuthBack()}
          />
        </Suspense>
        <PowerUpToast event={toast} onDismiss={() => setToast(null)} />
      </MotionConfig>
    );
  }

  const handleRequestInviteMagicLink = async (email: string) => {
    if (!inviteToken) return;
    await requestManagerMagicLink(email, inviteToken);
  };

  const handleAcceptRemoteInvite = async (password: string) => {
    if (!inviteToken) throw new Error('Jeton d’invitation introuvable.');
    const passwordValidation = passwordSchema.safeParse(password);
    if (!passwordValidation.success) throw new Error(passwordValidation.error.issues[0]?.message ?? 'Mot de passe invalide.');
    const authUser = await getSupabaseAuthUser();
    if (!authUser?.email) throw new Error('La session Supabase ou son adresse email est introuvable.');
    const remoteBeforeAccept = await fetchSupabaseDatabase().catch(() => null);
    const invitation = remoteBeforeAccept?.managerInvites?.find((item) => item.inviteToken === inviteToken)
      ?? db.managerInvites.find((item) => item.inviteToken === inviteToken);
    if (!invitation) throw new Error('Invitation introuvable. Actualisez les données puis réessayez.');
    if (invitation.status !== 'pending') throw new Error('Cette invitation est déjà acceptée ou révoquée.');
    if (isManagerInviteExpired(invitation)) {
      throw new Error('Cette invitation a expiré. Demandez une nouvelle invitation.');
    }
    const invitedEmail = invitation.email;
    const profileEmail = remoteBeforeAccept?.users?.find((user) => user.id === authUser.id)?.email
      ?? authUser.email;
    if (profileEmail.toLowerCase() !== invitedEmail.toLowerCase()) {
      throw new Error('Cette invitation est réservée à une autre adresse email.');
    }
    if (remoteBeforeAccept) await mergeRemoteDatabase(remoteBeforeAccept);
    const passwordResult = await updatePasswordSupabase(password);
    if ('error' in passwordResult) throw new Error(passwordResult.error);
    await acceptManagerInvite(inviteToken);
    const remote = await fetchSupabaseDatabase().catch(() => null);
    const userId = (await getSupabaseSessionUserId()) ?? authUser.id;
    const remoteUser = remote?.users?.find((user) => user.id === userId);
    if (remote) await mergeRemoteDatabase(remote);
    if (!remoteUser) {
      // The RPC has already committed the invitation. If the follow-up read
      // failed, keep an offline-consistent profile without queueing a second
      // remote mutation; the next Supabase refresh remains authoritative.
      replaceDatabaseWithoutQueue((previous) => {
        const existing = previous.users.find((user) =>
          user.id === userId || user.email.toLowerCase() === invitation.email.toLowerCase()
        );
        const owner = previous.users.find((user) => user.id === invitation.ownerId);
        const emailName = invitation.email.split('@')[0] || 'Invité';
        const fullName = existing?.fullName || (emailName.length >= 2 ? emailName : 'Invité');
        const manager: UserAccount = {
          ...(existing ?? {}),
          id: userId,
          fullName,
          email: invitation.email,
          phone: existing?.phone ?? '',
          role: invitation.role,
          ownerId: invitation.ownerId,
          permissions: invitation.permissions,
          plan: owner?.plan ?? existing?.plan ?? 'free_trial',
          status: 'active',
          createdAt: existing?.createdAt ?? new Date().toISOString(),
          city: existing?.city ?? owner?.city ?? 'Abidjan',
          onboardingCompleted: true,
        };
        return {
          ...previous,
          users: [
            manager,
            ...previous.users.filter((user) =>
              user.id !== userId && user.email.toLowerCase() !== invitation.email.toLowerCase()
            ),
          ],
          managerInvites: previous.managerInvites.map((item) =>
            item.inviteToken === inviteToken
              ? { ...item, status: 'accepted', updatedAt: new Date().toISOString() }
              : item
          ),
        };
      });
    }
    setCurrentUserId(userId);
    saveSessionUserId(userId);
    void saveSessionToIDB(userId);
    navigate('/app/dashboard');
    fireToast('Invitation acceptée', 'Votre rôle et vos permissions ont été mis à jour.', 'success');
  };

  const handleAcceptLocalInvite = (invite: ManagerInvite) => {
    if (invite.status !== 'pending') return;
    if (isManagerInviteExpired(invite)) {
      fireToast('Invitation expirée', 'Demandez une nouvelle invitation à la station.', 'warning');
      return;
    }
    const owner = db.users.find((user) => user.id === invite.ownerId);
    const existing = db.users.find((user) => user.email.toLowerCase() === invite.email.toLowerCase());
    const manager: UserAccount = existing
      ? {
          ...existing,
          role: invite.role,
          ownerId: invite.ownerId,
          permissions: invite.permissions,
          plan: owner?.plan ?? existing.plan,
          status: 'active',
        }
      : {
          id: generateId('mgr'),
          fullName: invite.email.split('@')[0],
          email: invite.email,
          phone: '',
          role: invite.role,
          ownerId: invite.ownerId,
          permissions: invite.permissions,
          plan: owner?.plan ?? 'free_trial',
          status: 'active',
          createdAt: new Date().toISOString(),
          city: owner?.city ?? 'Abidjan',
          onboardingCompleted: true,
        };
    setDb((previous) => ({
      ...previous,
      users: existing
        ? previous.users.map((user) => (user.id === existing.id ? manager : user))
        : [manager, ...previous.users],
      managerInvites: previous.managerInvites.map((item) =>
        item.id === invite.id ? { ...item, status: 'accepted', updatedAt: new Date().toISOString() } : item
      ),
    }));
    setCurrentUserId(manager.id);
    saveSessionUserId(manager.id);
    void saveSessionToIDB(manager.id);
    navigate('/app/dashboard');
    fireToast('Invitation acceptée en local', 'Vos permissions sont actives sur cet appareil.', 'success');
  };

  if (inviteToken) {
    return (
      <MotionConfig reducedMotion="user">
        <Suspense fallback={<AppChunkFallback />}>
          <ManagerInviteView
            token={inviteToken}
            db={db}
            currentUser={currentUser}
            supabaseConfigured={isSupabaseConfigured}
            initialError={initialAuthError}
            onRequestMagicLink={handleRequestInviteMagicLink}
            onAcceptRemote={handleAcceptRemoteInvite}
            onAcceptLocal={handleAcceptLocalInvite}
            onBack={() => navigate('/')}
          />
        </Suspense>
        <PowerUpToast event={toast} onDismiss={() => setToast(null)} />
      </MotionConfig>
    );
  }

  // Public legal documents remain available with or without a session.
  const legalSection = location.route.name === 'legal' ? location.route.section : null;
  if (legalSection) {
    return (
      <MotionConfig reducedMotion="user">
        <Suspense fallback={<AppChunkFallback />}>
          <LegalView
            initialSection={legalSection}
            onBack={() => navigate('/')}
          />
        </Suspense>
        <PowerUpToast event={toast} onDismiss={() => setToast(null)} />
      </MotionConfig>
    );
  }

  // The logged-out home page is a real public storefront. Authentication and
  // registration keep their dedicated routes and callbacks.
  if (!currentUser && location.route.name === 'home') {
    return (
      <MotionConfig reducedMotion="user">
        <Suspense fallback={<AppChunkFallback />}>
          <LandingPage />
        </Suspense>
        <PowerUpToast event={toast} onDismiss={() => setToast(null)} />
      </MotionConfig>
    );
  }

  const renderAuthFallback = () => (
    <MotionConfig reducedMotion="user">
      <Suspense fallback={<AppChunkFallback />}>
        <AuthScreen
          users={db.users}
          initialMode={location.route.name === 'login' ? 'login' : 'register'}
          initialError={initialAuthError}
          onLogin={handleLogin}
          onQuickLogin={handleQuickLogin}
          onRegister={handleRegister}
          onForgotPassword={handleForgotPassword}
          onResendVerification={handleResendVerification}
          allowDemo={import.meta.env.DEV && !isSupabaseConfigured}
        />
      </Suspense>
      <PowerUpToast event={toast} onDismiss={() => setToast(null)} />
    </MotionConfig>
  );

  async function handleRejectSubscriptionRequest(requestId: string, note: string): Promise<void> {
    const request = db.subscriptionRequests.find((item) => item.id === requestId);
    if (!request) throw new Error('Demande introuvable.');
    const isCash = isCashSubscriptionRequest(request);
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      if (isCash) throw new Error('Le refus espèces nécessite une connexion et une session webmaster.');
      // Local demo mode never activates a plan; it only preserves the old non-cash review behavior.
      updateSaas((saas) => ({
        ...saas,
        subscriptionRequests: saas.subscriptionRequests.map((item) => item.id === requestId
          ? { ...item, status: 'rejected', adminNote: note, reviewedAt: new Date().toISOString() }
          : item),
      }));
      fireToast('Demande refusée', 'Le client pourra soumettre une nouvelle demande.', 'warning');
      return;
    }
    try {
      if (isCash) await rejectCashSubscriptionRequest(requestId, note);
      else await reviewNonCashSubscriptionRequest(requestId, 'rejected', note);
      replaceDatabaseWithoutQueue((previous) => ({
        ...previous,
        subscriptionRequests: previous.subscriptionRequests.map((item) => item.id === requestId
          ? { ...item, status: 'rejected', adminNote: note, reviewedAt: new Date().toISOString() }
          : item),
      }));
      try { await refreshCashWorkflow(); } catch { /* Realtime will reconcile. */ }
      fireToast('Demande refusée', 'Le owner a été informé et aucune référence ne reste active.', 'warning');
    } catch (error) {
      fireToast('Action non effectuée', error instanceof Error ? error.message : 'La demande n’a pas pu être refusée.', 'warning');
      throw error;
    }
  };

  async function handleIssueCashReference(requestId: string, note: string): Promise<void> {
    if (currentUser?.role !== 'super_admin') throw new Error('Accès réservé au webmaster.');
    const request = db.subscriptionRequests.find((item) => item.id === requestId);
    if (!request || !isCashSubscriptionRequest(request)) throw new Error('Demande espèces introuvable.');
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      throw new Error('L’émission de la référence nécessite une connexion et une session webmaster.');
    }
    try {
      const result = await confirmCashPaymentAndIssue(requestId, note);
      replaceDatabaseWithoutQueue((previous) => ({
        ...previous,
        subscriptionRequests: previous.subscriptionRequests.map((item) => item.id === requestId
          ? { ...item, reviewedAt: new Date().toISOString(), adminNote: note || item.adminNote }
          : item),
      }));
      try { await refreshCashWorkflow(); } catch { /* Realtime/manual sync will reconcile. */ }
      fireToast(
        result.duplicate ? 'Référence déjà active' : 'Encaissement confirmé, référence protégée',
        result.deliveryStatus === 'communicated'
          ? 'La transmission provider existe déjà. Le plan reste en attente de la saisie Owner.'
          : 'Le code n’est pas affiché dans React. Choisissez SMS, WhatsApp ou e-mail pour le transmettre.',
        'success'
      );
    } catch (error) {
      fireToast('Référence non émise', error instanceof Error ? error.message : 'Impossible d’émettre la référence.', 'warning');
      throw error;
    }
  };

  async function handleTransmitCashReference(
    requestId: string,
    channel: CashReferenceTransmissionChannel,
  ): Promise<void> {
    if (currentUser?.role !== 'super_admin') throw new Error('Accès réservé au webmaster.');
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      throw new Error('La transmission nécessite une connexion et une session webmaster.');
    }
    await transmitCashReference(requestId, channel);
    try { await refreshCashWorkflow(); } catch { /* Realtime/manual sync will reconcile. */ }
    fireToast('Transmission confirmée par le provider', 'Le statut a été enregistré sans journaliser le code.', 'success');
  }

  async function handleRevokeCashReference(referenceId: string): Promise<void> {
    if (currentUser?.role !== 'super_admin') throw new Error('Accès réservé au webmaster.');
    if (!isSupabaseConfigured || !offlineSync.isOnline) {
      throw new Error('La révocation nécessite une connexion et une session webmaster.');
    }
    try {
      await revokeCashSubscriptionReference(referenceId);
      try { await refreshCashWorkflow(); } catch { /* Realtime/manual sync will reconcile. */ }
      fireToast('Référence révoquée', 'Le owner doit demander une nouvelle référence.', 'warning');
    } catch (error) {
      fireToast('Révocation non effectuée', error instanceof Error ? error.message : 'Impossible de révoquer la référence.', 'warning');
      throw error;
    }
  }

  const renderWebmasterFallback = () => (
    <MotionConfig reducedMotion="user">
      <Suspense fallback={<AppChunkFallback />}>
        <WebmasterGate
          onLogin={handleWebmasterLogin}
          onBackToClient={() => navigate('/')}
        />
      </Suspense>
      <PowerUpToast event={toast} onDismiss={() => setToast(null)} />
    </MotionConfig>
  );

  if (location.route.name === 'webmaster' && !currentUser) {
    return (
      <WebmasterGuard currentUser={currentUser} fallback={renderWebmasterFallback}>
        {renderWebmasterShell}
      </WebmasterGuard>
    );
  }

  // All hooks have run; private shells below can now rely on an authenticated user.
  if (!currentUser) return renderAuthFallback();

  function renderWebmasterShell() {
    const currentUser = sessionUser!;
    return (
      <MotionConfig reducedMotion="user">
        <div className="webmaster-shell flex min-h-0 w-full min-w-0 overflow-hidden canvas-futuristic" data-theme={theme}>
          <aside className="hidden md:flex w-64 min-h-0 flex-col sidebar-obsidian text-white shrink-0">
          <div className="px-6 py-5 border-b border-white/10">
            <span className="font-display text-lg font-extrabold tracking-tight">LavePro CI</span>
            <p className="text-xs text-sky-300 mt-0.5">Espace Webmaster</p>
          </div>
          <nav className="min-h-0 flex-1 overflow-y-auto p-4 space-y-1">
            <div className="flex items-center gap-2.5 rounded-lg bg-white/10 px-3.5 py-2.5 text-sm font-semibold text-white">
              <ShieldCheck className="h-4 w-4 text-amber-300" />
              <span>Administration réseau</span>
            </div>
          </nav>
          <div className="p-4 border-t border-white/10 space-y-3">
            <div className="flex items-center gap-3">
              <EmailAvatar
                email={currentUser.email}
                name={currentUser.fullName}
                size={96}
                className="h-9 w-9 rounded-full object-cover border border-white/20"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate">{currentUser.fullName}</p>
                <p className="text-[11px] text-slate-400 truncate">{currentUser.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
            >
              <LogOut className="h-3.5 w-3.5" />
              Déconnexion
            </button>
          </div>
        </aside>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="md:hidden flex shrink-0 items-center justify-between px-4 py-3 bg-slate-900 text-white">
            <span className="font-display text-base font-extrabold">LavePro CI · Admin</span>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 rounded-md border border-white/20 px-2.5 py-1.5 text-xs font-medium"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sortir
            </button>
          </header>

          <main className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
            <Suspense fallback={<AppChunkFallback />}>
              <SuperAdminWorkspace
                initialTab={location.route.name === 'webmaster' ? WEBMASTER_TAB_MAP[location.route.tab] : 'dashboard'}
                onTabChange={(next) => navigate(next === 'dashboard' ? '/webmaster' : `/webmaster/${next}`)}
                users={db.users}
                stations={db.stations}
                requests={db.subscriptionRequests}
                supportTickets={db.supportTickets}
                paymentIntents={db.paymentIntents}
                managerInvites={db.managerInvites}
                nowMs={nowMs}
                auditEntries={db.auditEntries}
                currentUser={currentUser}
                cashOnly={CASH_ONLY_PAYMENTS}
                onRejectRequest={handleRejectSubscriptionRequest}
                onIssueReference={handleIssueCashReference}
                onTransmitReference={handleTransmitCashReference}
                onRevokeReference={handleRevokeCashReference}
                onUpdatePassword={handleWebmasterPasswordChange}
                messages={subscriptionMessages}
                cashReferences={cashReferences}
                onUpdateUserStatus={(userId, status: AccountStatus) => {
                if (isSupabaseConfigured) {
                  void updateProfileStatusSupabase(userId, status);
                }
                updateAuth((auth) => ({
                  ...auth,
                  users: auth.users.map((u) => (u.id === userId ? { ...u, status } : u)),
                }));
                fireToast(
                  status === 'active' ? 'Compte client activé' : 'Statut mis à jour',
                  status === 'active' ? 'Le propriétaire peut désormais se connecter.' : 'Compte suspendu.',
                  status === 'active' ? 'success' : 'warning'
                );
              }}
                onExtendTrial={(userId, days) => {
                updateAuth((auth) => ({
                  ...auth,
                  users: auth.users.map((u) => {
                    if (u.id !== userId) return u;
                    const base = u.trialEndsAt && new Date(u.trialEndsAt).getTime() > Date.now()
                      ? new Date(u.trialEndsAt).getTime()
                      : Date.now();
                    return {
                      ...u,
                      status: 'active',
                      trialEndsAt: new Date(base + days * 24 * 60 * 60 * 1000).toISOString(),
                    };
                  }),
                }));
                fireToast(`Essai prolongé de +${days} jours`, 'Le chronomètre a été mis à jour.', 'success');
              }}
                onReplySupport={(ticketId, body) => {
                if (containsCashReferenceCode(body)) {
                  fireToast('Message refusé', 'Un code de validation ne peut pas être envoyé dans le chat.', 'warning');
                  return;
                }
                const nowIso = new Date().toISOString();
                const messageId = generateId('msg');
                updateSaas((saas) => ({
                  ...saas,
                  supportTickets: saas.supportTickets.map((t) =>
                    t.id === ticketId
                      ? {
                          ...t,
                          status: t.status === 'open' ? 'in_progress' : t.status,
                          updatedAt: nowIso,
                          messages: [
                            ...t.messages,
                            {
                              id: messageId,
                              localId: messageId,
                              ticketId,
                              senderId: currentUser.id,
                              senderRole: 'super_admin',
                              senderName: currentUser.fullName,
                              body: sanitizeText(body, 1000),
                              createdAt: nowIso,
                              updatedAt: nowIso,
                            },
                          ],
                        }
                      : t
                  ),
                }));
                fireToast('Réponse envoyée', 'Le propriétaire de la station la verra immédiatement.', 'success');
              }}
                onUpdateSupportStatus={(ticketId, status: SupportStatus) => {
                updateSaas((saas) => ({
                  ...saas,
                  supportTickets: saas.supportTickets.map((t) =>
                    t.id === ticketId ? { ...t, status, updatedAt: new Date().toISOString() } : t
                  ),
                }));
                fireToast('Statut support mis à jour', status === 'resolved' ? 'Ticket marqué résolu.' : 'Ticket mis à jour.', 'info');
                }}
              />
            </Suspense>
          </main>
        </div>

        <PowerUpToast event={toast} onDismiss={() => setToast(null)} />
        </div>
      </MotionConfig>
    );
  }

  function renderOwnerShell() {
  const currentUser = sessionUser!;
  const hasLocalSnapshot = [
    db.stations, db.bays, db.washers, db.tickets, db.inventory, db.clients, db.tasks,
    db.subscriptionRequests, db.supportTickets, db.cashSessions, db.expenses,
    db.payrollEntries, db.managerInvites, db.paymentIntents, db.fleetAccounts,
    db.fleetInvoices, db.auditEntries,
  ].some((collection) => collection.length > 0);
  const screenLoading = !idbHydrated || (!hasLocalSnapshot && databaseQuery.isLoading);
  const screenError = !hasLocalSnapshot && (
    databaseQuery.errorMessage
    || (!offlineSync.isOnline ? 'Vous êtes hors ligne et aucune copie locale n’est disponible.' : null)
  );
  const screenEmpty = activeTab === 'reports'
    ? db.tickets.length === 0 && db.expenses.length === 0 && db.cashSessions.length === 0 && db.payrollEntries.length === 0
    : activeTab === 'audit'
      ? db.auditEntries.length === 0 && db.tickets.length === 0
      : false;
  const retryScreen = () => {
    void databaseQuery.refetch();
    setTicketRefreshKey((key) => key + 1);
    void offlineSync.syncNow(true).catch(() => undefined);
  };
  // Actions
  const handleCreateTicket = (input: {
    plateNumber: string;
    clientName: string;
    clientPhone: string;
    vehicleType: VehicleType;
    formulaId: WashFormulaId;
    paymentMethod: PaymentMethod;
    paid: boolean;
    bayId?: string;
    washerIds: string[];
    notes?: string;
  }) => {
    if (!activeStation || !currentUser || !permissions.canManageTickets) return;
    const validation = ticketSchema.safeParse(input);
    if (!validation.success) {
      fireToast('Ticket invalide', validation.error.issues[0]?.message ?? 'Vérifiez les informations saisies.', 'warning');
      return;
    }
    const values = validation.data;
    const formula = getFormulaDetails(activeStation, values.formulaId);
    const price = getFormulaPrice(activeStation, values.formulaId, values.vehicleType);
    if (!formula || !formula.enabled || price <= 0) {
      fireToast('Tarif invalide', 'Activez une formule avec un prix supérieur à zéro avant de créer le ticket.', 'warning');
      return;
    }
    const ticketNumber = `${activeStation.name.slice(0, 2).toUpperCase()}-${String(
      100 + db.tickets.length + 1
    )}`;
    const ticketId = generateId('tkt');
    const nowIso = new Date().toISOString();
    const startingNow = Boolean(values.bayId);
    const plateNumber = normalizePlate(values.plateNumber);
    const auditEntry = createAuditEntry({
      stationId: activeStation.id,
      ticketId,
      actorId: currentUser.id,
      actorName: currentUser.fullName,
      action: 'ticket_created',
      label: `Création ${ticketNumber}`,
      newValue: ticketNumber,
      amount: price,
    });

    setDb((prev) => ({
      ...prev,
      tickets: [
        {
          id: ticketId,
          ticketNumber,
          stationId: activeStation.id,
          plateNumber,
          clientName: sanitizeText(values.clientName ?? '', 80),
          clientPhone: sanitizeText(values.clientPhone ?? '', 30),
          vehicleType: values.vehicleType,
          formulaId: values.formulaId,
          formulaName: formula.name,
          price,
          paymentMethod: 'cash',
          paid: values.paid && canCollectPayment,
          status: startingNow ? 'washing' : 'waiting',
          bayId: values.bayId,
          washerIds: values.washerIds,
          notes: values.notes,
          createdAt: nowIso,
          startedAt: startingNow ? nowIso : undefined,
          estimatedMinutes: formula.estimatedMinutes,
        },
        ...prev.tickets,
      ],
      auditEntries: [auditEntry, ...prev.auditEntries],
      bays: values.bayId
        ? prev.bays.map((bay) =>
            bay.id === values.bayId
              ? {
                  ...bay,
                  status: 'occupied',
                  currentTicketId: ticketId,
                  assignedWasherIds: values.washerIds,
                  startedAt: nowIso,
                  estimatedMinutes: formula.estimatedMinutes,
                }
              : bay
          )
        : prev.bays,
      washers: startingNow
        ? prev.washers.map((washer) =>
            values.washerIds.includes(washer.id) ? { ...washer, status: 'occupe' } : washer
          )
        : prev.washers,
    }));

    fireToast(
      `Ticket ${ticketNumber} créé`,
      startingNow
        ? `${plateNumber} envoyé en lavage immédiatement.`
        : `${plateNumber} ajouté en file d’attente.`,
      'success', 'wash'
    );
  };

  const handleDeleteTicket = (ticketId: string) => {
    if (!permissions.canDeleteTickets) {
      fireToast('Suppression interdite', 'Votre rôle ne peut pas supprimer des tickets.', 'warning');
      return;
    }
    const localTicket = db.tickets.find((item) => item.id === ticketId);
    const ticket = localTicket ?? ticketPage?.tickets.find((item) => item.id === ticketId);
    if (!ticket || (activeStation && ticket.stationId !== activeStation.id)) return;
    if (ticket.paid || ticket.status === 'completed' || ticket.status === 'cancelled') {
      fireToast(
        'Suppression bloquée',
        'Un ticket déjà encaissé, terminé ou annulé est immuable pour préserver l’intégrité comptable.',
        'warning',
        'cash'
      );
      return;
    }
    if (!window.confirm(`Supprimer le ticket ${ticket.ticketNumber} ?`)) return;
    if (!localTicket) {
      void offlineSync.enqueueChange(
        'ticket',
        'delete',
        `Suppression ticket · ${ticket.ticketNumber}`,
        { id: ticketId, updatedAt: new Date().toISOString() },
        ticketId
      );
    }
    const auditEntry = currentUser && activeStation
      ? createAuditEntry({
          stationId: activeStation.id,
          ticketId: ticket.id,
          actorId: currentUser.id,
          actorName: currentUser.fullName,
          action: 'ticket_cancelled',
          label: `Suppression ${ticket.ticketNumber}`,
          oldValue: ticket.status,
          newValue: 'deleted',
          amount: ticketNetAmount(ticket),
          reason: 'Suppression autorisée du ticket',
        })
      : null;
    setDb((previous) => ({
      ...previous,
      ...(auditEntry ? { auditEntries: [auditEntry, ...previous.auditEntries] } : {}),
      tickets: previous.tickets.filter((item) => item.id !== ticketId),
      bays: previous.bays.map((bay) =>
        bay.currentTicketId === ticketId
          ? {
              ...bay,
              status: 'available',
              currentTicketId: undefined,
              assignedWasherIds: [],
              startedAt: undefined,
            }
          : bay
      ),
      washers: previous.washers.map((washer) =>
        ticket.washerIds.includes(washer.id) ? { ...washer, status: 'disponible' } : washer
      ),
    }));
    setTicketRefreshKey((key) => key + 1);
    fireToast('Ticket supprimé', `${ticket.ticketNumber} · ${ticket.plateNumber}`, 'info', 'wash');
  };

  const handleAssignTicketToBay = (bayId: string, ticketId: string, washerIds: string[]) => {
    const ticket = db.tickets.find((t) => t.id === ticketId);
    if (!ticket) return;
    const nowIso = new Date().toISOString();
    setDb((prev) => ({
      ...prev,
      bays: prev.bays.map((b) =>
        b.id === bayId
          ? {
              ...b,
              status: 'occupied',
              currentTicketId: ticketId,
              assignedWasherIds: washerIds,
              startedAt: nowIso,
              estimatedMinutes: ticket.estimatedMinutes,
            }
          : b
      ),
      tickets: prev.tickets.map((t) =>
        t.id === ticketId
          ? { ...t, bayId, washerIds, status: 'washing', startedAt: nowIso }
          : t
      ),
      washers: prev.washers.map((w) =>
        washerIds.includes(w.id) ? { ...w, status: 'occupe' } : w
      ),
    }));
    fireToast('Lavage démarré !', `${ticket.ticketNumber} · ${ticket.plateNumber} en baie.`, 'info', 'wash');
  };

  const handleAdvanceBayStatus = (bayId: string, nextStatus: BayStatus | 'complete') => {
    const bay = db.bays.find((b) => b.id === bayId);
    if (!bay || !bay.currentTicketId) return;
    const ticket = db.tickets.find((t) => t.id === bay.currentTicketId);
    const nowIso = new Date().toISOString();

    if (nextStatus === 'complete') {
      if (ticket?.status === 'cancelled') {
        fireToast('Ticket annulé', 'Impossible de clôturer un ticket annulé.', 'warning', 'wash');
        return;
      }
      const lockKey = `ticket_complete:${bay.currentTicketId}`;
      if (inFlightFinanceRef.current.has(lockKey)) return;
      inFlightFinanceRef.current.add(lockKey);

      const previousBay = { ...bay };
      const previousTicket = ticket ? { ...ticket } : null;
      const previousWashers = db.washers.filter((w) => bay.assignedWasherIds.includes(w.id)).map((w) => ({ ...w }));
      const shareCount = Math.max(1, bay.assignedWasherIds.length);
      const isNewlyCompleted = Boolean(ticket && ticket.status !== 'completed');
      const netAmount = ticket ? ticketNetAmount(ticket) : 0;
      const willBePaid = Boolean(ticket && (ticket.paid || canCollectPayment));
      const matchedClient =
        isNewlyCompleted && ticket && willBePaid
          ? db.clients.find(
              (c) =>
                c.stationId === ticket.stationId &&
                normalizePlateKey(c.plateNumber) === normalizePlateKey(ticket.plateNumber)
            )
          : undefined;
      const previousClient = matchedClient ? { ...matchedClient } : null;

      setDb((prev) => ({
        ...prev,
        bays: prev.bays.map((b) =>
          b.id === bayId
            ? { ...b, status: 'available', currentTicketId: undefined, assignedWasherIds: [], startedAt: undefined }
            : b
        ),
        tickets: prev.tickets.map((t) =>
          t.id === bay.currentTicketId
            ? { ...t, status: 'completed', paid: t.paid || canCollectPayment, paymentMethod: canCollectPayment && !t.paid ? 'cash' : t.paymentMethod, completedAt: nowIso, updatedAt: nowIso }
            : t
        ),
        washers: prev.washers.map((w) => {
          if (!bay.assignedWasherIds.includes(w.id)) return w;
          const comm = ticket && isNewlyCompleted && willBePaid
            ? Math.round(((netAmount * w.commissionPercent) / 100) / shareCount)
            : 0;
          return {
            ...w,
            status: 'disponible',
            washesToday: w.washesToday + (isNewlyCompleted && willBePaid ? 1 : 0),
            earnedToday: w.earnedToday + comm,
          };
        }),
        clients:
          matchedClient && ticket
            ? prev.clients.map((c) =>
                c.id === matchedClient.id
                  ? {
                      ...c,
                      washesCount: c.washesCount + 1,
                      totalSpent: c.totalSpent + netAmount,
                      lastVisit: nowIso,
                    }
                  : c
              )
            : prev.clients,
      }));

      void completeWashTicketRpc({ ticketId: bay.currentTicketId })
        .then((result) => {
          if (!result.ok && !result.rpcUnavailable) {
            setDb((prev) => ({
              ...prev,
              bays: prev.bays.map((b) => (b.id === bayId ? previousBay : b)),
              tickets: previousTicket
                ? prev.tickets.map((t) => (t.id === previousTicket.id ? previousTicket : t))
                : prev.tickets,
              washers: prev.washers.map((w) => previousWashers.find((old) => old.id === w.id) ?? w),
              clients: previousClient
                ? prev.clients.map((c) => (c.id === previousClient.id ? previousClient : c))
                : prev.clients,
            }));
            fireToast('Clôture refusée par le serveur', result.error ?? 'La baie reste active.', 'warning', 'wash');
          }
        })
        .finally(() => {
          inFlightFinanceRef.current.delete(lockKey);
        });


      if (matchedClient && matchedClient.washesCount + 1 >= matchedClient.freeWashThreshold) {
        fireToast(
          'Lavage gratuit débloqué !',
          `${matchedClient.plateNumber} a atteint ${matchedClient.washesCount + 1} visites.`,
          'upgrade', 'wash'
        );
      } else {
        fireToast(
          'Baie libérée & ticket clôturé !',
          ticket
            ? matchedClient
              ? `${ticket.plateNumber} encaissé (+1 fidélité enregistré).`
              : `${ticket.plateNumber} encaissé et prêt.`
            : 'Véhicule livré.',
          'success', 'wash'
        );
      }
    } else {
      setDb((prev) => ({
        ...prev,
        bays: prev.bays.map((b) => (b.id === bayId ? { ...b, status: nextStatus } : b)),
        tickets: prev.tickets.map((t) =>
          t.id === bay.currentTicketId ? { ...t, status: nextStatus === 'drying' ? 'drying' : 'washing' } : t
        ),
      }));
      fireToast('Passage en séchage & finition', 'Dernière étape avant remise au client.', 'info', 'wash');
    }
  };

  const handleDeleteSupportTicket = (ticketId: string) => {
    const ticket = db.supportTickets.find((item) => item.id === ticketId);
    if (!ticket) return;
    if (ticket.subscriptionRequestId) {
      fireToast('Conversation protégée', 'Le chat cash Owner ↔ Super admin ne peut pas être supprimé.', 'warning');
      return;
    }
    if (!window.confirm(`Supprimer la conversation « ${ticket.subject} » ?`)) return;
    updateSaas((saas) => ({
      ...saas,
      supportTickets: saas.supportTickets.filter((item) => item.id !== ticketId),
    }));
    fireToast('Conversation supprimée', ticket.subject, 'info');
  };

  const handleDeleteSupportMessage = (ticketId: string, messageId: string) => {
    const ticket = db.supportTickets.find((item) => item.id === ticketId);
    if (ticket?.subscriptionRequestId) {
      fireToast('Message protégé', 'Les messages du chat cash ne peuvent pas être supprimés.', 'warning');
      return;
    }
    if (!window.confirm('Supprimer ce message ?')) return;
    updateSaas((saas) => ({
      ...saas,
      supportTickets: saas.supportTickets.map((ticket) =>
        ticket.id === ticketId
          ? {
              ...ticket,
              updatedAt: new Date().toISOString(),
              messages: ticket.messages.filter((message) => message.id !== messageId),
            }
          : ticket
      ),
    }));
    fireToast('Message supprimé', 'La conversation a été mise à jour.', 'info');
  };

  const handleDeleteStation = (stationId: string): SettingsResult => {
    const station = db.stations.find((item) => item.id === stationId);
    if (!currentUser || !permissions.canManageStations || (station && station.ownerId !== currentUser.id && currentUser.role !== 'super_admin')) {
      fireToast('Action propriétaire requise', 'Un gérant ne peut pas supprimer une station.', 'warning');
      return { ok: false, error: 'Un gérant ne peut pas supprimer une station.' };
    }
    if (!station) return { ok: false, error: 'Station introuvable.' };
    if (!window.confirm(`Supprimer la station ${station.name} et ses données ?`)) {
      return { ok: true, cancelled: true };
    }
    setDb((previous) => ({
      ...previous,
      stations: previous.stations.filter((item) => item.id !== stationId),
      bays: previous.bays.filter((item) => item.stationId !== stationId),
      washers: previous.washers.filter((item) => item.stationId !== stationId),
      tickets: previous.tickets.filter((item) => item.stationId !== stationId),
      inventory: previous.inventory.filter((item) => item.stationId !== stationId),
      clients: previous.clients.filter((item) => item.stationId !== stationId),
      tasks: previous.tasks.filter((item) => item.stationId !== stationId),
    }));
    if (selectedStationId === stationId) setSelectedStationId('');
    fireToast('Station supprimée', station.name, 'info', 'settings');
    return { ok: true, stationId };
  };

  const handleDeleteSubscriptionRequest = (requestId: string) => {
    const request = db.subscriptionRequests.find((item) => item.id === requestId);
    if (!request || !permissions.canManageStations) return;
    if (isCashSubscriptionRequest(request)) {
      fireToast('Demande espèces protégée', 'Le webmaster gère son cycle de validation ; aucun historique local n’est supprimé.', 'info');
      return;
    }
    if (!window.confirm('Supprimer cette demande d’abonnement ?')) return;
    updateSaas((saas) => ({
      ...saas,
      subscriptionRequests: saas.subscriptionRequests.filter((item) => item.id !== requestId),
    }));
    fireToast('Demande supprimée', request.paymentReference, 'info');
  };

  const handleDeleteStockItem = (itemId: string) => {
    const item = db.inventory.find((entry) => entry.id === itemId);
    if (!item || !activeStation || item.stationId !== activeStation.id || !permissions.canManageInventory) return;
    if (!window.confirm(`Supprimer ${item.name} du stock ?`)) return;
    updateFinance((finance) => ({
      ...finance,
      inventory: finance.inventory.filter((entry) => entry.id !== itemId),
    }));
    fireToast('Produit supprimé', item.name, 'info', 'cash');
  };

  const handleDeleteTask = (taskId: string) => {
    const task = db.tasks.find((item) => item.id === taskId);
    if (!task || !activeStation || task.stationId !== activeStation.id || !permissions.canManageTeam) return;
    if (!window.confirm(`Supprimer la tâche « ${task.title} » ?`)) return;
    updateOperations((operations) => ({
      ...operations,
      tasks: operations.tasks.filter((item) => item.id !== taskId),
    }));
    fireToast('Tâche supprimée', task.title, 'info');
  };

  const handleDeleteBay = (bayId: string) => {
    const bay = db.bays.find((item) => item.id === bayId);
    if (!bay || !activeStation || bay.stationId !== activeStation.id || !permissions.canManageBays) return;
    if (!window.confirm(`Supprimer ${bay.name} ?`)) return;
    setDb((previous) => ({
      ...previous,
      bays: previous.bays.filter((item) => item.id !== bayId),
      tickets: previous.tickets.map((ticket) =>
        ticket.bayId === bayId ? { ...ticket, bayId: undefined, status: 'waiting' } : ticket
      ),
      washers: previous.washers.map((washer) =>
        bay.assignedWasherIds.includes(washer.id) ? { ...washer, status: 'disponible' } : washer
      ),
    }));
    fireToast('Baie supprimée', bay.name, 'info', 'wash');
  };

  const handleMarkTicketPaid = (ticketId: string) => {
    const ticket = db.tickets.find((item) => item.id === ticketId);
    if (!ticket || !currentUser || !activeStation) return;
    if (!canCollectPayment) {
      fireToast('Encaissement non autorisé', 'Votre rôle ne peut pas enregistrer un paiement.', 'warning', 'cash');
      return;
    }
    if (ticket.status === 'cancelled') {
      fireToast('Ticket annulé', 'Impossible d’encaisser un ticket annulé.', 'warning', 'cash');
      return;
    }
    if (ticket.paid) {
      fireToast('Ticket déjà encaissé', ticket.ticketNumber, 'info', 'cash');
      return;
    }
    const lockKey = `ticket_pay:${ticketId}`;
    if (inFlightFinanceRef.current.has(lockKey)) return;
    inFlightFinanceRef.current.add(lockKey);
    const previousTicket = { ...ticket };
    const netAmount = ticketNetAmount(ticket);
    const entry = createAuditEntry({
      stationId: activeStation.id,
      ticketId: ticket.id,
      actorId: currentUser.id,
      actorName: currentUser.fullName,
      action: 'ticket_paid',
      label: `Encaissement ${ticket.ticketNumber}`,
      oldValue: ticket.paymentMethod,
      newValue: 'cash',
      amount: netAmount,
    });
    updateOperations((operations) => ({
      ...operations,
      tickets: operations.tickets.map((item) =>
        item.id === ticketId ? { ...item, paid: true, paymentMethod: 'cash', updatedAt: new Date().toISOString() } : item
      ),
      auditEntries: [entry, ...operations.auditEntries],
    }));
    void payWashTicketRpc({
      ticketId,
      paymentMethod: 'cash',
      amount: netAmount,
      idempotencyKey: `pay:${ticketId}`,
    })
      .then((result) => {
        if (!result.ok && !result.rpcUnavailable) {
          updateOperations((operations) => ({
            ...operations,
            tickets: operations.tickets.map((item) => (item.id === ticketId ? previousTicket : item)),
            auditEntries: operations.auditEntries.filter((audit) => audit.id !== entry.id),
          }));
          fireToast('Paiement refusé par le serveur', result.error ?? 'Vérifiez l’état du ticket.', 'warning', 'cash');
        }
      })
      .finally(() => {
        inFlightFinanceRef.current.delete(lockKey);
      });
    fireToast('Paiement encaissé en espèces', `${ticket.ticketNumber} · ${netAmount.toLocaleString('fr-FR')} FCFA`, 'success', 'cash');
  };

  const handleCancelTicket = (ticketId: string, reason: string) => {
    const ticket = db.tickets.find((item) => item.id === ticketId);
    if (!ticket || !currentUser || !activeStation || !reason.trim()) return;
    if (!permissions.canDeleteTickets) {
      fireToast('Annulation non autorisée', 'La permission de suppression des tickets est requise.', 'warning');
      return;
    }
    if (ticket.paid || ticket.status === 'completed' || ticket.status === 'cancelled') {
      fireToast(
        'Annulation bloquée',
        'Un ticket déjà encaissé, terminé ou annulé doit passer par une procédure de remboursement.',
        'warning',
        'cash'
      );
      return;
    }
    const previousTicket = { ...ticket };
    const trimmedReason = reason.trim();
    const entry = createAuditEntry({
      stationId: activeStation.id,
      ticketId: ticket.id,
      actorId: currentUser.id,
      actorName: currentUser.fullName,
      action: 'ticket_cancelled',
      label: `Annulation ${ticket.ticketNumber}`,
      oldValue: ticket.status,
      newValue: 'cancelled',
      amount: ticketNetAmount(ticket),
      reason: trimmedReason,
    });
    setDb((previous) => ({
      ...previous,
      tickets: previous.tickets.map((item) =>
        item.id === ticketId
          ? { ...item, status: 'cancelled', cancelledAt: new Date().toISOString(), cancelReason: trimmedReason, updatedAt: new Date().toISOString() }
          : item
      ),
      bays: previous.bays.map((bay) =>
        bay.currentTicketId === ticketId
          ? { ...bay, status: 'available', currentTicketId: undefined, assignedWasherIds: [], startedAt: undefined }
          : bay
      ),
      washers: previous.washers.map((washer) =>
        ticket.washerIds.includes(washer.id) ? { ...washer, status: 'disponible' } : washer
      ),
      auditEntries: [entry, ...previous.auditEntries],
    }));
    void cancelWashTicketRpc({ ticketId, reason: trimmedReason }).then((result) => {
      if (!result.ok && !result.rpcUnavailable) {
        updateOperations((operations) => ({
          ...operations,
          tickets: operations.tickets.map((item) => (item.id === ticketId ? previousTicket : item)),
          auditEntries: operations.auditEntries.filter((audit) => audit.id !== entry.id),
        }));
        fireToast('Annulation refusée par le serveur', result.error ?? 'Le ticket reste actif.', 'warning', 'wash');
      }
    });
    fireToast('Ticket annulé', `${ticket.ticketNumber} · motif consigné`, 'warning', 'wash');
  };

  const handleUpdateTicketPrice = (ticketId: string, price: number) => {
    const ticket = db.tickets.find((item) => item.id === ticketId);
    if (!ticket || !currentUser || !activeStation) return;
    if (ticket.paid || ticket.status === 'completed' || ticket.status === 'cancelled') {
      fireToast('Modification bloquée', 'Impossible de modifier le prix d’un ticket déjà encaissé, terminé ou annulé.', 'warning', 'cash');
      return;
    }
    const priceValidation = fcfAmountSchema.safeParse(price);
    if (!priceValidation.success || !permissions.canManagePricing) return;
    const entry = createAuditEntry({
      stationId: activeStation.id,
      ticketId: ticket.id,
      actorId: currentUser.id,
      actorName: currentUser.fullName,
      action: 'ticket_price_changed',
      label: `Prix ${ticket.ticketNumber}`,
      field: 'price',
      oldValue: ticket.price,
      newValue: priceValidation.data,
      amount: priceValidation.data - ticket.price,
    });
    updateOperations((operations) => ({
      ...operations,
      tickets: operations.tickets.map((item) =>
        item.id === ticketId
          ? { ...item, originalPrice: item.originalPrice ?? item.price, price: priceValidation.data, updatedAt: new Date().toISOString() }
          : item
      ),
      auditEntries: [entry, ...operations.auditEntries],
    }));
    fireToast('Prix du ticket modifié', `${ticket.ticketNumber} · ${priceValidation.data.toLocaleString('fr-FR')} FCFA`, 'info', 'wash');
  };

  const handleDiscountTicket = (ticketId: string, amount: number, reason: string) => {
    const ticket = db.tickets.find((item) => item.id === ticketId);
    if (!ticket || !currentUser || !activeStation || !reason.trim() || !permissions.canViewProfit) return;
    if (ticket.paid || ticket.status === 'completed' || ticket.status === 'cancelled') {
      fireToast('Remise bloquée', 'Impossible d’appliquer une remise sur un ticket déjà encaissé, terminé ou annulé.', 'warning', 'cash');
      return;
    }
    const amountValidation = positiveFcfAmountSchema.safeParse(amount);
    if (!amountValidation.success || amountValidation.data > ticket.price) return;
    const previousTicket = { ...ticket };
    const trimmedReason = reason.trim();
    const oldNet = ticketNetAmount(ticket);
    const newDiscount = Math.min(ticket.price, (ticket.discountAmount ?? 0) + amountValidation.data);
    const newNet = Math.max(0, ticket.price - newDiscount);
    const entry = createAuditEntry({
      stationId: activeStation.id,
      ticketId: ticket.id,
      actorId: currentUser.id,
      actorName: currentUser.fullName,
      action: 'ticket_discount',
      label: `Remise ${ticket.ticketNumber}`,
      field: 'discountAmount',
      oldValue: oldNet,
      newValue: newNet,
      amount: amountValidation.data,
      reason: trimmedReason,
    });
    updateOperations((operations) => ({
      ...operations,
      tickets: operations.tickets.map((item) =>
        item.id === ticketId
          ? { ...item, originalPrice: item.originalPrice ?? item.price, discountAmount: newDiscount, updatedAt: new Date().toISOString() }
          : item
      ),
      auditEntries: [entry, ...operations.auditEntries],
    }));
    void applyTicketDiscountRpc({
      ticketId,
      discountAmount: newDiscount,
      reason: trimmedReason,
    }).then((result) => {
      if (!result.ok && !result.rpcUnavailable) {
        updateOperations((operations) => ({
          ...operations,
          tickets: operations.tickets.map((item) => (item.id === ticketId ? previousTicket : item)),
          auditEntries: operations.auditEntries.filter((audit) => audit.id !== entry.id),
        }));
        fireToast('Remise refusée par le serveur', result.error ?? 'Vérifiez vos droits et le montant.', 'warning', 'cash');
      }
    });
    fireToast('Remise appliquée', `${ticket.ticketNumber} · ${amountValidation.data.toLocaleString('fr-FR')} FCFA`, 'info', 'cash');
  };

  const handleStartScannedTicket = (ticket: WashTicket) => {
    const bay = db.bays.find((item) => item.stationId === ticket.stationId && item.status === 'available');
    if (!bay) {
      fireToast('Aucune baie disponible', 'Libérez une baie avant d’ouvrir ce lavage.', 'warning', 'wash');
      return;
    }
    handleAssignTicketToBay(bay.id, ticket.id, ticket.washerIds);
    setScannerOpen(false);
  };

  const handleCompleteScannedTicket = (ticket: WashTicket) => {
    if (ticket.status === 'cancelled' || ticket.status === 'completed') {
      fireToast('Ticket déjà clôturé', 'Ce ticket est déjà terminé ou annulé.', 'info', 'wash');
      setScannerOpen(false);
      return;
    }
    const bay = db.bays.find((item) => item.currentTicketId === ticket.id);
    if (bay) {
      handleAdvanceBayStatus(bay.id, 'complete');
    } else if (currentUser && activeStation) {
      const previousTicket = { ...ticket };
      const now = new Date().toISOString();
      const entry = createAuditEntry({
        stationId: activeStation.id,
        ticketId: ticket.id,
        actorId: currentUser.id,
        actorName: currentUser.fullName,
        action: 'ticket_status_changed',
        label: `Clôture ${ticket.ticketNumber}`,
        oldValue: ticket.status,
        newValue: 'completed',
      });
      updateOperations((operations) => ({
        ...operations,
        tickets: operations.tickets.map((item) => item.id === ticket.id ? { ...item, status: 'completed', paid: item.paid || canCollectPayment, paymentMethod: canCollectPayment && !item.paid ? 'cash' : item.paymentMethod, completedAt: now, updatedAt: now } : item),
        auditEntries: [entry, ...operations.auditEntries],
      }));
      void completeWashTicketRpc({ ticketId: ticket.id }).then((result) => {
        if (!result.ok && !result.rpcUnavailable) {
          updateOperations((operations) => ({
            ...operations,
            tickets: operations.tickets.map((item) => (item.id === ticket.id ? previousTicket : item)),
            auditEntries: operations.auditEntries.filter((audit) => audit.id !== entry.id),
          }));
          fireToast('Clôture refusée par le serveur', result.error ?? 'Le ticket reste actif.', 'warning', 'wash');
        }
      });
      fireToast('Lavage clôturé', ticket.ticketNumber, 'success', 'wash');
    }
    setScannerOpen(false);
  };

  const handleSaveFleetAccount = (input: FleetAccountForm) => {
    if (!activeStation || !currentUser || !permissions.canManageFleet) return;
    const validation = fleetAccountSchema.safeParse(input);
    if (!validation.success) {
      fireToast('Compte flotte invalide', validation.error.issues[0]?.message ?? 'Vérifiez les informations saisies.', 'warning');
      return;
    }
    const values = validation.data;
    const plates = [...new Set(values.plates.split(',').map((plate) => plate.trim().toUpperCase()).filter(Boolean))];
    if (values.id) {
      updateLoyalty((loyalty) => ({
        ...loyalty,
        fleetAccounts: loyalty.fleetAccounts.map((account) =>
          account.id === values.id && account.stationId === activeStation.id
            ? {
                ...account,
                name: sanitizeText(values.name, 120),
                contactName: sanitizeText(values.contactName, 100),
                phone: sanitizeText(values.phone, 30),
                email: values.email?.trim(),
                plateNumbers: plates,
                monthlyAmount: values.monthlyAmount,
                billingDay: values.billingDay,
                updatedAt: new Date().toISOString(),
              }
            : account
        ),
      }));
    } else {
      const account: FleetAccount = {
        id: generateId('fleet'),
        stationId: activeStation.id,
        ownerId: activeStation.ownerId,
        name: sanitizeText(values.name, 120),
        contactName: sanitizeText(values.contactName, 100),
        phone: sanitizeText(values.phone, 30),
        email: values.email?.trim(),
        plateNumbers: plates,
        monthlyAmount: values.monthlyAmount,
        billingDay: values.billingDay,
        status: 'active',
        createdAt: new Date().toISOString(),
      };
      updateLoyalty((loyalty) => ({ ...loyalty, fleetAccounts: [account, ...loyalty.fleetAccounts] }));
    }
  };

  const handleIssueFleetInvoice = (accountId: string, period: string) => {
    if (!permissions.canManageFleet) return;
    if (!activeStation || !currentUser) return;
    const account = db.fleetAccounts.find((item) => item.id === accountId && item.stationId === activeStation.id);
    if (!account) return;
    const boundsPeriod = `${period.slice(0, 7)}-01`;
    if (db.fleetInvoices.some((invoice) => invoice.fleetAccountId === accountId && invoice.periodStart === boundsPeriod && invoice.status !== 'draft')) {
      fireToast('Relevé déjà émis', 'Choisissez une autre période.', 'warning', 'cash');
      return;
    }
    const invoice: FleetInvoice = createFleetInvoice(account, db.tickets, db.fleetInvoices, boundsPeriod);
    const entry = createAuditEntry({
      stationId: activeStation.id,
      actorId: currentUser.id,
      actorName: currentUser.fullName,
      action: 'fleet_invoice_issued',
      label: `Relevé ${invoice.invoiceNumber}`,
      newValue: invoice.invoiceNumber,
      amount: invoice.amount,
    });
    setDb((previous) => ({ ...previous, fleetInvoices: [invoice, ...previous.fleetInvoices], auditEntries: [entry, ...previous.auditEntries] }));
    fireToast('Relevé mensuel émis', `${invoice.invoiceNumber} · ${invoice.amount.toLocaleString('fr-FR')} FCFA`, 'success', 'cash');
  };

  const handlePayFleetInvoice = (invoiceId: string) => {
    const invoice = db.fleetInvoices.find((item) => item.id === invoiceId);
    if (!invoice || !currentUser || !activeStation || invoice.stationId !== activeStation.id || invoice.status === 'paid' || !permissions.canManageFleet) return;
    const now = new Date().toISOString();
    const paid: FleetInvoice = { ...invoice, status: 'paid', paidAt: now, paymentMethod: 'cash', receiptNumber: `ESP-${Date.now()}`, updatedAt: now };
    const entry = createAuditEntry({
      stationId: activeStation.id,
      actorId: currentUser.id,
      actorName: currentUser.fullName,
      action: 'fleet_invoice_paid',
      label: `Paiement ${invoice.invoiceNumber}`,
      oldValue: invoice.status,
      newValue: 'paid',
      amount: invoice.amount,
      reason: 'Encaissement manuel en espèces',
    });
    setDb((previous) => ({
      ...previous,
      fleetInvoices: previous.fleetInvoices.map((item) => item.id === invoiceId ? paid : item),
      auditEntries: [entry, ...previous.auditEntries],
    }));
    fireToast('Facture flotte encaissée', `${invoice.invoiceNumber} · espèces`, 'success', 'cash');
  };

  const navItems: { id: OwnerTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
    { id: 'bays', label: 'Baies', icon: CarFront },
    { id: 'tickets', label: 'Tickets', icon: ReceiptText },
    { id: 'fleets', label: 'Flottes', icon: Building2 },
    { id: 'loyalty', label: 'Fidélité', icon: Award },
    { id: 'team', label: 'Équipe & Gérant', icon: Users },
    { id: 'payroll', label: 'Commissions & Paie', icon: Wallet },
    { id: 'pricing', label: 'Formules & Tarifs', icon: ReceiptText },
    { id: 'finance', label: 'Caisse & Stocks', icon: Wallet },
    { id: 'cash', label: 'Caisse journalière', icon: WalletCards },
    { id: 'reports', label: 'Rapports', icon: FileBarChart },
    { id: 'subscription', label: 'Abonnement', icon: CreditCard },
    { id: 'support', label: 'Support', icon: LifeBuoy },
    { id: 'audit', label: 'Journal d’audit', icon: ShieldCheck },
    { id: 'settings', label: 'Paramètres', icon: Settings2 },
  ];

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen canvas-futuristic flex text-slate-900" data-theme={theme}>
        {/* Desktop Obsidian Sidebar */}
        <aside className="hidden lg:flex w-64 flex-col sidebar-obsidian text-white shrink-0 no-print">
          <div className="px-6 py-5 border-b border-white/10">
            <span className="font-display text-lg font-extrabold tracking-tight">LavePro CI</span>
            <p className="text-xs text-sky-300 mt-0.5">Plan {plan.name}</p>
          </div>

          {/* Station switcher (multi-station Pro) */}
          {userStations.length > 0 && (
            <div className="px-4 pt-4">
              <label className="block text-[11px] font-medium text-slate-400 mb-1 px-1">
                Station active
              </label>
              <select
                value={stationId}
                onChange={(e) => setSelectedStationId(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-white/8 px-3 py-2 text-xs font-semibold text-white outline-none focus:border-sky-400"
              >
                {userStations.map((st) => (
                  <option key={st.id} value={st.id} className="text-slate-900">
                    {st.name} · {st.commune}
                  </option>
                ))}
              </select>
            </div>
          )}

          <nav className="flex-1 overflow-y-auto p-4 space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <motion.button
                  key={item.id}
                  type="button"
                  whileHover={{ x: 3 }}
                  whileTap={{ scale: 0.97 }}
                  transition={MOTION_SPRING}
                  onClick={() => setActiveTab(item.id)}
                  className={`relative w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    active ? 'text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="owner-active-nav"
                      transition={MOTION_SPRING}
                      className="absolute inset-0 rounded-xl bg-gradient-to-r from-sky-600 to-sky-500 shadow-lg shadow-sky-600/35 border border-sky-400/40"
                    />
                  )}
                  <Icon className="relative z-10 h-4 w-4 shrink-0" />
                  <span className="relative z-10 truncate">{item.label}</span>
                </motion.button>
              );
            })}
          </nav>

        <div className="p-4 border-t border-white/10 space-y-2.5">
          <div className="flex items-center gap-3 pb-1">
            <EmailAvatar
              email={currentUser.email}
              name={currentUser.fullName}
              size={96}
              className="h-9 w-9 rounded-full object-cover border border-white/20"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold truncate">{currentUser.fullName}</p>
              <p className="text-[11px] text-slate-400 truncate">{currentUser.city}</p>
            </div>
          </div>
          <PWAInstallButton variant="sidebar" />
          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
          >
            <LogOut className="h-3.5 w-3.5" />
            Déconnexion
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 lg:hidden flex"
          >
            <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs" onClick={() => setMobileMenuOpen(false)} />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={MOTION_SPRING}
              className="relative z-10 w-72 max-w-[82vw] sidebar-obsidian text-white flex flex-col pt-safe pb-safe"
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
                <div>
                  <span className="font-display text-lg font-extrabold">LavePro CI</span>
                  <p className="text-[11px] text-sky-300">Plan {plan.name}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Fermer le menu"
                  className="rounded-xl p-2 text-slate-300 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              {userStations.length > 0 && (
                <div className="px-4 pt-3">
                  <label className="block text-[11px] font-medium text-slate-400 mb-1 px-1">
                    Station active
                  </label>
                  <select
                    value={stationId}
                    onChange={(e) => setSelectedStationId(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2.5 text-xs font-semibold text-white outline-none focus:border-sky-400"
                  >
                    {userStations.map((st) => (
                      <option key={st.id} value={st.id} className="text-slate-900">
                        {st.name} · {st.commune}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <nav className="flex-1 overflow-y-auto p-4 space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-medium min-h-[46px] ${
                        active ? 'bg-sky-600 text-white shadow-md' : 'text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {item.label}
                    </button>
                  );
                })}
              </nav>
              <div className="p-4 border-t border-white/10 space-y-2.5">
                <div className="flex items-center gap-3 pb-1">
                  <EmailAvatar
                    email={currentUser.email}
                    name={currentUser.fullName}
                    size={96}
                    className="h-9 w-9 rounded-full object-cover border border-white/20"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">{currentUser.fullName}</p>
                    <p className="text-[11px] text-slate-400 truncate">{currentUser.city}</p>
                  </div>
                </div>
                <PWAInstallButton variant="sidebar" />
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Déconnexion
                </button>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Glass Top Bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6 py-2.5 sm:py-3.5 pt-safe surface-glass no-print">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-xl p-2 text-slate-600 hover:bg-slate-100 min-h-[40px] min-w-[40px] inline-flex items-center justify-center"
              aria-label="Menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="hidden sm:block text-[11px] font-medium text-slate-500 truncate leading-none">
                {activeStation?.name ?? 'LavePro CI'}
              </p>
              <p className="text-sm font-extrabold text-slate-900 truncate leading-tight">
                {navItems.find((n) => n.id === activeTab)?.label}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              aria-label="Scanner une plaque ou un QR ticket"
              title="Scanner plaque / QR"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white/80 text-slate-600 hover:bg-slate-50"
            >
              <ScanLine className="h-5 w-5" />
            </button>
            <NotificationsDrawer
              notifications={notifications}
              onOpenTab={(tab) => setActiveTab(tab as OwnerTab)}
              open={notificationsOpen}
              onOpenChange={setNotificationsOpen}
              userId={currentUser?.id}
              stationId={activeStation?.id}
            />
            <PWAInstallButton variant="header" compact />
            <OfflineSyncPanel
              isOnline={offlineSync.isOnline}
              pendingCount={offlineSync.pendingCount}
              recentItems={offlineSync.recentItems}
              syncing={offlineSync.syncing}
              lastSyncedAt={offlineSync.lastSyncedAt}
              lastSavedAt={offlineSync.lastSavedAt}
              storageEngine={offlineSync.storageEngine}
              isPersistent={offlineSync.isPersistent}
              onSyncNow={() => void offlineSync.syncNow(false)}
              onRetryItem={(id) => void offlineSync.retryItem(id)}
              onRetryAllFailed={() => void offlineSync.retryAllFailed()}
              onDiscardItem={(id) => void offlineSync.discardItem(id)}
            />
            <motion.button
              type="button"
              whileHover={{ scale: 1.03, y: -1 }}
              whileTap={{ scale: 0.96 }}
              transition={MOTION_SPRING}
              onClick={() => setNewTicketOpen(true)}
              className="btn-primary-elevated inline-flex items-center gap-1.5 rounded-xl px-3 sm:px-4 py-2 min-h-[38px] text-xs font-bold text-white whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Ticket rapide</span>
              <span className="sm:hidden">Ticket</span>
            </motion.button>
          </div>
        </header>

        {/* Compact offline station warning bar */}
        {!offlineSync.isOnline && (
          <div className="flex items-center justify-center gap-2 bg-amber-500 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm no-print">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span>Hors ligne — vos données sont enregistrées localement dans IndexedDB.</span>
          </div>
        )}

        {/* Live 5-day trial countdown bar */}
        {currentUser.plan === 'free_trial' && (
          <TrialCountdownBar
            trialEndsAt={currentUser.trialEndsAt}
            nowMs={nowMs}
            onUpgrade={() => setActiveTab('subscription')}
          />
        )}

        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 pb-28 lg:pb-8 max-w-7xl w-full mx-auto">
          <AnimatePresence mode="wait">
            <QueryBoundary
            data={db}
            isLoading={screenLoading}
            error={screenError}
            isEmpty={screenEmpty}
            onRetry={retryScreen}
            loadingLabel="Chargement des données de la station…"
            emptyTitle={activeTab === 'audit' ? 'Aucun événement d’audit' : 'Aucun rapport disponible'}
            emptyMessage={activeTab === 'audit' ? 'Les actions des tickets et de la station apparaîtront ici.' : 'Les données apparaîtront après vos premières opérations.'}
          >
            {() => (
            <Suspense fallback={<AppChunkFallback />}>
          <PageStage stageKey={`${activeTab}-${stationId}`}>
          {activeTab === 'dashboard' && activeStation && (
            <DashboardView
              station={activeStation}
              bays={stationBays}
              tickets={stationTickets}
              washers={stationWashers}
              tasks={stationTasks}
              nowMs={nowMs}
              onToggleTask={(taskId) => {
                const task = db.tasks.find((t) => t.id === taskId);
                updateOperations((operations) => ({
                  ...operations,
                  tasks: operations.tasks.map((t) =>
                    t.id === taskId
                      ? {
                          ...t,
                          completed: !t.completed,
                          completedAt: !t.completed ? new Date().toISOString() : undefined,
                        }
                      : t
                  ),
                }));
                if (task && !task.completed) {
                  fireToast('Tâche accomplie !', task.title, 'success');
                }
              }}
              onDeleteTask={handleDeleteTask}
              onAddTask={(title, kind) => {
                if (!activeStation) return;
                updateOperations((operations) => ({
                  ...operations,
                  tasks: [
                    {
                      id: generateId('tsk'),
                      stationId: activeStation.id,
                      title: sanitizeText(title, 120),
                      description:
                        kind === 'urgent'
                          ? 'Tâche prioritaire ajoutée pour suivi immédiat.'
                          : 'Routine quotidienne ajoutée par la direction.',
                      kind,
                      completed: false,
                      icon: kind === 'urgent' ? 'clock' : 'sparkles',
                    },
                    ...operations.tasks,
                  ],
                }));
                fireToast('Nouvelle tâche ajoutée', kind === 'urgent' ? 'Classée en urgente.' : 'Classée en habituelle.', 'info');
              }}
              onOpenNewTicket={() => setNewTicketOpen(true)}
              onGoToBays={() => setActiveTab('bays')}
              onGoToTickets={() => setActiveTab('tickets')}
            />
          )}

          {activeTab === 'bays' && activeStation && (
            <BaysView
              bays={stationBays}
              tickets={stationTickets}
              washers={stationWashers}
              plan={plan}
              nowMs={nowMs}
              onAddBay={(name, type) => {
                updateStation((station) => ({
                  ...station,
                  bays: [
                    ...station.bays,
                    {
                      id: generateId('bay'),
                      stationId: activeStation.id,
                      number: stationBays.length + 1,
                      name: sanitizeText(name, 80),
                      type,
                      status: 'available',
                      assignedWasherIds: [],
                      estimatedMinutes: 30,
                    },
                  ],
                }));
                fireToast('Nouvelle baie ajoutée', `${name} est prête à recevoir des véhicules.`, 'success', 'wash');
              }}
              onAssignTicketToBay={handleAssignTicketToBay}
              onAdvanceBayStatus={handleAdvanceBayStatus}
              onToggleMaintenance={(bayId) => {
                updateStation((station) => ({
                  ...station,
                  bays: station.bays.map((b) =>
                    b.id === bayId
                      ? { ...b, status: b.status === 'maintenance' ? 'available' : 'maintenance' }
                      : b
                  ),
                }));
                fireToast('État baie mis à jour', 'Modification enregistrée.', 'info', 'wash');
              }}
              onDeleteBay={handleDeleteBay}
              onOpenNewTicket={() => setNewTicketOpen(true)}
            />
          )}

          {activeTab === 'tickets' && activeStation && (
            <TicketsView
              station={activeStation}
              tickets={stationTickets}
              server={
                serverTicketsMode
                  ? {
                      tickets: ticketPage?.tickets ?? stationTickets,
                      total: ticketPage?.total ?? stationTickets.length,
                      page: ticketPage?.page ?? ticketQuery.page ?? 1,
                      pageSize: ticketPage?.pageSize ?? ticketQuery.pageSize ?? 50,
                      hasMore: ticketPage?.hasMore ?? false,
                      loading: ticketLoading,
                      error: ticketError,
                      onRetry: () => setTicketRefreshKey((key) => key + 1),
                      onQueryChange: (patch) =>
                        setTicketQuery((previous) => ({
                          ...previous,
                          ...patch,
                          page: patch.page ?? 1,
                        })),
                      onPageChange: (page) =>
                        setTicketQuery((previous) => ({ ...previous, page })),
                    }
                  : undefined
              }
              bays={stationBays}
              washers={stationWashers}
              onOpenNewTicket={() => setNewTicketOpen(true)}
              onMarkPaid={handleMarkTicketPaid}
              onAuditTicket={permissions.canDeleteTickets || permissions.canManagePricing || permissions.canViewProfit ? (ticketId) => setAuditTicketId(ticketId) : undefined}
              onUpdateStatus={(ticketId, status: TicketStatus) => {
                const nowIso = new Date().toISOString();
                const existing = db.tickets.find((t) => t.id === ticketId);
                if (!existing) return;
                if (existing.status === 'cancelled' || (existing.status === 'completed' && status !== 'completed')) {
                  fireToast('Transition bloquée', 'Impossible de rouvrir un ticket déjà clôturé ou annulé.', 'warning', 'wash');
                  return;
                }
                const isNewlyCompleted = existing.status !== 'completed' && status === 'completed';
                const netAmount = ticketNetAmount(existing);
                const willBePaid = existing.paid || canCollectPayment;
                const previousTicket = { ...existing };
                const statusAudit = currentUser && activeStation && existing.status !== status
                  ? createAuditEntry({
                      stationId: activeStation.id,
                      ticketId: existing.id,
                      actorId: currentUser.id,
                      actorName: currentUser.fullName,
                      action: 'ticket_status_changed',
                      label: `Statut ${existing.ticketNumber}`,
                      oldValue: existing.status,
                      newValue: status,
                    })
                  : null;
                const matchedClient =
                  isNewlyCompleted && willBePaid
                    ? db.clients.find(
                        (c) =>
                          c.stationId === existing.stationId &&
                          normalizePlateKey(c.plateNumber) === normalizePlateKey(existing.plateNumber)
                      )
                    : undefined;
                const previousClient = matchedClient ? { ...matchedClient } : null;

                setDb((prev) => ({
                  ...prev,
                  ...(statusAudit ? { auditEntries: [statusAudit, ...prev.auditEntries] } : {}),
                  tickets: prev.tickets.map((t) =>
                    t.id === ticketId
                      ? {
                          ...t,
                          status,
                          paid: status === 'completed' ? t.paid || canCollectPayment : t.paid,
                          paymentMethod: status === 'completed' && canCollectPayment && !t.paid ? 'cash' : t.paymentMethod,
                          completedAt: status === 'completed' ? nowIso : t.completedAt,
                          readyAt: status === 'ready' ? nowIso : t.readyAt,
                          updatedAt: nowIso,
                        }
                      : t
                  ),
                  clients:
                    matchedClient
                      ? prev.clients.map((c) =>
                          c.id === matchedClient.id
                            ? {
                                ...c,
                                washesCount: c.washesCount + 1,
                                totalSpent: c.totalSpent + netAmount,
                                lastVisit: nowIso,
                              }
                            : c
                        )
                      : prev.clients,
                }));

                if (isNewlyCompleted) {
                  void completeWashTicketRpc({ ticketId }).then((result) => {
                    if (!result.ok && !result.rpcUnavailable) {
                      setDb((prev) => ({
                        ...prev,
                        tickets: prev.tickets.map((t) => (t.id === ticketId ? previousTicket : t)),
                        clients: previousClient
                          ? prev.clients.map((c) => (c.id === previousClient.id ? previousClient : c))
                          : prev.clients,
                        auditEntries: statusAudit
                          ? prev.auditEntries.filter((audit) => audit.id !== statusAudit.id)
                          : prev.auditEntries,
                      }));
                      fireToast('Clôture refusée par le serveur', result.error ?? 'Le ticket reste actif.', 'warning', 'wash');
                    }
                  });
                }

                if (matchedClient && matchedClient.washesCount + 1 >= matchedClient.freeWashThreshold) {
                  fireToast(
                    'Lavage gratuit débloqué !',
                    `${matchedClient.plateNumber} a atteint ${matchedClient.washesCount + 1} visites.`,
                    'upgrade', 'wash'
                  );
                } else {
                  fireToast(
                    'Ticket livré',
                    matchedClient
                      ? `${matchedClient.plateNumber} · +1 lavage ajouté à la carte fidélité.`
                      : 'Le véhicule a été remis au client.',
                    'success', 'wash'
                  );
                }
              }}
              onDeleteTicket={handleDeleteTicket}
              canDeleteTickets={permissions.canDeleteTickets}
              filters={ticketQuery}
              onFiltersChange={(patch) => setTicketQuery((previous) => ({
                ...previous,
                ...patch,
                page: patch.page ?? 1,
              }))}
              receiptTicket={receiptTicket}
              onReceiptTicketChange={(ticket) => {
                if (ticket) appActions.setModal('receipt', ticket.id);
                else appActions.setModal(null);
              }}
            />
          )}

          {activeTab === 'loyalty' && activeStation && (
            <LoyaltyView
              clients={stationClients}
              station={activeStation}
              tickets={stationTickets}
              bays={stationBays}
              washers={stationWashers}
              onAddClient={(data) => {
                const cleanPlate = formatCleanPlate(data.plateNumber);
                const plateKey = normalizePlateKey(cleanPlate);
                if (!plateKey) {
                  return { ok: false, error: 'Veuillez saisir une plaque d’immatriculation valide.' };
                }
                const duplicate = db.clients.some(
                  (c) => c.stationId === activeStation.id && normalizePlateKey(c.plateNumber) === plateKey
                );
                if (duplicate) {
                  return { ok: false, error: 'Cette plaque est déjà enregistrée sur cette station.' };
                }
                const nowIso = new Date().toISOString();
                updateLoyalty((loyalty) => ({
                  ...loyalty,
                  clients: [
                    {
                      id: generateId('cli'),
                      stationId: activeStation.id,
                      plateNumber: cleanPlate,
                      name: sanitizeText(data.name, 80),
                      phone: sanitizeText(data.phone, 30),
                      company: data.company ? sanitizeText(data.company, 80) : undefined,
                      washesCount: Math.max(0, Math.min(20, data.initialWashes)),
                      freeWashThreshold: 10,
                      freeWashesRedeemed: 0,
                      totalSpent: 0,
                      lastVisit: nowIso,
                    },
                    ...loyalty.clients,
                  ],
                }));
                fireToast('Plaque enregistrée !', `${cleanPlate} ajoutée à l’espace fidélité.`, 'success');
                return { ok: true };
              }}
              onRecordWash={(clientId) => {
                const target = db.clients.find((c) => c.id === clientId);
                if (!target) return;
                const nextCount = target.washesCount + 1;
                const nowIso = new Date().toISOString();
                updateLoyalty((loyalty) => ({
                  ...loyalty,
                  clients: loyalty.clients.map((c) =>
                    c.id === clientId
                      ? { ...c, washesCount: nextCount, lastVisit: nowIso }
                      : c
                  ),
                }));
                if (nextCount >= target.freeWashThreshold) {
                  fireToast(
                    '10e lavage atteint !',
                    `${target.plateNumber} peut bénéficier d’un lavage gratuit.`,
                    'upgrade', 'wash'
                  );
                } else {
                  fireToast(
                    `+1 lavage · ${target.plateNumber}`,
                    `Progression : ${nextCount}/${target.freeWashThreshold} visites.`,
                    'success', 'wash'
                  );
                }
              }}
              onRedeemFreeWash={(clientId) => {
                const target = db.clients.find((c) => c.id === clientId);
                if (!target || target.washesCount < target.freeWashThreshold) return;
                const nowIso = new Date().toISOString();
                const nextCount = Math.max(0, target.washesCount - target.freeWashThreshold);
                const nextRedeemed = (target.freeWashesRedeemed ?? 0) + 1;
                updateLoyalty((loyalty) => ({
                  ...loyalty,
                  clients: loyalty.clients.map((c) =>
                    c.id === clientId
                      ? {
                          ...c,
                          washesCount: nextCount,
                          freeWashesRedeemed: nextRedeemed,
                          lastVisit: nowIso,
                        }
                      : c
                  ),
                }));
                fireToast(
                  'Lavage gratuit offert !',
                  `Carte de ${target.plateNumber} remise à zéro pour un nouveau cycle.`,
                  'upgrade', 'wash'
                );
              }}
              onRemoveClient={(clientId) => {
                const target = db.clients.find((c) => c.id === clientId);
                updateLoyalty((loyalty) => ({
                  ...loyalty,
                  clients: loyalty.clients.filter((c) => c.id !== clientId),
                }));
                fireToast('Plaque retirée', target ? `${target.plateNumber} supprimée.` : 'Fiche supprimée.', 'info');
              }}
            />
          )}

          {activeTab === 'payroll' && activeStation && (
            <PayrollView
              station={activeStation}
              washers={stationWashers}
              tickets={stationTickets}
              expenses={stationExpenses}
              payrollEntries={stationPayroll}
              invites={stationInvites}
              permissions={permissions}
              onCreatePayroll={handleCreatePayroll}
              onMarkPayrollPaid={handleMarkPayrollPaid}
              onInvite={handleInvite}
              onRevokeInvite={handleRevokeInvite}
            />
          )}

          {activeTab === 'pricing' && activeStation && (
            <PricingCatalogView
              station={activeStation}
              permissions={permissions}
              onUpdatePricing={handleUpdatePricing}
            />
          )}

          {activeTab === 'team' && activeStation && (
            <TeamView
              station={activeStation}
              washers={stationWashers}
              plan={plan}
              onAddWasher={(data) => {
                if (!permissions.canManageTeam) return;
                updateStation((station) => ({
                  ...station,
                  washers: [
                    ...station.washers,
                    {
                      id: generateId('wsh'),
                      stationId: activeStation.id,
                      fullName: sanitizeText(data.fullName, 100),
                      phone: sanitizeText(data.phone, 30),
                      specialty: data.specialty,
                      status: 'disponible',
                      commissionPercent: data.commissionPercent,
                      washesToday: 0,
                      earnedToday: 0,
                      hiredAt: new Date().toISOString(),
                    },
                  ],
                }));
                fireToast('Laveur ajouté', `${data.fullName} est prêt à être assigné aux baies.`, 'success');
              }}
              onRemoveWasher={(washerId) => {
                if (!permissions.canManageTeam) return;
                updateStation((station) => ({
                  ...station,
                  washers: station.washers.filter((w) => w.id !== washerId),
                }));
                fireToast('Laveur retiré', 'Votre équipe a été mise à jour.', 'info');
              }}
              onToggleWasherStatus={(washerId) => {
                if (!permissions.canManageTeam) return;
                updateStation((station) => ({
                  ...station,
                  washers: station.washers.map((w) =>
                    w.id === washerId
                      ? {
                          ...w,
                          status:
                            w.status === 'disponible'
                              ? 'repos'
                              : w.status === 'repos'
                                ? 'disponible'
                                : 'disponible',
                        }
                      : w
                  ),
                }));
              }}
              onUpdateManager={(managerName, managerPhone) => {
                if (currentUser.role !== 'owner' && currentUser.role !== 'super_admin') return;
                updateStation((station) => ({
                  ...station,
                  stations: station.stations.map((s) =>
                    s.id === activeStation.id
                      ? {
                          ...s,
                          managerName: sanitizeText(managerName, 100),
                          managerPhone: sanitizeText(managerPhone, 30),
                        }
                      : s
                  ),
                }));
                fireToast('Gérant mis à jour', managerName, 'success', 'settings');
              }}
              onUpgradeClick={() => setActiveTab('subscription')}
            />
          )}

          {activeTab === 'settings' && (
            <AccountSettingsView
              user={currentUser}
              stations={userStations}
              plan={plan}
              canManageStations={permissions.canManageStations}
              onUpdateProfile={handleUpdateProfileSettings}
              onUpdatePassword={handleUpdatePasswordSettings}
              onUpdateStation={handleUpdateStationSettings}
              onCreateStation={handleCreateStation}
              onDeleteStation={handleDeleteStation}
              onSelectStation={setSelectedStationId}
              onUpgrade={() => setActiveTab('subscription')}
            />
          )}

          {activeTab === 'cash' && activeStation && (
            <CashRegisterView
              station={activeStation}
              stations={userStations}
              onSelectStation={setSelectedStationId}
              cashSessions={db.cashSessions}
              tickets={db.tickets}
              expenses={db.expenses}
              payrollEntries={db.payrollEntries}
              washers={db.washers}
              permissions={permissions}
              cashOnly={CASH_ONLY_PAYMENTS}
              onOpen={(id, input) => handleOpenCash(input.openingFloat, id, input.notes)}
              onClose={(id, sessionId, actual, notes) => handleCloseCash(sessionId, actual, notes, id)}
              onAddExpense={(id, input) => handleAddExpense(input, id)}
              onBack={() => setActiveTab('tickets')}
            />
          )}

          {activeTab === 'finance' && activeStation && (
            <FinanceP1View
              station={activeStation}
              tickets={stationTickets}
              expenses={stationExpenses}
              cashSessions={stationCashSessions}
              payrollEntries={stationPayroll}
              washers={stationWashers}
              permissions={permissions}
              onOpenCash={handleOpenCash}
              onCloseCash={handleCloseCash}
              onAddExpense={handleAddExpense}
              onDeleteExpense={handleDeleteExpense}
              onUpdatePricing={handleUpdatePricing}
            />
          )}

          {activeTab === 'finance' && activeStation && (
            <FinanceStockView
              station={activeStation}
              tickets={stationTickets}
              inventory={stationInventory}
              clients={stationClients}
              plan={plan}
              canViewFinancials={permissions.canViewProfit || permissions.canCloseCash}
              onUpdateStock={(itemId, delta) => {
                updateFinance((finance) => ({
                  ...finance,
                  inventory: finance.inventory.map((i) =>
                    i.id === itemId
                      ? { ...i, quantity: Math.max(0, i.quantity + delta), updatedAt: new Date().toISOString() }
                      : i
                  ),
                }));
              }}
              onAddStockItem={(name, category: InventoryItem['category'], qty, unit) => {
                updateFinance((finance) => ({
                  ...finance,
                  inventory: [
                    ...finance.inventory,
                    {
                      id: generateId('inv'),
                      stationId: activeStation.id,
                      name: sanitizeText(name, 100),
                      category,
                      quantity: qty,
                      unit,
                      minThreshold: 3,
                      unitCost: 0,
                      updatedAt: new Date().toISOString(),
                    },
                  ],
                }));
                fireToast('Produit ajouté au stock', name, 'success', 'cash');
              }}
              onRemoveStockItem={handleDeleteStockItem}
              onUpgradeClick={() => setActiveTab('subscription')}
            />
          )}

          {activeTab === 'fleets' && activeStation && (
            <FleetBillingView
              db={db}
              station={activeStation}
              plan={plan}
              canViewFinancials={permissions.canViewProfit || permissions.canCloseCash}
              onSaveAccount={handleSaveFleetAccount}
              onIssueInvoice={handleIssueFleetInvoice}
              onPayInvoice={handlePayFleetInvoice}
              onUpgrade={() => setActiveTab('subscription')}
              notify={(message) => fireToast('Flottes', message, 'info')}
            />
          )}

          {activeTab === 'reports' && activeStation && (
            <ReportsView
              db={db}
              station={activeStation}
              stations={userStations}
              plan={plan}
              canViewFinancials={permissions.canViewProfit || permissions.canCloseCash}
              onUpgrade={() => setActiveTab('subscription')}
              notify={(message) => fireToast('Rapports', message, 'info')}
            />
          )}

          {activeTab === 'audit' && currentUser.role === 'owner' && (
            <AuditLogView entries={db.auditEntries} stations={db.stations} currentUser={currentUser} />
          )}
          {activeTab === 'audit' && currentUser.role !== 'owner' && activeStation && (
            <AuditView db={db} station={activeStation} canViewAudit={permissions.canViewAudit} canViewFinancials={permissions.canViewProfit || permissions.canCloseCash} />
          )}

          {activeTab === 'subscription' && (
            <WavePaymentPanel
              user={currentUser}
              paymentIntents={userPaymentIntents}
              onCheckout={handleWaveCheckout}
              cashOnly={CASH_ONLY_PAYMENTS}
              selectedOffer={selectedOffer}
              onSelectOffer={setSelectedOffer}
              onRequestCash={openCashConfirmation}
            />
          )}

          {activeTab === 'subscription' && (
            <SubscriptionView
              user={currentUser}
              stations={userStations}
              requests={userRequests}
              nowMs={nowMs}
              cashOnly={CASH_ONLY_PAYMENTS}
              selectedOffer={selectedOffer}
              onSelectOffer={setSelectedOffer}
              onAddStation={(data) => {
                void handleCreateStation({
                  ...data,
                  openingHours: '07:00 - 20:00',
                  managerName: currentUser.fullName,
                  managerPhone: currentUser.phone,
                  commissionRate: 20,
                });
              }}
              onDeleteStation={handleDeleteStation}
              onDeleteRequest={handleDeleteSubscriptionRequest}
              onRequestCash={openCashConfirmation}
              onRedeemCashReference={handleRedeemCashReference}
              messages={subscriptionMessages}
            />
          )}

          {activeTab === 'support' && (
            <SupportView
              tickets={userSupport}
              onCreateTicket={(subject, priority: SupportPriority, body) => {
                if (containsCashReferenceCode(subject) || containsCashReferenceCode(body)) {
                  fireToast('Message refusé', 'Un code de validation ne peut pas être envoyé dans le chat.', 'warning');
                  return;
                }
                const nowIso = new Date().toISOString();
                const ticketId = generateId('sup');
                const messageId = generateId('msg');
                updateSaas((saas) => ({
                  ...saas,
                  supportTickets: [
                    {
                      id: ticketId,
                      localId: ticketId,
                      userId: currentUser.id,
                      ownerName: currentUser.fullName,
                      stationName: activeStation?.name ?? 'Station',
                      subject: sanitizeText(subject, 120),
                      priority,
                      status: 'open',
                      createdAt: nowIso,
                      updatedAt: nowIso,
                      messages: [
                        {
                          id: messageId,
                          localId: messageId,
                          ticketId,
                          senderId: currentUser.id,
                          senderRole: 'owner',
                          senderName: currentUser.fullName,
                          body: sanitizeText(body, 1000),
                          createdAt: nowIso,
                          updatedAt: nowIso,
                        },
                      ],
                    },
                    ...saas.supportTickets,
                  ],
                }));
                fireToast('Chat support ouvert', 'Votre message a été envoyé au super admin.', 'success');
              }}
              onReplyTicket={(ticketId, body) => {
                if (containsCashReferenceCode(body)) {
                  fireToast('Message refusé', 'Un code de validation ne peut pas être envoyé dans le chat.', 'warning');
                  return;
                }
                const nowIso = new Date().toISOString();
                const messageId = generateId('msg');
                updateSaas((saas) => ({
                  ...saas,
                  supportTickets: saas.supportTickets.map((t) =>
                    t.id === ticketId
                      ? {
                          ...t,
                          // The cash thread is append-only for its owner. Do
                          // not emit a forbidden ticket metadata update.
                          updatedAt: t.subscriptionRequestId ? t.updatedAt : nowIso,
                          messages: [
                            ...t.messages,
                            {
                              id: messageId,
                              localId: messageId,
                              ticketId,
                              senderId: currentUser.id,
                              senderRole: 'owner',
                              senderName: currentUser.fullName,
                              body: sanitizeText(body, 1000),
                              createdAt: nowIso,
                              updatedAt: nowIso,
                            },
                          ],
                        }
                      : t
                  ),
                }));
              }}
              onDeleteTicket={handleDeleteSupportTicket}
              onDeleteMessage={handleDeleteSupportMessage}
            />
          )}
            </PageStage>
              </Suspense>
            )}
          </QueryBoundary>
          </AnimatePresence>
        </main>
      </div>

      {activeStation && (
        <UrgentTasksStack
          tasks={stationTasks}
          bays={stationBays}
          tickets={stationTickets}
          nowMs={nowMs}
          onCompleteTask={(taskId) => {
            const task = db.tasks.find((t) => t.id === taskId);
            const nowIso = new Date().toISOString();
            updateOperations((operations) => ({
              ...operations,
              tasks: operations.tasks.map((t) =>
                t.id === taskId
                  ? { ...t, completed: true, completedAt: nowIso }
                  : t
              ),
            }));
            if (task) {
              fireToast('Tâche urgente validée !', task.title, 'success');
            }
          }}
          onGoToBays={() => setActiveTab('bays')}
        />
      )}

      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={(tab) => setActiveTab(tab)}
        onOpenMenu={() => setMobileMenuOpen(true)}
      />

      <Suspense fallback={null}>
      {cashPlan && (
        <CashSubscriptionModal
          plan={cashPlan}
          user={currentUser}
          onClose={() => setCashPlan(null)}
          onConfirm={handleConfirmCashSubscription}
        />
      )}
      {newTicketOpen && (
        <NewTicketModal
          open={newTicketOpen}
          bays={stationBays}
          washers={stationWashers}
          station={activeStation ?? undefined}
          initialPlateNumber={newTicketInitialPlate}
          onClose={() => { setNewTicketOpen(false); setNewTicketInitialPlate(''); }}
          onCreate={handleCreateTicket}
        />
      )}
      {scannerOpen && (
        <TicketScannerModal
        open={scannerOpen}
        tickets={stationTickets}
        stationId={stationId}
        onClose={() => setScannerOpen(false)}
        onStart={handleStartScannedTicket}
        onComplete={handleCompleteScannedTicket}
        onPay={(ticket) => { handleMarkTicketPaid(ticket.id); setScannerOpen(false); }}
        onNewTicket={(plate) => { setNewTicketInitialPlate(plate); setScannerOpen(false); setNewTicketOpen(true); }}
      />
      )}

      {auditTicket && (
        <TicketAuditModal
          ticket={auditTicket}
          onClose={() => setAuditTicketId(null)}
          onCancel={(reason) => handleCancelTicket(auditTicket.id, reason)}
          onPriceChange={(price) => handleUpdateTicketPrice(auditTicket.id, price)}
          onDiscount={(amount, reason) => handleDiscountTicket(auditTicket.id, amount, reason)}
        />
      )}
      </Suspense>

      <PowerUpToast event={toast} onDismiss={() => setToast(null)} />
    </div>
    </MotionConfig>
  );
  }

  const renderOnboardingFallback = () => {
    return (
      <MotionConfig reducedMotion="user">
        <Suspense fallback={<AppChunkFallback />}>
          <OnboardingWizard
            user={currentUser}
            onComplete={handleCompleteOnboarding}
            onLogout={handleLogout}
          />
        </Suspense>
        <PowerUpToast event={toast} onDismiss={() => setToast(null)} />
      </MotionConfig>
    );
  };

  if (location.route.name === 'webmaster') {
    return (
      <WebmasterGuard currentUser={currentUser} fallback={renderWebmasterFallback}>
        {renderWebmasterShell}
      </WebmasterGuard>
    );
  }

  if (currentUser?.role === 'super_admin') {
    return renderWebmasterShell();
  }

  if (location.route.name === 'app') {
    return (
      <AuthGuard currentUser={currentUser} fallback={renderAuthFallback}>
        {() => (
          <OnboardingGuard
            currentUser={currentUser}
            stationCount={userStations.length}
            fallback={renderOnboardingFallback}
          >
            {() => (
              <PlanGuard
                currentUser={currentUser}
                tab={activeTab}
                fallback={<Redirect to="/app/subscription" />}
              >
                {renderOwnerShell}
              </PlanGuard>
            )}
          </OnboardingGuard>
        )}
      </AuthGuard>
    );
  }

  return (
    <OnboardingGuard
      currentUser={currentUser}
      stationCount={userStations.length}
      fallback={renderOnboardingFallback}
    >
      {renderOwnerShell}
    </OnboardingGuard>
  );
}
