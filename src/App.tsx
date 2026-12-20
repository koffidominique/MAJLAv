import { lazy, Suspense, useCallback, useEffect, useRef } from 'react';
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
  PowerUpEvent,
  CashSubscriptionReference,
  SubscriptionMessage,
} from './types';
import { CASH_ONLY_PAYMENTS, PLANS } from './constants';
import { loadSessionUserId, SESSION_KEY } from './store/erpStore';
import { saveSessionToIDB } from './store/offlineDb';
import { isUuid } from './store/entityMapper';
import { useDatabaseSyncBridge } from './hooks/useDatabaseSyncBridge';
import { useAuthActions } from './hooks/useAuthActions';
import { useOnboardingAction } from './hooks/useOnboardingAction';
import { useCashRegisterActions } from './hooks/useCashRegisterActions';
import { useStationSettingsActions } from './hooks/useStationSettingsActions';
import { useTeamActions } from './hooks/useTeamActions';
import { useManagerInviteActions } from './hooks/useManagerInviteActions';
import { useSubscriptionWorkflowActions } from './hooks/useSubscriptionWorkflowActions';
import { useTicketActions } from './hooks/useTicketActions';
import { useBayActions } from './hooks/useBayActions';
import { useLoyaltyActions } from './hooks/useLoyaltyActions';
import { useTaskActions } from './hooks/useTaskActions';
import { useInventoryActions } from './hooks/useInventoryActions';
import { useFleetActions } from './hooks/useFleetActions';
import { useSupportActions } from './hooks/useSupportActions';
import { useWebmasterAdminActions } from './hooks/useWebmasterAdminActions';
import { isSupabaseConfigured } from './lib/supabase';
import {
  fetchCashSubscriptionReferences,
  fetchSubscriptionMessages,
} from './store/cashSubscriptionRepository';
import { generateId } from './utils/format';
import { fetchSupabaseTicketPage, signOutFromSupabase } from './store/supabaseRepository';
import { usePermissions } from './hooks/usePermissions';
import { useServerQuery } from './hooks/useServerQuery';
import { erpQueryKeys } from './lib/queryKeys';
import { type SuperAdminTab } from './components/SuperAdminWorkspace';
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
import { buildNotifications } from './lib/p2';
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

  const {
    offlineSync,
    databaseQuery,
    replaceDatabaseWithoutQueue,
    mergeRemoteDatabase,
    refreshCashWorkflow,
  } = useDatabaseSyncBridge({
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
  });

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

  const {
    handleLogin,
    handleWebmasterLogin,
    handleQuickLogin,
    handleLogout,
    handleRegister,
    handleForgotPassword,
    handleResetPassword,
    handleResendVerification,
    handleEmailVerified,
    handleAuthBack,
  } = useAuthActions({
    db,
    offlineSync,
    mergeRemoteDatabase,
    replaceDatabaseWithoutQueue,
    setCurrentUserId,
    setSelectedStationId,
    setMobileMenuOpen,
    signOut,
    navigate,
    setActiveTab,
    isWebmasterRoute,
    fireToast,
  });

  const { handleCompleteOnboarding } = useOnboardingAction({
    currentUser,
    offlineSync,
    mergeRemoteDatabase,
    replaceDatabaseWithoutQueue,
    setDb,
    setSelectedStationId,
    setActiveTab,
    fireToast,
  });

  const {
    handleOpenCash,
    handleCloseCash,
    handleAddExpense,
    handleDeleteExpense,
  } = useCashRegisterActions({
    db,
    activeStation,
    currentUser,
    permissions,
    inFlightFinanceRef,
    updateFinance,
    fireToast,
  });

  const {
    handleUpdateProfileSettings,
    handleUpdatePasswordSettings,
    handleWebmasterPasswordChange,
    handleUpdateStationSettings,
    handleCreateStation,
    handleUpdatePricing,
    handleDeleteStation,
  } = useStationSettingsActions({
    db,
    currentUser,
    activeStation,
    permissions,
    userStations,
    selectedStationId,
    offlineSync,
    mergeRemoteDatabase,
    replaceDatabaseWithoutQueue,
    updateAuth,
    updateStation,
    setDb,
    setSelectedStationId,
    handleResetPassword,
    fireToast,
  });

  const {
    handleCreatePayroll,
    handleMarkPayrollPaid,
    handleAddWasher,
    handleRemoveWasher,
    handleToggleWasherStatus,
    handleUpdateManager,
  } = useTeamActions({
    db,
    currentUser: currentUser!,
    activeStation: activeStation!,
    permissions,
    updateFinance,
    updateStation,
    fireToast,
  });

  const {
    cashPlan,
    setCashPlan,
    openCashConfirmation,
    handleConfirmCashSubscription,
    handleRedeemCashReference,
    handleWaveCheckout,
    handleDeleteSubscriptionRequest,
    handleRejectSubscriptionRequest,
    handleIssueCashReference,
    handleTransmitCashReference,
    handleRevokeCashReference,
  } = useSubscriptionWorkflowActions({
    db,
    currentUser,
    selectedStationId,
    permissions,
    offlineSync,
    mergeRemoteDatabase,
    replaceDatabaseWithoutQueue,
    updateSaas,
    refreshCashWorkflow,
    fireToast,
  });

  const {
    handleCreateTicket,
    handleDeleteTicket,
    handleAssignTicketToBay,
    handleAdvanceBayStatus,
    handleMarkTicketPaid,
    handleCancelTicket,
    handleUpdateTicketPrice,
    handleDiscountTicket,
    handleStartScannedTicket,
    handleCompleteScannedTicket,
    handleUpdateTicketStatus,
  } = useTicketActions({
    db,
    activeStation,
    currentUser,
    permissions,
    canCollectPayment,
    ticketPage,
    offlineSync,
    inFlightFinanceRef,
    setDb,
    updateOperations,
    setTicketRefreshKey,
    setScannerOpen,
    fireToast,
  });

  const {
    handleAddBay,
    handleToggleMaintenance,
    handleDeleteBay,
  } = useBayActions({
    db,
    activeStation: activeStation!,
    permissions,
    stationBays,
    updateStation,
    setDb,
    fireToast,
  });

  const {
    handleAddClient,
    handleRecordWash,
    handleRedeemFreeWash,
    handleRemoveClient,
  } = useLoyaltyActions({
    db,
    activeStation: activeStation!,
    updateLoyalty,
    fireToast,
  });

  const {
    handleToggleTask,
    handleAddTask,
    handleDeleteTask,
    handleCompleteTask,
  } = useTaskActions({
    db,
    activeStation,
    permissions,
    updateOperations,
    fireToast,
  });

  const {
    handleUpdateStock,
    handleAddStockItem,
    handleDeleteStockItem,
  } = useInventoryActions({
    db,
    activeStation: activeStation!,
    permissions,
    updateFinance,
    fireToast,
  });

  const {
    handleSaveFleetAccount,
    handleIssueFleetInvoice,
    handlePayFleetInvoice,
  } = useFleetActions({
    db,
    activeStation,
    currentUser,
    permissions,
    updateLoyalty,
    setDb,
    fireToast,
  });

  const {
    handleDeleteSupportTicket,
    handleDeleteSupportMessage,
    handleCreateSupportTicket,
    handleReplySupportTicket,
    handleWebmasterReplySupport,
    handleWebmasterUpdateSupportStatus,
  } = useSupportActions({
    db,
    activeStation,
    currentUser: currentUser!,
    updateSaas,
    fireToast,
  });

  const {
    handleUpdateUserStatus,
    handleExtendTrial,
  } = useWebmasterAdminActions({
    updateAuth,
    fireToast,
  });

  const inviteToken = location.route.name === 'invite' ? location.route.token : null;

  const {
    handleInvite,
    handleRevokeInvite,
    handleRequestInviteMagicLink,
    handleAcceptRemoteInvite,
    handleAcceptLocalInvite,
  } = useManagerInviteActions({
    inviteToken,
    db,
    currentUser,
    activeStation,
    permissions,
    offlineSync,
    mergeRemoteDatabase,
    replaceDatabaseWithoutQueue,
    updateStation,
    setDb,
    setCurrentUserId,
    navigate,
    fireToast,
  });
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
                onUpdateUserStatus={handleUpdateUserStatus}
                onExtendTrial={handleExtendTrial}
                onReplySupport={handleWebmasterReplySupport}
                onUpdateSupportStatus={handleWebmasterUpdateSupportStatus}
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
              onToggleTask={handleToggleTask}
              onDeleteTask={handleDeleteTask}
              onAddTask={handleAddTask}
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
              onAddBay={handleAddBay}
              onAssignTicketToBay={handleAssignTicketToBay}
              onAdvanceBayStatus={handleAdvanceBayStatus}
              onToggleMaintenance={handleToggleMaintenance}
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
              onUpdateStatus={handleUpdateTicketStatus}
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
              onAddClient={handleAddClient}
              onRecordWash={handleRecordWash}
              onRedeemFreeWash={handleRedeemFreeWash}
              onRemoveClient={handleRemoveClient}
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
              onAddWasher={handleAddWasher}
              onRemoveWasher={handleRemoveWasher}
              onToggleWasherStatus={handleToggleWasherStatus}
              onUpdateManager={handleUpdateManager}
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
              onUpdateStock={handleUpdateStock}
              onAddStockItem={handleAddStockItem}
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
              onCreateTicket={handleCreateSupportTicket}
              onReplyTicket={handleReplySupportTicket}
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
          onCompleteTask={handleCompleteTask}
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
