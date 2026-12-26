import {
  applyTicketDiscountRpc,
  cancelWashTicketRpc,
  completeWashTicketRpc,
  payWashTicketRpc,
} from '../lib/financialRpc';
import { createAuditEntry, ticketNetAmount } from '../lib/p2';
import { calculateTicketPricing } from '../lib/pricingEngine';
import { ensureStationCatalog } from '../lib/serviceCatalog';
import {
  fcfAmountSchema,
  normalizePlate,
  positiveFcfAmountSchema,
  ticketSchema,
} from '../lib/validation/schemas';
import { generateId, sanitizeText } from '../utils/format';
import { normalizePlateKey } from '../utils/plate';
import type {
  BayStatus,
  ERPDatabase,
  PaymentMethod,
  Station,
  TicketStatus,
  UserAccount,
  VehicleMetadata,
  VehicleType,
  WashFormulaId,
  WashTicket,
} from '../types';
import type { AppPermissions } from '../lib/permissions';
import type { TicketPage } from '../store/supabaseRepository';
import type { AppActions, FinanceLockRef, FireToast } from './appDeps';
import type { useOfflineSync } from './useOfflineSync';
import { useAlertDialog } from '../components/ui/AlertDialogProvider';

/** Ticket lifecycle: creation, bay flow, payment, cancellation, audit modal. */
export interface TicketActionsDeps {
  db: ERPDatabase;
  activeStation: Station | null;
  currentUser: UserAccount | null;
  permissions: AppPermissions;
  canCollectPayment: boolean;
  ticketPage: TicketPage | null;
  offlineSync: Pick<ReturnType<typeof useOfflineSync>, 'enqueueChange'>;
  inFlightFinanceRef: FinanceLockRef;
  setDb: AppActions['setDb'];
  updateOperations: AppActions['updateOperations'];
  setTicketRefreshKey: AppActions['setTicketRefreshKey'];
  setScannerOpen: AppActions['setScannerOpen'];
  fireToast: FireToast;
}

export function useTicketActions(deps: TicketActionsDeps) {
  const { confirm } = useAlertDialog();
  const {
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
  } = deps;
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
    vehicleMeta?: VehicleMetadata;
    packageId?: string;
    addonIds?: string[];
    addonQuantities?: Record<string, number>;
    addonQuotes?: Record<string, number>;
    supplementIds?: string[];
    packageQuotePrice?: number;
    discountAmount?: number;
    amountPaid?: number;
  }) => {
    if (!activeStation || !currentUser || !permissions.canManageTickets) return;
    const validation = ticketSchema.safeParse(input);
    if (!validation.success) {
      fireToast('Ticket invalide', validation.error.issues[0]?.message ?? 'Vérifiez les informations saisies.', 'warning');
      return;
    }
    const values = validation.data;
    const catalog = ensureStationCatalog(activeStation);
    const discountAllowed = permissions.canApplyDiscounts ? values.discountAmount ?? 0 : 0;
    const nowIso = new Date().toISOString();
    const calculation = calculateTicketPricing({
      pricing: catalog,
      vehicleType: values.vehicleType,
      packageId: values.packageId,
      formulaId: values.packageId ? undefined : values.formulaId,
      packageQuotePrice: values.packageQuotePrice,
      addonIds: values.addonIds,
      addonQuantities: values.addonQuantities,
      addonQuotes: values.addonQuotes,
      supplementIds: values.supplementIds,
      discountAmount: discountAllowed,
      billedAt: nowIso,
    });
    if (!calculation.ok || calculation.subtotal <= 0) {
      fireToast(
        'Tarif invalide',
        calculation.errors[0] ?? 'Activez une formule ou un forfait avec un prix supérieur à zéro avant de créer le ticket.',
        'warning'
      );
      return;
    }
    const price = calculation.subtotal;
    const discountAmount = calculation.discountAmount;
    const netTotal = calculation.netTotal;
    const canMarkPaid = values.paid && canCollectPayment;
    const partialPaid = canCollectPayment && !canMarkPaid && typeof values.amountPaid === 'number'
      ? Math.min(netTotal, Math.max(0, Math.round(values.amountPaid)))
      : undefined;
    const finalPaid = canMarkPaid || (partialPaid !== undefined && partialPaid >= netTotal && netTotal > 0);
    const ticketNumber = `${activeStation.name.slice(0, 2).toUpperCase()}-${String(
      100 + db.tickets.length + 1
    )}`;
    const ticketId = generateId('tkt');
    const startingNow = Boolean(values.bayId);
    const plateNumber = normalizePlate(values.plateNumber);
    const assignedBay = values.bayId ? db.bays.find((b) => b.id === values.bayId) : undefined;
    const assignedWasherNames = db.washers
      .filter((w) => values.washerIds.includes(w.id))
      .map((w) => w.fullName.split(' ')[0])
      .join(', ');
    const auditEntry = createAuditEntry({
      stationId: activeStation.id,
      ticketId,
      actorId: currentUser.id,
      actorName: currentUser.fullName,
      action: 'ticket_created',
      label: `Création ${ticketNumber}`,
      newValue: `${ticketNumber} · ${calculation.formulaName}${
        startingNow ? ` · ${assignedBay?.name ?? 'Baie'}` : ' · File d’attente'
      }${assignedWasherNames ? ` · Laveur : ${assignedWasherNames}` : ''}`,
      amount: netTotal,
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
          vehicleMeta: values.vehicleMeta,
          formulaId: (calculation.packageId ?? calculation.formulaId) as WashFormulaId,
          formulaName: calculation.formulaName,
          packageId: calculation.packageId,
          packageTier: calculation.packageTier,
          packageName: calculation.packageName,
          price,
          ...(discountAmount > 0 ? { discountAmount, originalPrice: price } : {}),
          paymentMethod: 'cash',
          paid: finalPaid,
          amountPaid: finalPaid ? netTotal : partialPaid,
          status: startingNow ? 'washing' : 'waiting',
          bayId: values.bayId,
          washerIds: values.washerIds,
          notes: values.notes,
          createdAt: nowIso,
          startedAt: startingNow ? nowIso : undefined,
          estimatedMinutes: calculation.estimatedMinutes,
          serviceItems: calculation.serviceItems,
          supplements: calculation.supplements,
          pricingCatalogVersion: catalog.globalCatalogVersion ?? 1,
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
                  estimatedMinutes: calculation.estimatedMinutes,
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
      startingNow
        ? `Ticket ${ticketNumber} · En lavage`
        : `Ticket ${ticketNumber} en attente`,
      startingNow
        ? `${plateNumber} affecté à ${assignedBay?.name ?? 'la baie'}${
            assignedWasherNames ? ` · Laveur : ${assignedWasherNames}` : ''
          }`
        : `${plateNumber} ajouté en file d’attente${
            assignedWasherNames ? ` · Laveur prévu : ${assignedWasherNames}` : ''
          }`,
      'success', 'wash'
    );
  };

  const handleDeleteTicket = async (ticketId: string) => {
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
    if (!await confirm({
      title: `Supprimer le ticket ${ticket.ticketNumber} ?`,
      description: 'Le ticket non encaissé sera supprimé. Les tickets encaissés, terminés ou annulés restent protégés.',
      confirmLabel: 'Supprimer le ticket',
      variant: 'destructive',
    })) return;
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
    const bay = db.bays.find((b) => b.id === bayId);
    const washerNames = db.washers
      .filter((w) => washerIds.includes(w.id))
      .map((w) => w.fullName.split(' ')[0])
      .join(', ');
    fireToast(
      `Lavage démarré · ${ticket.ticketNumber}`,
      `${ticket.plateNumber} affecté à ${bay?.name ?? 'la baie'}${
        washerNames ? ` · Laveur : ${washerNames}` : ''
      }`,
      'info',
      'wash'
    );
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
            ? {
                ...t,
                status: 'completed',
                paid: t.paid || canCollectPayment,
                amountPaid: (t.paid || canCollectPayment) ? netAmount : t.amountPaid,
                paymentMethod: canCollectPayment && !t.paid ? 'cash' : t.paymentMethod,
                completedAt: nowIso,
                updatedAt: nowIso,
              }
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
        item.id === ticketId
          ? { ...item, paid: true, amountPaid: netAmount, paymentMethod: 'cash', updatedAt: new Date().toISOString() }
          : item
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
    if (!ticket || !currentUser || !activeStation || !reason.trim() || !permissions.canApplyDiscounts) return;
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
        tickets: operations.tickets.map((item) =>
          item.id === ticket.id
            ? {
                ...item,
                status: 'completed',
                paid: item.paid || canCollectPayment,
                amountPaid: (item.paid || canCollectPayment) ? ticketNetAmount(item) : item.amountPaid,
                paymentMethod: canCollectPayment && !item.paid ? 'cash' : item.paymentMethod,
                completedAt: now,
                updatedAt: now,
              }
            : item
        ),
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

const handleUpdateTicketStatus = (ticketId: string, status: TicketStatus) => {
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
            amountPaid: status === 'completed' && (t.paid || canCollectPayment) ? netAmount : t.amountPaid,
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
};

  return {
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
  };
}
