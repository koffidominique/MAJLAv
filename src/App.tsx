import { useCallback, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import type {
  PowerUpEvent,
} from './types';
import { CASH_ONLY_PAYMENTS } from './constants';
import { loadSessionUserId } from './store/erpStore';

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
import { generateId } from './utils/format';

import { usePermissions } from './hooks/usePermissions';

import { useLiveClock } from './hooks/useLiveClock';
import { useAutoDismissToast } from './hooks/useAutoDismissToast';
import { useSessionStorageListener } from './hooks/useSessionStorageListener';
import { useSubscriptionWorkflowQueries } from './hooks/useSubscriptionWorkflowQueries';
import { useTicketServerPaging } from './hooks/useTicketServerPaging';

import { type SuperAdminTab } from './components/SuperAdminWorkspace';

import { OwnerShell } from './components/OwnerShell';
import { WebmasterShell } from './components/WebmasterShell';
import {
  AuthFallback,
  EmailVerificationFallback,
  LandingFallback,
  LegalFallback,
  ManagerInviteFallback,
  OnboardingFallback,
  ResetPasswordFallback,
  WebmasterFallback,
} from './components/PublicFallbacks';

import {
  AppStoreProvider,
  selectActiveStationForUser,
  selectAuthProfile,
  selectStationBays,
  selectUserStations,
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

const WEBMASTER_TAB_MAP: Record<WebmasterTab, SuperAdminTab> = {
  console: 'dashboard',
  audit: 'audit',
  dashboard: 'dashboard',
  clients: 'clients',
  payments: 'payments',
  support: 'support',
  access: 'access',
  password: 'password',
  seasonal: 'seasonal',
  catalog: 'catalog',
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
  const setMobileMenuOpen = appActions.setMobileMenuOpen;
  const theme = appState.ui.theme;
  const setScannerOpen = appActions.setScannerOpen;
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
  const setTicketLoading = appActions.setTicketLoading;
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
  useLiveClock(setNowMs);

  // Auto-dismiss power-up toast
  useAutoDismissToast(toast, setToast);

  useSessionStorageListener({ signOut, setMobileMenuOpen, navigate });

  const sessionUser = selectAuthProfile(appState);
  const currentUser = sessionUser;
  const { subscriptionMessages, cashReferences } = useSubscriptionWorkflowQueries({
    currentUserId,
    currentUser,
    isOnline: offlineSync.isOnline,
    subscriptionRequests: db.subscriptionRequests,
    setSelectedOffer,
  });
  const userStations = selectUserStations(appState, currentUser);
  const activeStation = selectActiveStationForUser(appState, currentUser, selectedStationId);
  const { serverTicketsMode } = useTicketServerPaging({
    activeTab,
    activeStation,
    currentUser,
    isOnline: offlineSync.isOnline,
    ticketQuery,
    ticketRefreshKey,
    setTicketPage,
    setTicketError,
    setTicketLoading,
    replaceDatabaseWithoutQueue,
  });

  // Shared ERP selectors stay in the component scope so existing handlers keep
  // the same dependencies; only the private JSX is rendered by the guards.
  const stationId = activeStation?.id ?? '';
  const stationBays = selectStationBays(appState, stationId);
  const permissions = usePermissions(currentUser, currentUser?.plan);
  const canCollectPayment = permissions.canCollectPayment;

  const {
    handleLogin,
    handleWebmasterLogin,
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
    handleUpdateBranding,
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
    handleUpdateEmployeePermissions,
    handleCheckIn,
    handleCheckOut,
    handleRecordAbsence,
    handleGeneratePerformance,
  } = useTeamActions({
    db,
    currentUser: currentUser!,
    activeStation: activeStation!,
    permissions,
    updateFinance,
    updateAuth,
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
    handleUpdateStockItem,
    handleMarkStockOrdered,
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
      <ResetPasswordFallback
        initialAuthError={initialAuthError}
        handleResetPassword={handleResetPassword}
        handleForgotPassword={handleForgotPassword}
        handleAuthBack={handleAuthBack}
        toast={toast}
        setToast={setToast}
      />
    );
  }

  if (isEmailVerificationRoute) {
    return (
      <EmailVerificationFallback
        initialAuthError={initialAuthError}
        handleEmailVerified={handleEmailVerified}
        handleResendVerification={handleResendVerification}
        handleAuthBack={handleAuthBack}
        toast={toast}
        setToast={setToast}
      />
    );
  }

  if (inviteToken) {
    return (
      <ManagerInviteFallback
        token={inviteToken}
        db={db}
        currentUser={currentUser}
        initialAuthError={initialAuthError}
        handleRequestInviteMagicLink={handleRequestInviteMagicLink}
        handleAcceptRemoteInvite={handleAcceptRemoteInvite}
        handleAcceptLocalInvite={handleAcceptLocalInvite}
        onBack={() => navigate('/')}
        toast={toast}
        setToast={setToast}
      />
    );
  }

  // Public legal documents remain available with or without a session.
  const legalSection = location.route.name === 'legal' ? location.route.section : null;
  if (legalSection) {
    return (
      <LegalFallback
        initialSection={legalSection}
        onBack={() => navigate('/')}
        toast={toast}
        setToast={setToast}
      />
    );
  }

  // The logged-out home page is a real public storefront. Authentication and
  // registration keep their dedicated routes and callbacks.
  if (!currentUser && location.route.name === 'home') {
    return <LandingFallback toast={toast} setToast={setToast} />;
  }

  const renderAuthFallback = () => (
    <AuthFallback
      initialMode={location.route.name === 'login' ? 'login' : 'register'}
      initialAuthError={initialAuthError}
      handleLogin={handleLogin}
      handleRegister={handleRegister}
      handleForgotPassword={handleForgotPassword}
      handleResendVerification={handleResendVerification}
      toast={toast}
      setToast={setToast}
    />
  );

  const renderWebmasterFallback = () => (
    <WebmasterFallback
      handleWebmasterLogin={handleWebmasterLogin}
      onBackToClient={() => navigate('/')}
      toast={toast}
      setToast={setToast}
    />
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
      <WebmasterShell
        theme={theme}
        currentUser={currentUser}
        handleLogout={handleLogout}
        toast={toast}
        setToast={setToast}
        initialTab={location.route.name === 'webmaster' ? WEBMASTER_TAB_MAP[location.route.tab] : 'dashboard'}
        onTabChange={(next) => navigate(next === 'dashboard' ? '/webmaster' : `/webmaster/${next}`)}
        users={db.users}
        stations={db.stations}
        tickets={db.tickets}
        requests={db.subscriptionRequests}
        supportTickets={db.supportTickets}
        paymentIntents={db.paymentIntents}
        managerInvites={db.managerInvites}
        nowMs={nowMs}
        auditEntries={db.auditEntries}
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
    );
  }

  function renderOwnerShell() {
    return (
      <OwnerShell
        fireToast={fireToast}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        handleLogout={handleLogout}
        offlineSync={offlineSync}
        idbHydrated={idbHydrated}
        databaseQuery={databaseQuery}
        serverTicketsMode={serverTicketsMode}
        subscriptionMessages={subscriptionMessages}
        cashPlan={cashPlan}
        setCashPlan={setCashPlan}
        cashActions={{ handleOpenCash, handleCloseCash, handleAddExpense, handleDeleteExpense }}
        settingsActions={{
          handleUpdateProfileSettings,
          handleUpdatePasswordSettings,
          handleUpdateStationSettings,
          handleUpdateBranding,
          handleCreateStation,
          handleDeleteStation,
          handleUpdatePricing,
        }}
        teamActions={{
          handleAddWasher,
          handleRemoveWasher,
          handleToggleWasherStatus,
          handleUpdateManager,
          handleUpdateEmployeePermissions,
          handleCreatePayroll,
          handleMarkPayrollPaid,
          handleCheckIn,
          handleCheckOut,
          handleRecordAbsence,
          handleGeneratePerformance,
        }}
        inviteActions={{ handleInvite, handleRevokeInvite }}
        subscriptionActions={{
          handleDeleteSubscriptionRequest,
          handleRedeemCashReference,
          handleWaveCheckout,
          handleConfirmCashSubscription,
          openCashConfirmation,
        }}
        ticketActions={{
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
        }}
        bayActions={{ handleAddBay, handleToggleMaintenance, handleDeleteBay }}
        loyaltyActions={{ handleAddClient, handleRecordWash, handleRedeemFreeWash, handleRemoveClient }}
        taskActions={{ handleToggleTask, handleAddTask, handleDeleteTask, handleCompleteTask }}
        inventoryActions={{ handleUpdateStock, handleAddStockItem, handleDeleteStockItem, handleUpdateStockItem, handleMarkStockOrdered }}
        fleetActions={{ handleSaveFleetAccount, handleIssueFleetInvoice, handlePayFleetInvoice }}
        supportActions={{
          handleCreateSupportTicket,
          handleDeleteSupportMessage,
          handleDeleteSupportTicket,
          handleReplySupportTicket,
        }}
      />
    );
  }

  const renderOnboardingFallback = () => (
    <OnboardingFallback
      currentUser={currentUser}
      handleCompleteOnboarding={handleCompleteOnboarding}
      handleLogout={handleLogout}
      toast={toast}
      setToast={setToast}
    />
  );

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
