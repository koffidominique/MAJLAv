import { AppModals, type AppModalsProps } from './AppModals';
import { OwnerLayout } from './OwnerLayout';
import { OwnerPageRenderer, type OwnerActionGroups } from './OwnerPageRenderer';
import { useOwnerNotifications } from '../hooks/useOwnerNotifications';
import { usePermissions } from '../hooks/usePermissions';
import type { useDatabaseSyncBridge } from '../hooks/useDatabaseSyncBridge';
import { PLANS } from '../constants';
import type { SubscriptionMessage } from '../types';
import type { OwnerTab } from '../router';
import {
  selectActiveStationForUser,
  selectAuthProfile,
  selectPlanQuotas,
  selectStationBays,
  selectStationTasks,
  selectStationTickets,
  selectStationWashers,
  selectUserStations,
  useAppActions,
  useAuthStore,
  useErpDatabaseFromStore,
  useOperationsStore,
  useSaasStore,
  useStationStore,
  useUiStore,
} from '../store/app';
import type { PowerUpEvent } from '../types';

/**
 * Shell propriétaire : état d'écran + composition OwnerLayout > AppModals
 * (overlays) + OwnerPageRenderer. Les valeurs déjà portées par le store
 * (sélecteurs, état UI, actions) sont dérivées ici — mêmes expressions que
 * dans App.tsx ; App ne transmet que le câblage non stocké (hooks d'actions
 * groupés par domaine, pont de synchronisation, routeur, toast).
 */
export type OwnerShellProps = OwnerActionGroups
  & Pick<AppModalsProps, 'cashPlan' | 'setCashPlan'>
  & {
    fireToast: (label: string, sublabel: string, tone?: PowerUpEvent['tone'], icon?: PowerUpEvent['icon']) => void;
    activeTab: OwnerTab;
    setActiveTab: (tab: OwnerTab) => void;
    handleLogout: () => void;
    offlineSync: ReturnType<typeof useDatabaseSyncBridge>['offlineSync'];
    idbHydrated: boolean;
    databaseQuery: ReturnType<typeof useDatabaseSyncBridge>['databaseQuery'];
    serverTicketsMode: boolean;
    subscriptionMessages: SubscriptionMessage[];
  };

export function OwnerShell(props: OwnerShellProps) {
  const {
    cashActions,
    settingsActions,
    teamActions,
    inviteActions,
    subscriptionActions,
    ticketActions,
    bayActions,
    loyaltyActions,
    taskActions,
    inventoryActions,
    fleetActions,
    supportActions,
    cashPlan,
    setCashPlan,
    fireToast,
    activeTab,
    setActiveTab,
    handleLogout,
    offlineSync,
    idbHydrated,
    databaseQuery,
    serverTicketsMode,
    subscriptionMessages,
  } = props;

  // Valeurs dérivées du store (copie textuelle des calculs d'App.tsx).
  const appActions = useAppActions();
  const db = useErpDatabaseFromStore();
  const auth = useAuthStore();
  const station = useStationStore();
  const operations = useOperationsStore();
  const saas = useSaasStore();
  const ui = useUiStore();
  const currentUser = selectAuthProfile({ auth })!;
  const permissions = usePermissions(currentUser, currentUser?.plan);
  const selectedStationId = station.activeStationId;
  const activeStation = selectActiveStationForUser({ station }, currentUser, selectedStationId);
  const stationId = activeStation?.id ?? '';
  const plan = selectPlanQuotas({ saas }, currentUser)?.plan ?? PLANS.free_trial;
  const userStations = selectUserStations({ station }, currentUser);
  const stationBays = selectStationBays({ station }, stationId);
  const stationTickets = selectStationTickets({ operations }, stationId);
  const stationWashers = selectStationWashers({ station }, stationId);
  const stationTasks = selectStationTasks({ operations }, stationId);
  const theme = ui.theme;
  const mobileMenuOpen = ui.mobileMenuOpen;
  const notificationsOpen = ui.notificationsOpen;
  const newTicketOpen = ui.modal === 'new-ticket';
  const newTicketInitialPlate = operations.newTicketInitialPlate;
  const scannerOpen = ui.modal === 'scanner';
  const auditTicketId = ui.modal === 'audit' ? ui.modalTicketId : null;
  const auditTicket = auditTicketId ? db.tickets.find((ticket) => ticket.id === auditTicketId) ?? null : null;
  const nowMs = ui.nowMs;
  const toast = ui.toast;
  const notifications = useOwnerNotifications({ db, activeStation, currentUser, nowMs });
  const setSelectedStationId = appActions.setSelectedStationId;
  const setMobileMenuOpen = appActions.setMobileMenuOpen;
  const setNotificationsOpen = appActions.setNotificationsOpen;
  const setNewTicketOpen = appActions.setNewTicketOpen;
  const setNewTicketInitialPlate = appActions.setNewTicketPlate;
  const setScannerOpen = appActions.setScannerOpen;
  const setAuditTicketId = appActions.setAuditTicketId;
  const setToast = appActions.setToast;
  const setTicketRefreshKey = appActions.setTicketRefreshKey;
  const handleCompleteTask = taskActions.handleCompleteTask;
  const handleConfirmCashSubscription = subscriptionActions.handleConfirmCashSubscription;
  const { handleCreateTicket, handleStartScannedTicket, handleCompleteScannedTicket, handleMarkTicketPaid, handleCancelTicket, handleUpdateTicketPrice, handleDiscountTicket } = ticketActions;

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
      onPowerUpToast={(label, sublabel) => fireToast(label, sublabel, 'info', 'settings')}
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
          canApplyDiscounts={permissions.canApplyDiscounts}
          canCollectPayment={permissions.canCollectPayment}
        />
      }
    >
      <OwnerPageRenderer
        cashActions={cashActions}
        settingsActions={settingsActions}
        teamActions={teamActions}
        inviteActions={inviteActions}
        subscriptionActions={subscriptionActions}
        ticketActions={ticketActions}
        bayActions={bayActions}
        loyaltyActions={loyaltyActions}
        taskActions={taskActions}
        inventoryActions={inventoryActions}
        fleetActions={fleetActions}
        supportActions={supportActions}
        fireToast={fireToast}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        screenLoading={screenLoading}
        screenError={screenError}
        screenEmpty={screenEmpty}
        retryScreen={retryScreen}
        serverTicketsMode={serverTicketsMode}
        subscriptionMessages={subscriptionMessages}
      />
    </OwnerLayout>
  );
}
