import { lazy, Suspense } from 'react';
import { AnimatePresence } from 'framer-motion';
import { CASH_ONLY_PAYMENTS, PLANS } from '../constants';
import type { PowerUpEvent, SubscriptionMessage } from '../types';
import type { OwnerTab } from '../router';
import type { ServerTicketsProps } from './TicketsView';
import type { useCashRegisterActions } from '../hooks/useCashRegisterActions';
import type { useStationSettingsActions } from '../hooks/useStationSettingsActions';
import type { useTeamActions } from '../hooks/useTeamActions';
import type { useManagerInviteActions } from '../hooks/useManagerInviteActions';
import type { useSubscriptionWorkflowActions } from '../hooks/useSubscriptionWorkflowActions';
import type { useTicketActions } from '../hooks/useTicketActions';
import type { useBayActions } from '../hooks/useBayActions';
import type { useLoyaltyActions } from '../hooks/useLoyaltyActions';
import type { useTaskActions } from '../hooks/useTaskActions';
import type { useInventoryActions } from '../hooks/useInventoryActions';
import type { useFleetActions } from '../hooks/useFleetActions';
import type { useSupportActions } from '../hooks/useSupportActions';
import { usePermissions } from '../hooks/usePermissions';
import {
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
  selectStationAttendances,
  selectStationWasherPerformances,
  selectStationTasks,
  selectStationTickets,
  selectStationWashers,
  selectUserPaymentIntents,
  selectUserStations,
  selectUserSubscriptionRequests,
  selectUserSupportTickets,
  useAppActions,
  useAuthStore,
  useErpDatabaseFromStore,
  useFinanceStore,
  useLoyaltyStore,
  useOperationsStore,
  useSaasStore,
  useStationStore,
  useUiStore,
} from '../store/app';
import { QueryBoundary } from './QueryState';
import { PageStage } from './MotionPrimitives';
import { AppChunkFallback } from './AppChunkFallback';

const DashboardView = lazy(() => import('./DashboardView').then((module) => ({ default: module.DashboardView })));
const BaysView = lazy(() => import('./BaysView').then((module) => ({ default: module.BaysView })));
const TicketsView = lazy(() => import('./TicketsView').then((module) => ({ default: module.TicketsView })));
const LoyaltyView = lazy(() => import('./LoyaltyView').then((module) => ({ default: module.LoyaltyView })));
const TeamView = lazy(() => import('./TeamView').then((module) => ({ default: module.TeamView })));
const FinanceStockView = lazy(() => import('./FinanceStockView').then((module) => ({ default: module.FinanceStockView })));
const WasherAttendanceView = lazy(() => import('./WasherAttendanceView').then((module) => ({ default: module.WasherAttendanceView })));
const WasherPerformanceView = lazy(() => import('./WasherPerformanceView').then((module) => ({ default: module.WasherPerformanceView })));
const FinanceP1View = lazy(() => import('./FinanceP1View').then((module) => ({ default: module.FinanceP1View })));
const PayrollView = lazy(() => import('./PayrollView').then((module) => ({ default: module.PayrollView })));
const PricingCatalogView = lazy(() => import('./PricingCatalogView').then((module) => ({ default: module.PricingCatalogView })));
const WavePaymentPanel = lazy(() => import('./WavePaymentPanel').then((module) => ({ default: module.WavePaymentPanel })));
const SubscriptionView = lazy(() => import('./SubscriptionView').then((module) => ({ default: module.SubscriptionView })));
const SupportView = lazy(() => import('./SupportView').then((module) => ({ default: module.SupportView })));
const FleetBillingView = lazy(() => import('./FleetBillingView').then((module) => ({ default: module.FleetBillingView })));
const ReportsView = lazy(() => import('./ReportsView').then((module) => ({ default: module.ReportsView })));
const AuditView = lazy(() => import('./AuditView').then((module) => ({ default: module.AuditView })));
const AuditLogView = lazy(() => import('./AuditLogView').then((module) => ({ default: module.AuditLogView })));
const AccountSettingsView = lazy(() => import('./AccountSettingsView').then((module) => ({ default: module.AccountSettingsView })));
const CashRegisterView = lazy(() => import('./CashRegisterView').then((module) => ({ default: module.CashRegisterView })));

/** Groupes d'actions par domaine — un objet typé par hook d'actions. */
export interface OwnerActionGroups {
  cashActions: ReturnType<typeof useCashRegisterActions>;
  settingsActions: Pick<
    ReturnType<typeof useStationSettingsActions>,
    | 'handleUpdateProfileSettings'
    | 'handleUpdatePasswordSettings'
    | 'handleUpdateStationSettings'
    | 'handleUpdateBranding'
    | 'handleCreateStation'
    | 'handleDeleteStation'
    | 'handleUpdatePricing'
  >;
  teamActions: ReturnType<typeof useTeamActions>;
  inviteActions: Pick<ReturnType<typeof useManagerInviteActions>, 'handleInvite' | 'handleRevokeInvite'>;
  subscriptionActions: Pick<
    ReturnType<typeof useSubscriptionWorkflowActions>,
    | 'handleDeleteSubscriptionRequest'
    | 'handleRedeemCashReference'
    | 'handleWaveCheckout'
    | 'handleConfirmCashSubscription'
    | 'openCashConfirmation'
  >;
  ticketActions: ReturnType<typeof useTicketActions>;
  bayActions: ReturnType<typeof useBayActions>;
  loyaltyActions: ReturnType<typeof useLoyaltyActions>;
  taskActions: ReturnType<typeof useTaskActions>;
  inventoryActions: ReturnType<typeof useInventoryActions>;
  fleetActions: ReturnType<typeof useFleetActions>;
  supportActions: Pick<
    ReturnType<typeof useSupportActions>,
    | 'handleCreateSupportTicket'
    | 'handleDeleteSupportMessage'
    | 'handleDeleteSupportTicket'
    | 'handleReplySupportTicket'
  >;
}

export interface OwnerPageRendererProps extends OwnerActionGroups {
  fireToast: (label: string, sublabel: string, tone?: PowerUpEvent['tone'], icon?: PowerUpEvent['icon']) => void;
  activeTab: OwnerTab;
  setActiveTab: (tab: OwnerTab) => void;
  screenLoading: boolean;
  screenError: string | boolean | null;
  screenEmpty: boolean;
  retryScreen: () => void;
  serverTicketsMode: boolean;
  subscriptionMessages: SubscriptionMessage[];
}

export function OwnerPageRenderer(props: OwnerPageRendererProps) {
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
    fireToast,
    activeTab,
    setActiveTab,
    screenLoading,
    screenError,
    screenEmpty,
    retryScreen,
    serverTicketsMode,
    subscriptionMessages,
  } = props;
  const { handleOpenCash, handleCloseCash, handleAddExpense, handleDeleteExpense } = cashActions;
  const {
    handleUpdateProfileSettings,
    handleUpdatePasswordSettings,
    handleUpdateStationSettings,
    handleUpdateBranding,
    handleCreateStation,
    handleDeleteStation,
    handleUpdatePricing,
  } = settingsActions;
  const {
    handleAddWasher,
    handleRemoveWasher,
    handleToggleWasherStatus,
    handleUpdateManager,
    handleUpdateEmployeePermissions,
    handleCreatePayroll,
    handleMarkPayrollPaid,
  } = teamActions;
  const { handleInvite, handleRevokeInvite } = inviteActions;
  const {
    handleDeleteSubscriptionRequest,
    handleRedeemCashReference,
    handleWaveCheckout,
    openCashConfirmation,
  } = subscriptionActions;
  const {
    handleDeleteTicket,
    handleAssignTicketToBay,
    handleAdvanceBayStatus,
    handleMarkTicketPaid,
    handleUpdateTicketStatus,
  } = ticketActions;
  const { handleAddBay, handleDeleteBay, handleToggleMaintenance } = bayActions;
  const { handleAddClient, handleRecordWash, handleRedeemFreeWash, handleRemoveClient } = loyaltyActions;
  const { handleToggleTask, handleAddTask, handleDeleteTask } = taskActions;
  const { handleAddStockItem, handleDeleteStockItem, handleUpdateStock, handleUpdateStockItem, handleMarkStockOrdered } = inventoryActions;
  const { handleCheckIn, handleCheckOut, handleRecordAbsence, handleGeneratePerformance } = teamActions;
  const { handleIssueFleetInvoice, handlePayFleetInvoice, handleSaveFleetAccount } = fleetActions;
  const {
    handleCreateSupportTicket,
    handleDeleteSupportMessage,
    handleDeleteSupportTicket,
    handleReplySupportTicket,
  } = supportActions;

  // Valeurs dérivées du store (mêmes sélecteurs que dans App.tsx — copie
  // textuelle des expressions ; le composant s'abonne directement au store).
const appActions = useAppActions();
  const db = useErpDatabaseFromStore();
  const auth = useAuthStore();
  const station = useStationStore();
  const operations = useOperationsStore();
  const finance = useFinanceStore();
  const loyalty = useLoyaltyStore();
  const saas = useSaasStore();
  const ui = useUiStore();
  const currentUser = selectAuthProfile({ auth })!;
  const selectedStationId = station.activeStationId;
  const activeStation = selectActiveStationForUser({ station }, currentUser, selectedStationId);
  const stationId = activeStation?.id ?? '';
  const plan = selectPlanQuotas({ saas }, currentUser)?.plan ?? PLANS.free_trial;
  const stationBays = selectStationBays({ station }, stationId);
  const stationTickets = selectStationTickets({ operations }, stationId);
  const stationWashers = selectStationWashers({ station }, stationId);
  const stationInventory = selectStationInventory({ finance }, stationId);
  const stationClients = selectStationClients({ loyalty }, stationId);
  const stationTasks = selectStationTasks({ operations }, stationId);
  const stationExpenses = selectStationExpenses({ finance }, stationId);
  const stationCashSessions = selectStationCashSessions({ finance }, stationId);
  const stationPayroll = selectStationPayroll({ finance }, stationId);
  const stationAttendances = selectStationAttendances({ finance }, stationId);
  const stationWasherPerformances = selectStationWasherPerformances({ finance }, stationId);
  const stationInvites = selectStationManagerInvites({ station }, stationId);
  const userStations = selectUserStations({ station }, currentUser);
  const userRequests = selectUserSubscriptionRequests({ saas }, currentUser?.id ?? '');
  const userSupport = selectUserSupportTickets({ saas }, currentUser?.id ?? '');
  const userPaymentIntents = selectUserPaymentIntents({ saas }, currentUser?.id ?? '');
  const permissions = usePermissions(currentUser, currentUser?.plan);
  const nowMs = ui.nowMs;
  const selectedOffer = saas.selectedOffer;
  const setSelectedOffer = appActions.setSelectedOffer;
  const ticketPage = operations.ticketPage;
  const ticketQuery = operations.ticketQuery;
  const ticketLoading = operations.ticketLoading;
  const ticketError = operations.ticketError;
  const setTicketQuery = appActions.setTicketQuery;
  const setTicketRefreshKey = appActions.setTicketRefreshKey;
  const receiptTicket = ui.modal === 'receipt'
    ? db.tickets.find((ticket) => ticket.id === ui.modalTicketId) ?? null
    : null;
  const setNewTicketOpen = appActions.setNewTicketOpen;
  const setAuditTicketId = appActions.setAuditTicketId;
  const setSelectedStationId = appActions.setSelectedStationId;

  const openNewTicket = () => setNewTicketOpen(true);
  const openSubscription = () => setActiveTab('subscription');
  const notifyFleet = (message: string) => fireToast('Flottes', message, 'info');
  const notifyReports = (message: string) => fireToast('Rapports', message, 'info');
  const server: ServerTicketsProps | undefined = serverTicketsMode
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
        onPageChange: (page) => setTicketQuery((previous) => ({ ...previous, page })),
      }
    : undefined;


  function renderActiveTab() {
    switch (activeTab) {
      case 'dashboard':
        return activeStation && (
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
              onOpenNewTicket={openNewTicket}
              onGoToBays={() => setActiveTab('bays')}
              onGoToTickets={() => setActiveTab('tickets')}
            />
        );
      case 'bays':
        return activeStation && (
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
              onOpenNewTicket={openNewTicket}
            />
        );
      case 'tickets':
        return activeStation && (
            <TicketsView
              station={activeStation}
              tickets={stationTickets}
              server={server}
              bays={stationBays}
              washers={stationWashers}
              onOpenNewTicket={openNewTicket}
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
              canEditBranding={permissions.canManageStations}
              onUpdateBranding={handleUpdateBranding}
            />
        );
      case 'loyalty':
        return activeStation && (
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
        );
      case 'payroll':
        return activeStation && (
            <PayrollView
              station={activeStation}
              washers={stationWashers}
              tickets={stationTickets}
              expenses={stationExpenses}
              payrollEntries={stationPayroll}
              invites={stationInvites}
              permissions={permissions}
              plan={plan}
              onUpgrade={openSubscription}
              onCreatePayroll={handleCreatePayroll}
              onMarkPayrollPaid={handleMarkPayrollPaid}
              onInvite={handleInvite}
              onRevokeInvite={handleRevokeInvite}
            />
        );
      case 'pricing':
        return activeStation && (
            <PricingCatalogView
              station={activeStation}
              permissions={permissions}
              onUpdatePricing={handleUpdatePricing}
            />
        );
      case 'team':
        return activeStation && (
            <TeamView
              station={activeStation}
              washers={stationWashers}
              plan={plan}
              onAddWasher={handleAddWasher}
              onRemoveWasher={handleRemoveWasher}
              onToggleWasherStatus={handleToggleWasherStatus}
              onUpdateManager={handleUpdateManager}
              onUpgradeClick={openSubscription}
              employees={db.users.filter((user) => user.ownerId === activeStation.ownerId && (user.role === 'manager' || user.role === 'cashier'))}
              canEditPermissions={currentUser.role === 'owner' || currentUser.role === 'super_admin'}
              onUpdateEmployeePermissions={handleUpdateEmployeePermissions}
            />
        );
      case 'attendance':
        return activeStation && (
            <WasherAttendanceView
              stationId={stationId}
              washers={stationWashers}
              attendances={stationAttendances}
              onCheckIn={handleCheckIn}
              onCheckOut={handleCheckOut}
              onRecordAbsence={handleRecordAbsence}
            />
        );
      case 'performance':
        return activeStation && (
            <WasherPerformanceView
              stationId={stationId}
              washers={stationWashers}
              performances={stationWasherPerformances}
              onGeneratePerformance={handleGeneratePerformance}
            />
        );
      case 'settings':
        return (
            <AccountSettingsView
              user={currentUser}
              stations={userStations}
              plan={plan}
              canManageStations={permissions.canManageStations}
              canManagePricing={permissions.canManagePricing}
              onUpdatePricing={(stationId, pricing) => handleUpdatePricing(pricing, stationId)}
              employees={db.users.filter((user) => user.ownerId === activeStation?.ownerId && (user.role === 'manager' || user.role === 'cashier'))}
              canEditPermissions={currentUser.role === 'owner' || currentUser.role === 'super_admin'}
              onUpdateEmployeePermissions={handleUpdateEmployeePermissions}
              onUpdateProfile={handleUpdateProfileSettings}
              onUpdatePassword={handleUpdatePasswordSettings}
              onUpdateStation={handleUpdateStationSettings}
              onUpdateBranding={handleUpdateBranding}
              onCreateStation={handleCreateStation}
              onDeleteStation={handleDeleteStation}
              onSelectStation={setSelectedStationId}
              onUpgrade={openSubscription}
            />
        );
      case 'cash':
        return activeStation && (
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
        );
      case 'finance':
        return (
          <>
          {activeStation && (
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
          {activeStation && (
            <FinanceStockView
              station={activeStation}
              tickets={stationTickets}
              inventory={stationInventory}
              clients={stationClients}
              plan={plan}
              canViewFinancials={permissions.canViewProfit || permissions.canCloseCash}
              onUpdateStock={handleUpdateStock}
              onAddStockItem={handleAddStockItem}
              onUpdateStockItem={handleUpdateStockItem}
              onRemoveStockItem={handleDeleteStockItem}
              onMarkStockOrdered={handleMarkStockOrdered}
              onUpgradeClick={openSubscription}
              fireToast={fireToast}
            />
          )}
          </>
        );
      case 'fleets':
        return activeStation && (
            <FleetBillingView
              db={db}
              station={activeStation}
              plan={plan}
              canViewFinancials={permissions.canViewProfit || permissions.canCloseCash}
              onSaveAccount={handleSaveFleetAccount}
              onIssueInvoice={handleIssueFleetInvoice}
              onPayInvoice={handlePayFleetInvoice}
              onUpgrade={openSubscription}
              notify={notifyFleet}
            />
        );
      case 'reports':
        return activeStation && (
            <ReportsView
              db={db}
              station={activeStation}
              stations={userStations}
              plan={plan}
              canViewFinancials={permissions.canViewProfit || permissions.canCloseCash}
              onUpgrade={openSubscription}
              notify={notifyReports}
            />
        );
      case 'audit':
        return (
          <>
          {currentUser.role === 'owner' && (
            <AuditLogView entries={db.auditEntries} stations={db.stations} currentUser={currentUser} />
          )}
          {currentUser.role !== 'owner' && activeStation && (
            <AuditView db={db} station={activeStation} canViewAudit={permissions.canViewAudit} canViewFinancials={permissions.canViewProfit || permissions.canCloseCash} />
          )}
          </>
        );
      case 'subscription':
        return (
          <>
          {(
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
          {(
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
          </>
        );
      case 'support':
        return (
            <SupportView
              tickets={userSupport}
              onCreateTicket={handleCreateSupportTicket}
              onReplyTicket={handleReplySupportTicket}
              onDeleteTicket={handleDeleteSupportTicket}
              onDeleteMessage={handleDeleteSupportMessage}
            />
        );
      default:
        return null;
    }
  }


  return (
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
          {renderActiveTab()}

            </PageStage>
              </Suspense>
            )}
          </QueryBoundary>
          </AnimatePresence>
  );
}
