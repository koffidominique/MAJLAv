import { Suspense } from 'react';
import { lazy } from 'react';
import type { PowerUpEvent, UserAccount, WashTicket, Bay, Washer, Station } from '../types';
import type { PaidPlan } from '../lib/cashSubscriptionUtils';
import { PowerUpToast } from './PowerUpToast';
import type { useSubscriptionWorkflowActions } from '../hooks/useSubscriptionWorkflowActions';
import type { useTicketActions } from '../hooks/useTicketActions';

const CashSubscriptionModal = lazy(() => import('./CashSubscriptionModal').then((module) => ({ default: module.CashSubscriptionModal })));
const NewTicketModal = lazy(() => import('./NewTicketModal').then((module) => ({ default: module.NewTicketModal })));
const TicketScannerModal = lazy(() => import('./TicketScannerModal').then((module) => ({ default: module.TicketScannerModal })));
const TicketAuditModal = lazy(() => import('./TicketAuditModal').then((module) => ({ default: module.TicketAuditModal })));

type ConfirmCashHandlers = Pick<ReturnType<typeof useSubscriptionWorkflowActions>, 'handleConfirmCashSubscription'>;
type TicketModalHandlers = Pick<
  ReturnType<typeof useTicketActions>,
  | 'handleCreateTicket'
  | 'handleStartScannedTicket'
  | 'handleCompleteScannedTicket'
  | 'handleMarkTicketPaid'
  | 'handleCancelTicket'
  | 'handleUpdateTicketPrice'
  | 'handleDiscountTicket'
>;

export interface AppModalsProps extends ConfirmCashHandlers, TicketModalHandlers {
  cashPlan: PaidPlan | null;
  currentUser: UserAccount;
  setCashPlan: (plan: PaidPlan | null) => void;
  newTicketOpen: boolean;
  stationBays: Bay[];
  stationWashers: Washer[];
  activeStation: Station | null;
  newTicketInitialPlate: string;
  setNewTicketOpen: (open: boolean) => void;
  setNewTicketInitialPlate: (plate: string) => void;
  scannerOpen: boolean;
  stationTickets: WashTicket[];
  stationId: string;
  setScannerOpen: (open: boolean) => void;
  auditTicket: WashTicket | null;
  setAuditTicketId: (id: string | null) => void;
  toast: PowerUpEvent | null;
  setToast: (toast: PowerUpEvent | null) => void;
  canApplyDiscounts?: boolean;
  canCollectPayment?: boolean;
}

export function AppModals({
  cashPlan,
  currentUser,
  setCashPlan,
  handleConfirmCashSubscription,
  newTicketOpen,
  stationBays,
  stationWashers,
  activeStation,
  newTicketInitialPlate,
  setNewTicketOpen,
  setNewTicketInitialPlate,
  handleCreateTicket,
  scannerOpen,
  stationTickets,
  stationId,
  setScannerOpen,
  handleStartScannedTicket,
  handleCompleteScannedTicket,
  handleMarkTicketPaid,
  auditTicket,
  setAuditTicketId,
  handleCancelTicket,
  handleUpdateTicketPrice,
  handleDiscountTicket,
  toast,
  setToast,
  canApplyDiscounts,
  canCollectPayment,
}: AppModalsProps) {
  return (
    <>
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
          canApplyDiscounts={canApplyDiscounts}
          canCollectPayment={canCollectPayment}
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
    </>
  );
}
