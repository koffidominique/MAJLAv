import { lazy, Suspense } from 'react';
import { AnimatePresence } from 'framer-motion';
import { CASH_ONLY_PAYMENTS } from '../constants';
import type {
  PowerUpEvent,
  ERPDatabase,
  UserAccount,
  PlanDefinition,
  Station,
  Bay,
  WashTicket,
  Washer,
  InventoryItem,
  FleetClient,
  DailyTask,
  Expense,
  CashSession,
  PayrollEntry,
  ManagerInvite,
  SubscriptionRequest,
  SupportTicket,
  PaymentIntent,
  SubscriptionMessage,
} from '../types';
import type { OwnerTab } from '../router';
import type { ServerTicketsProps } from './TicketsView';
import type { AppState } from '../store/app/types';
import type { useAppActions } from '../store/app';
import type { usePermissions } from '../hooks/usePermissions';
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
import { QueryBoundary } from './QueryState';
import { PageStage } from './MotionPrimitives';
import { AppChunkFallback } from './AppChunkFallback';

const DashboardView = lazy(() => import('./DashboardView').then((module) => ({ default: module.DashboardView })));
const BaysView = lazy(() => import('./BaysView').then((module) => ({ default: module.BaysView })));
const TicketsView = lazy(() => import('./TicketsView').then((module) => ({ default: module.TicketsView })));
const LoyaltyView = lazy(() => import('./LoyaltyView').then((module) => ({ default: module.LoyaltyView })));
const TeamView = lazy(() => import('./TeamView').then((module) => ({ default: module.TeamView })));
const FinanceStockView = lazy(() => import('./FinanceStockView').then((module) => ({ default: module.FinanceStockView })));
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

export interface OwnerPageRendererProps {
  db: ERPDatabase;
  currentUser: UserAccount;
  appActions: ReturnType<typeof useAppActions>;
  permissions: ReturnType<typeof usePermissions>;
  fireToast: (label: string, sublabel: string, tone?: PowerUpEvent['tone'], icon?: PowerUpEvent['icon']) => void;
  plan: PlanDefinition;
  nowMs: number;
  activeTab: OwnerTab;
  setActiveTab: (tab: OwnerTab) => void;
  stationId: string;
  activeStation: Station | null;
  screenLoading: boolean;
  screenError: string | boolean | null;
  screenEmpty: boolean;
  retryScreen: () => void;
  stationBays: Bay[];
  stationTickets: WashTicket[];
  stationWashers: Washer[];
  stationInventory: InventoryItem[];
  stationClients: FleetClient[];
  stationTasks: DailyTask[];
  stationExpenses: Expense[];
  stationCashSessions: CashSession[];
  stationPayroll: PayrollEntry[];
  stationInvites: ManagerInvite[];
  userStations: Station[];
  userRequests: SubscriptionRequest[];
  userSupport: SupportTicket[];
  userPaymentIntents: PaymentIntent[];
  subscriptionMessages: SubscriptionMessage[];
  selectedOffer: AppState['saas']['selectedOffer'];
  setSelectedOffer: ReturnType<typeof useAppActions>['setSelectedOffer'];
  serverTicketsMode: boolean;
  ticketPage: AppState['operations']['ticketPage'];
  ticketQuery: AppState['operations']['ticketQuery'];
  ticketLoading: boolean;
  ticketError: string | null;
  setTicketQuery: ReturnType<typeof useAppActions>['setTicketQuery'];
  setTicketRefreshKey: ReturnType<typeof useAppActions>['setTicketRefreshKey'];
  receiptTicket: WashTicket | null;
  setNewTicketOpen: (open: boolean) => void;
  setAuditTicketId: (id: string | null) => void;
  setSelectedStationId: (id: string) => void;
  handleOpenCash: ReturnType<typeof useCashRegisterActions>['handleOpenCash'];
  handleCloseCash: ReturnType<typeof useCashRegisterActions>['handleCloseCash'];
  handleAddExpense: ReturnType<typeof useCashRegisterActions>['handleAddExpense'];
  handleDeleteExpense: ReturnType<typeof useCashRegisterActions>['handleDeleteExpense'];
  handleUpdateProfileSettings: ReturnType<typeof useStationSettingsActions>['handleUpdateProfileSettings'];
  handleUpdatePasswordSettings: ReturnType<typeof useStationSettingsActions>['handleUpdatePasswordSettings'];
  handleUpdateStationSettings: ReturnType<typeof useStationSettingsActions>['handleUpdateStationSettings'];
  handleCreateStation: ReturnType<typeof useStationSettingsActions>['handleCreateStation'];
  handleDeleteStation: ReturnType<typeof useStationSettingsActions>['handleDeleteStation'];
  handleUpdatePricing: ReturnType<typeof useStationSettingsActions>['handleUpdatePricing'];
  handleAddWasher: ReturnType<typeof useTeamActions>['handleAddWasher'];
  handleRemoveWasher: ReturnType<typeof useTeamActions>['handleRemoveWasher'];
  handleToggleWasherStatus: ReturnType<typeof useTeamActions>['handleToggleWasherStatus'];
  handleUpdateManager: ReturnType<typeof useTeamActions>['handleUpdateManager'];
  handleCreatePayroll: ReturnType<typeof useTeamActions>['handleCreatePayroll'];
  handleMarkPayrollPaid: ReturnType<typeof useTeamActions>['handleMarkPayrollPaid'];
  handleInvite: ReturnType<typeof useManagerInviteActions>['handleInvite'];
  handleRevokeInvite: ReturnType<typeof useManagerInviteActions>['handleRevokeInvite'];
  handleDeleteSubscriptionRequest: ReturnType<typeof useSubscriptionWorkflowActions>['handleDeleteSubscriptionRequest'];
  handleRedeemCashReference: ReturnType<typeof useSubscriptionWorkflowActions>['handleRedeemCashReference'];
  handleWaveCheckout: ReturnType<typeof useSubscriptionWorkflowActions>['handleWaveCheckout'];
  handleAdvanceBayStatus: ReturnType<typeof useTicketActions>['handleAdvanceBayStatus'];
  handleAssignTicketToBay: ReturnType<typeof useTicketActions>['handleAssignTicketToBay'];
  handleDeleteTicket: ReturnType<typeof useTicketActions>['handleDeleteTicket'];
  handleMarkTicketPaid: ReturnType<typeof useTicketActions>['handleMarkTicketPaid'];
  handleUpdateTicketStatus: ReturnType<typeof useTicketActions>['handleUpdateTicketStatus'];
  handleAddBay: ReturnType<typeof useBayActions>['handleAddBay'];
  handleDeleteBay: ReturnType<typeof useBayActions>['handleDeleteBay'];
  handleToggleMaintenance: ReturnType<typeof useBayActions>['handleToggleMaintenance'];
  handleAddClient: ReturnType<typeof useLoyaltyActions>['handleAddClient'];
  handleRecordWash: ReturnType<typeof useLoyaltyActions>['handleRecordWash'];
  handleRedeemFreeWash: ReturnType<typeof useLoyaltyActions>['handleRedeemFreeWash'];
  handleRemoveClient: ReturnType<typeof useLoyaltyActions>['handleRemoveClient'];
  handleAddTask: ReturnType<typeof useTaskActions>['handleAddTask'];
  handleDeleteTask: ReturnType<typeof useTaskActions>['handleDeleteTask'];
  handleToggleTask: ReturnType<typeof useTaskActions>['handleToggleTask'];
  handleAddStockItem: ReturnType<typeof useInventoryActions>['handleAddStockItem'];
  handleDeleteStockItem: ReturnType<typeof useInventoryActions>['handleDeleteStockItem'];
  handleUpdateStock: ReturnType<typeof useInventoryActions>['handleUpdateStock'];
  handleIssueFleetInvoice: ReturnType<typeof useFleetActions>['handleIssueFleetInvoice'];
  handlePayFleetInvoice: ReturnType<typeof useFleetActions>['handlePayFleetInvoice'];
  handleSaveFleetAccount: ReturnType<typeof useFleetActions>['handleSaveFleetAccount'];
  handleCreateSupportTicket: ReturnType<typeof useSupportActions>['handleCreateSupportTicket'];
  handleDeleteSupportMessage: ReturnType<typeof useSupportActions>['handleDeleteSupportMessage'];
  handleDeleteSupportTicket: ReturnType<typeof useSupportActions>['handleDeleteSupportTicket'];
  handleReplySupportTicket: ReturnType<typeof useSupportActions>['handleReplySupportTicket'];
  openCashConfirmation: ReturnType<typeof useSubscriptionWorkflowActions>['openCashConfirmation'];
}

export function OwnerPageRenderer(props: OwnerPageRendererProps) {
  const {
    db,
    currentUser,
    appActions,
    permissions,
    fireToast,
    plan,
    nowMs,
    activeTab,
    setActiveTab,
    stationId,
    activeStation,
    screenLoading,
    screenError,
    screenEmpty,
    retryScreen,
    stationBays,
    stationTickets,
    stationWashers,
    stationInventory,
    stationClients,
    stationTasks,
    stationExpenses,
    stationCashSessions,
    stationPayroll,
    stationInvites,
    userStations,
    userRequests,
    userSupport,
    userPaymentIntents,
    subscriptionMessages,
    selectedOffer,
    setSelectedOffer,
    serverTicketsMode,
    ticketPage,
    ticketQuery,
    ticketLoading,
    ticketError,
    setTicketQuery,
    setTicketRefreshKey,
    receiptTicket,
    setNewTicketOpen,
    setAuditTicketId,
    setSelectedStationId,
    handleOpenCash,
    handleCloseCash,
    handleAddExpense,
    handleDeleteExpense,
    handleUpdateProfileSettings,
    handleUpdatePasswordSettings,
    handleUpdateStationSettings,
    handleCreateStation,
    handleDeleteStation,
    handleUpdatePricing,
    handleAddWasher,
    handleRemoveWasher,
    handleToggleWasherStatus,
    handleUpdateManager,
    handleCreatePayroll,
    handleMarkPayrollPaid,
    handleInvite,
    handleRevokeInvite,
    handleDeleteSubscriptionRequest,
    handleRedeemCashReference,
    handleWaveCheckout,
    handleAdvanceBayStatus,
    handleAssignTicketToBay,
    handleDeleteTicket,
    handleMarkTicketPaid,
    handleUpdateTicketStatus,
    handleAddBay,
    handleDeleteBay,
    handleToggleMaintenance,
    handleAddClient,
    handleRecordWash,
    handleRedeemFreeWash,
    handleRemoveClient,
    handleAddTask,
    handleDeleteTask,
    handleToggleTask,
    handleAddStockItem,
    handleDeleteStockItem,
    handleUpdateStock,
    handleIssueFleetInvoice,
    handlePayFleetInvoice,
    handleSaveFleetAccount,
    handleCreateSupportTicket,
    handleDeleteSupportMessage,
    handleDeleteSupportTicket,
    handleReplySupportTicket,
    openCashConfirmation,
  } = props;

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
            />
        );
      case 'settings':
        return (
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
              onRemoveStockItem={handleDeleteStockItem}
              onUpgradeClick={openSubscription}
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
