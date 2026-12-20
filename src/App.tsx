import { lazy, Suspense, useCallback, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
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
import { PowerUpToast } from './components/PowerUpToast';
import { AppChunkFallback } from './components/AppChunkFallback';
import { OwnerLayout } from './components/OwnerLayout';
import { OwnerPageRenderer } from './components/OwnerPageRenderer';
import { WebmasterLayout } from './components/WebmasterLayout';
import { AppModals } from './components/AppModals';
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
const ManagerInviteView = lazy(() => import('./components/ManagerInviteView').then((module) => ({ default: module.ManagerInviteView })));
const SuperAdminWorkspace = lazy(() => import('./components/SuperAdminWorkspace').then((module) => ({ default: module.SuperAdminWorkspace })));
const LandingPage = lazy(() => import('./components/LandingPage').then((module) => ({ default: module.LandingPage })));
const LegalView = lazy(() => import('./components/LegalView').then((module) => ({ default: module.LegalView })));
const ResetPasswordView = lazy(() => import('./components/ResetPasswordView').then((module) => ({ default: module.ResetPasswordView })));
const EmailVerificationView = lazy(() => import('./components/EmailVerificationView').then((module) => ({ default: module.EmailVerificationView })));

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
      <WebmasterLayout
        theme={theme}
        currentUser={currentUser}
        handleLogout={handleLogout}
        toast={toast}
        setToast={setToast}
      >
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
      </WebmasterLayout>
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


  return (
    <OwnerLayout
      theme={theme}
      plan={plan}
      userStations={userStations}
      stationId={stationId}
      setSelectedStationId={setSelectedStationId}
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      currentUser={currentUser}
      handleLogout={handleLogout}
      mobileMenuOpen={mobileMenuOpen}
      setMobileMenuOpen={setMobileMenuOpen}
      activeStation={activeStation}
      setScannerOpen={setScannerOpen}
      notifications={notifications}
      notificationsOpen={notificationsOpen}
      setNotificationsOpen={setNotificationsOpen}
      offlineSync={offlineSync}
      setNewTicketOpen={setNewTicketOpen}
      nowMs={nowMs}
      stationTasks={stationTasks}
      stationBays={stationBays}
      stationTickets={stationTickets}
      handleCompleteTask={handleCompleteTask}
      overlays={
        <AppModals
          cashPlan={cashPlan}
          currentUser={currentUser}
          setCashPlan={setCashPlan}
          handleConfirmCashSubscription={handleConfirmCashSubscription}
          handleCreateTicket={handleCreateTicket}
          handleStartScannedTicket={handleStartScannedTicket}
          handleCompleteScannedTicket={handleCompleteScannedTicket}
          handleMarkTicketPaid={handleMarkTicketPaid}
          handleCancelTicket={handleCancelTicket}
          handleUpdateTicketPrice={handleUpdateTicketPrice}
          handleDiscountTicket={handleDiscountTicket}
          newTicketOpen={newTicketOpen}
          stationBays={stationBays}
          stationWashers={stationWashers}
          activeStation={activeStation}
          newTicketInitialPlate={newTicketInitialPlate}
          setNewTicketOpen={setNewTicketOpen}
          setNewTicketInitialPlate={setNewTicketInitialPlate}
          scannerOpen={scannerOpen}
          stationTickets={stationTickets}
          stationId={stationId}
          setScannerOpen={setScannerOpen}
          auditTicket={auditTicket}
          setAuditTicketId={setAuditTicketId}
          toast={toast}
          setToast={setToast}
        />
      }
    >
      <OwnerPageRenderer
        db={db}
        currentUser={currentUser}
        appActions={appActions}
        permissions={permissions}
        fireToast={fireToast}
        plan={plan}
        nowMs={nowMs}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        stationId={stationId}
        activeStation={activeStation}
        screenLoading={screenLoading}
        screenError={screenError}
        screenEmpty={screenEmpty}
        retryScreen={retryScreen}
        stationBays={stationBays}
        stationTickets={stationTickets}
        stationWashers={stationWashers}
        stationInventory={stationInventory}
        stationClients={stationClients}
        stationTasks={stationTasks}
        stationExpenses={stationExpenses}
        stationCashSessions={stationCashSessions}
        stationPayroll={stationPayroll}
        stationInvites={stationInvites}
        userStations={userStations}
        userRequests={userRequests}
        userSupport={userSupport}
        userPaymentIntents={userPaymentIntents}
        subscriptionMessages={subscriptionMessages}
        selectedOffer={selectedOffer}
        setSelectedOffer={setSelectedOffer}
        serverTicketsMode={serverTicketsMode}
        ticketPage={ticketPage}
        ticketQuery={ticketQuery}
        ticketLoading={ticketLoading}
        ticketError={ticketError}
        setTicketQuery={setTicketQuery}
        setTicketRefreshKey={setTicketRefreshKey}
        receiptTicket={receiptTicket}
        setNewTicketOpen={setNewTicketOpen}
        setAuditTicketId={setAuditTicketId}
        setSelectedStationId={setSelectedStationId}
        handleOpenCash={handleOpenCash}
        handleCloseCash={handleCloseCash}
        handleAddExpense={handleAddExpense}
        handleDeleteExpense={handleDeleteExpense}
        handleUpdateProfileSettings={handleUpdateProfileSettings}
        handleUpdatePasswordSettings={handleUpdatePasswordSettings}
        handleUpdateStationSettings={handleUpdateStationSettings}
        handleCreateStation={handleCreateStation}
        handleDeleteStation={handleDeleteStation}
        handleUpdatePricing={handleUpdatePricing}
        handleAddWasher={handleAddWasher}
        handleRemoveWasher={handleRemoveWasher}
        handleToggleWasherStatus={handleToggleWasherStatus}
        handleUpdateManager={handleUpdateManager}
        handleCreatePayroll={handleCreatePayroll}
        handleMarkPayrollPaid={handleMarkPayrollPaid}
        handleInvite={handleInvite}
        handleRevokeInvite={handleRevokeInvite}
        handleDeleteSubscriptionRequest={handleDeleteSubscriptionRequest}
        handleRedeemCashReference={handleRedeemCashReference}
        handleWaveCheckout={handleWaveCheckout}
        handleAdvanceBayStatus={handleAdvanceBayStatus}
        handleAssignTicketToBay={handleAssignTicketToBay}
        handleDeleteTicket={handleDeleteTicket}
        handleMarkTicketPaid={handleMarkTicketPaid}
        handleUpdateTicketStatus={handleUpdateTicketStatus}
        handleAddBay={handleAddBay}
        handleDeleteBay={handleDeleteBay}
        handleToggleMaintenance={handleToggleMaintenance}
        handleAddClient={handleAddClient}
        handleRecordWash={handleRecordWash}
        handleRedeemFreeWash={handleRedeemFreeWash}
        handleRemoveClient={handleRemoveClient}
        handleAddTask={handleAddTask}
        handleDeleteTask={handleDeleteTask}
        handleToggleTask={handleToggleTask}
        handleAddStockItem={handleAddStockItem}
        handleDeleteStockItem={handleDeleteStockItem}
        handleUpdateStock={handleUpdateStock}
        handleIssueFleetInvoice={handleIssueFleetInvoice}
        handlePayFleetInvoice={handlePayFleetInvoice}
        handleSaveFleetAccount={handleSaveFleetAccount}
        handleCreateSupportTicket={handleCreateSupportTicket}
        handleDeleteSupportMessage={handleDeleteSupportMessage}
        handleDeleteSupportTicket={handleDeleteSupportTicket}
        handleReplySupportTicket={handleReplySupportTicket}
        openCashConfirmation={openCashConfirmation}
      />
    </OwnerLayout>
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
