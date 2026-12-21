import { AppModals, type AppModalsProps } from './AppModals';
import { OwnerLayout, type OwnerLayoutProps } from './OwnerLayout';
import { OwnerPageRenderer, type OwnerPageRendererProps } from './OwnerPageRenderer';
import type { useDatabaseSyncBridge } from '../hooks/useDatabaseSyncBridge';

/**
 * Shell propriétaire : état d'écran (chargement/erreur/vide + retry),
 * composition OwnerLayout > AppModals (overlays) + OwnerPageRenderer.
 * Extrait textuellement de App.tsx (renderOwnerShell) — aucun comportement
 * modifié ; App ne garde que le câblage des propriétés.
 */
export type OwnerShellProps = Omit<OwnerLayoutProps, 'children' | 'overlays'>
  & Omit<OwnerPageRendererProps, 'screenLoading' | 'screenError' | 'screenEmpty' | 'retryScreen'>
  & AppModalsProps
  & {
    idbHydrated: boolean;
    databaseQuery: ReturnType<typeof useDatabaseSyncBridge>['databaseQuery'];
  };

export function OwnerShell(props: OwnerShellProps) {
  const {
    db, currentUser, idbHydrated, databaseQuery, offlineSync, setTicketRefreshKey, activeTab,
    theme, plan, userStations, stationId, setSelectedStationId, setActiveTab, handleLogout,
    mobileMenuOpen, setMobileMenuOpen, activeStation, setScannerOpen, notifications,
    notificationsOpen, setNotificationsOpen, setNewTicketOpen, nowMs, stationTasks,
    stationBays, stationTickets, handleCompleteTask,
    cashPlan, setCashPlan, handleConfirmCashSubscription, handleCreateTicket,
    handleStartScannedTicket, handleCompleteScannedTicket, handleMarkTicketPaid,
    handleCancelTicket, handleUpdateTicketPrice, handleDiscountTicket, newTicketOpen,
    stationWashers, newTicketInitialPlate, setNewTicketInitialPlate, scannerOpen,
    auditTicket, setAuditTicketId, toast, setToast,
    appActions, permissions, fireToast, stationInventory, stationClients, stationExpenses,
    stationCashSessions, stationPayroll, stationInvites, userRequests, userSupport,
    userPaymentIntents, subscriptionMessages, selectedOffer, setSelectedOffer,
    serverTicketsMode, ticketPage, ticketQuery, ticketLoading, ticketError,
    setTicketQuery, receiptTicket,
    handleOpenCash, handleCloseCash, handleAddExpense, handleDeleteExpense,
    handleUpdateProfileSettings, handleUpdatePasswordSettings, handleUpdateStationSettings,
    handleCreateStation, handleDeleteStation, handleUpdatePricing,
    handleAddWasher, handleRemoveWasher, handleToggleWasherStatus, handleUpdateManager,
    handleCreatePayroll, handleMarkPayrollPaid, handleInvite, handleRevokeInvite,
    handleDeleteSubscriptionRequest, handleRedeemCashReference, handleWaveCheckout,
    handleAdvanceBayStatus, handleAssignTicketToBay, handleDeleteTicket,
    handleUpdateTicketStatus, handleAddBay, handleDeleteBay, handleToggleMaintenance,
    handleAddClient, handleRecordWash, handleRedeemFreeWash, handleRemoveClient,
    handleAddTask, handleDeleteTask, handleToggleTask,
    handleAddStockItem, handleDeleteStockItem, handleUpdateStock,
    handleIssueFleetInvoice, handlePayFleetInvoice, handleSaveFleetAccount,
    handleCreateSupportTicket, handleDeleteSupportMessage, handleDeleteSupportTicket,
    handleReplySupportTicket, openCashConfirmation,
  } = props;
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
