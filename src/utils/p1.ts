import { PAYMENT_METHODS, VEHICLE_TYPES, WASH_FORMULAS } from '../constants';
import { resolvePermissions } from '../lib/permissions';
import { applyReadyMessageTemplate, resolveStationBranding } from '../lib/branding';
import { ticketNetAmount } from '../lib/p2';
import { getTicketBalanceDue, getTicketLineItems, toIntegerFcfa } from '../lib/pricingEngine';
import type {
  CashSession,
  Expense,
  ManagerInvite,
  ManagerPermissions,
  PayrollEntry,
  PaymentMethod,
  Station,
  StationFormulaPricing,
  StationPricing,
  UserAccount,
  VehicleType,
  WashFormulaId,
  WashTicket,
  Washer,
} from '../types';

export const ALL_PERMISSIONS: Required<ManagerPermissions> = {
  canDeleteTickets: true,
  canViewProfit: true,
  canManagePricing: true,
  canCloseCash: true,
  canManageTeam: true,
  canAccessCash: true,
  canCollectPayments: true,
  canApplyDiscounts: true,
};

export const NO_PERMISSIONS: Required<ManagerPermissions> = {
  canDeleteTickets: false,
  canViewProfit: false,
  canManagePricing: false,
  canCloseCash: false,
  canManageTeam: false,
  canAccessCash: false,
  canCollectPayments: false,
  canApplyDiscounts: false,
};

export function defaultStationPricing(): StationPricing {
  const formulas = WASH_FORMULAS.map((formula) => ({
    formulaId: formula.id,
    category: formula.id === 'premium'
      ? 'Detailing'
      : formula.id === 'interieur'
        ? 'Intérieur'
        : formula.id === 'moteur'
          ? 'Moteur'
          : 'Lavage',
    name: formula.name,
    description: formula.description,
    basePrice: formula.basePrice,
    estimatedMinutes: formula.estimatedMinutes,
    enabled: true,
    vehiclePrices: Object.fromEntries(
      VEHICLE_TYPES.map((vehicle) => [
        vehicle.id,
        Math.max(500, Math.round((formula.basePrice * vehicle.multiplier) / 100) * 100),
      ])
    ) as StationFormulaPricing['vehiclePrices'],
  }));
  return { formulas, categories: [...new Set(formulas.map((formula) => formula.category))] };
}

/** Existing stations keep their old prices until a station edits its tariff. */
export function getStationPricing(station?: Station | null): StationPricing {
  // An explicitly empty catalog is a valid CRUD result; only a missing pricing
  // payload falls back to the five original formulas.
  if (!station?.pricing?.formulas) return defaultStationPricing();
  return station.pricing;
}

export function getFormulaPrice(
  station: Station | undefined,
  formulaId: WashFormulaId,
  vehicleType: VehicleType
): number {
  const pricing = getStationPricing(station);
  const formula = pricing.formulas.find((item) => item.formulaId === formulaId);
  if (!formula || !formula.enabled) return 0;
  const explicit = formula.vehiclePrices?.[vehicleType];
  if (typeof explicit === 'number') return Math.max(0, Math.round(explicit));
  const vehicle = VEHICLE_TYPES.find((item) => item.id === vehicleType) ?? VEHICLE_TYPES[1]!;
  return Math.max(500, Math.round((formula.basePrice * vehicle.multiplier) / 100) * 100);
}

export function getFormulaDetails(station: Station | undefined, formulaId: WashFormulaId) {
  const defaults = defaultStationPricing();
  return (
    getStationPricing(station).formulas.find((item) => item.formulaId === formulaId) ??
    defaults.formulas.find((item) => item.formulaId === formulaId) ??
    defaults.formulas[1]
  );
}

export function getUserPermissions(user: UserAccount | null): ManagerPermissions {
  const permissions = resolvePermissions(user);
  return {
    canDeleteTickets: permissions.canDeleteTickets,
    canViewProfit: permissions.canViewProfit,
    canManagePricing: permissions.canManagePricing,
    canCloseCash: permissions.canCloseCash,
    canManageTeam: permissions.canManageTeam,
    canAccessCash: permissions.canAccessCash,
    canCollectPayments: permissions.canCollectPayment,
    canApplyDiscounts: permissions.canApplyDiscounts,
  };
}

export function canManageTickets(user: UserAccount | null): boolean {
  return resolvePermissions(user).canManageTickets;
}

/** Missing expiration belongs to legacy offline invitations; invalid dates fail closed. */
export function isManagerInviteExpired(
  invite: Pick<ManagerInvite, 'expiresAt'> | null | undefined,
  now = Date.now()
): boolean {
  if (!invite?.expiresAt) return false;
  const expiresAt = Date.parse(invite.expiresAt);
  return !Number.isFinite(expiresAt) || expiresAt <= now;
}

function inPeriod(iso: string, start: string, end?: string): boolean {
  const time = new Date(iso).getTime();
  const startTime = new Date(start).getTime();
  const endTime = end ? new Date(end).getTime() : Number.POSITIVE_INFINITY;
  return Number.isFinite(time) && time >= startTime && time <= endTime;
}

export interface CashReport {
  theoreticalByMethod: Record<PaymentMethod, number>;
  actualByMethod: Record<PaymentMethod, number>;
  expectedByMethod: Record<PaymentMethod, number>;
  differenceByMethod: Record<PaymentMethod, number>;
  theoreticalTotal: number;
  actualTotal: number;
  expectedTotal: number;
  differenceTotal: number;
  operatingExpenses: number;
  advances: number;
  paidPayroll: number;
  netReal: number;
}

/**
 * Z closes the till, not the P&L. The cash difference compares counted money
 * with expected money; netReal is calculated from revenue and expenses.
 */
export function calculateCashReport(
  session: CashSession,
  tickets: WashTicket[],
  expenses: Expense[],
  payrollEntries: PayrollEntry[] = []
): CashReport {
  const end = session.closedAt ?? new Date().toISOString();
  const paidTickets = tickets.filter(
    (ticket) =>
      ticket.paid &&
      ticket.status !== 'cancelled' &&
      inPeriod(ticket.createdAt, session.openedAt, end)
  );
  const periodExpenses = expenses.filter((expense) =>
    inPeriod(expense.expenseDate, session.openedAt, end)
  );
  const methods = PAYMENT_METHODS.map((method) => method.id);
  const theoreticalByMethod = Object.fromEntries(methods.map((method) => [method, 0])) as Record<
    PaymentMethod,
    number
  >;
  const actualByMethod = Object.fromEntries(methods.map((method) => [method, 0])) as Record<
    PaymentMethod,
    number
  >;
  const expectedByMethod = { ...theoreticalByMethod };
  const differenceByMethod = { ...theoreticalByMethod };

  for (const ticket of paidTickets) {
    theoreticalByMethod[ticket.paymentMethod] += ticketNetAmount(ticket);
  }
  for (const method of methods) {
    actualByMethod[method] = Math.max(0, Math.round(session.actualByMethod?.[method] ?? 0));
    // The opening float is physical cash and is therefore only counted in cash.
    expectedByMethod[method] =
      theoreticalByMethod[method] + (method === 'cash' ? session.openingFloat : 0);
    differenceByMethod[method] = actualByMethod[method] - expectedByMethod[method];
  }

  const operatingExpenses = periodExpenses
    .filter((expense) => expense.category !== 'washer_advance')
    .reduce((sum, expense) => sum + expense.amount, 0);
  const advances = periodExpenses
    .filter((expense) => expense.category === 'washer_advance')
    .reduce((sum, expense) => sum + expense.amount, 0);
  const paidPayroll = payrollEntries
    .filter(
      (entry) =>
        entry.stationId === session.stationId &&
        entry.status === 'paid' &&
        entry.paidAt &&
        inPeriod(entry.paidAt, session.openedAt, end)
    )
    .reduce((sum, entry) => sum + entry.netPay, 0);
  const theoreticalTotal = methods.reduce((sum, method) => sum + theoreticalByMethod[method], 0);
  const actualTotal = methods.reduce((sum, method) => sum + actualByMethod[method], 0);
  const expectedTotal = methods.reduce((sum, method) => sum + expectedByMethod[method], 0);

  return {
    theoreticalByMethod,
    actualByMethod,
    expectedByMethod,
    differenceByMethod,
    theoreticalTotal,
    actualTotal,
    expectedTotal,
    differenceTotal: actualTotal - expectedTotal,
    operatingExpenses,
    advances,
    paidPayroll,
    netReal: theoreticalTotal - operatingExpenses - advances - paidPayroll,
  };
}

export interface PayrollCalculation {
  grossCommission: number;
  advanceAmount: number;
  netPay: number;
}

export function calculatePayroll(
  washer: Washer,
  tickets: WashTicket[],
  expenses: Expense[],
  periodStart: string,
  periodEnd: string
): PayrollCalculation {
  const periodTickets = tickets.filter(
    (ticket) =>
      ticket.stationId === washer.stationId &&
      ticket.paid &&
      ticket.status !== 'cancelled' &&
      ticket.washerIds.includes(washer.id) &&
      inPeriod(ticket.completedAt || ticket.createdAt, periodStart, periodEnd)
  );
  const grossCommission =
    washer.payrollRule === 'fixed'
      ? Math.max(0, Math.round(washer.fixedMonthlySalary ?? 0))
      : periodTickets.reduce((sum, ticket) => {
          const shares = Math.max(1, ticket.washerIds.length);
          const netAmount = ticketNetAmount(ticket);
          return sum + Math.round((netAmount * washer.commissionPercent) / 100 / shares);
        }, 0);
  const advanceAmount = expenses
    .filter(
      (expense) =>
        expense.stationId === washer.stationId &&
        expense.category === 'washer_advance' &&
        expense.washerId === washer.id &&
        inPeriod(expense.expenseDate, periodStart, periodEnd)
    )
    .reduce((sum, expense) => sum + expense.amount, 0);
  return {
    grossCommission,
    advanceAmount,
    netPay: Math.max(0, grossCommission - advanceAmount),
  };
}

export function buildReceiptMessage(ticket: WashTicket, station: Station): string {
  const branding = resolveStationBranding(station);
  const displayName = station.name || branding.appName || 'LavePro CI';
  const netAmount = ticketNetAmount(ticket);
  const discount = Math.max(0, Math.round(ticket.discountAmount ?? 0));
  const lineItems = getTicketLineItems(ticket);
  const balanceDue = getTicketBalanceDue(ticket);
  const amountPaid = toIntegerFcfa(ticket.amountPaid);
  const lines = [
    `Reçu ${displayName} · ${ticket.ticketNumber}`,
  ];
  if (branding.address) lines.push(branding.address);
  const vehicleLabel =
    station.pricing?.vehicleCategories?.find((item) => item.id === ticket.vehicleType)?.label ??
    VEHICLE_TYPES.find((item) => item.id === ticket.vehicleType)?.label ??
    String(ticket.vehicleType).replace(/[_-]+/g, ' ');
  const vehicleParts = [ticket.plateNumber];
  if (vehicleLabel) vehicleParts.push(vehicleLabel);
  if (ticket.vehicleMeta?.brand || ticket.vehicleMeta?.model) {
    vehicleParts.push([ticket.vehicleMeta.brand, ticket.vehicleMeta.model].filter(Boolean).join(' '));
  }
  lines.push(`Véhicule : ${vehicleParts.join(' · ')}`);
  if (ticket.packageTier) {
    lines.push(`Forfait : ${ticket.packageName ?? ticket.formulaName} (${ticket.packageTier.toUpperCase()})`);
  } else {
    lines.push(`Formule : ${ticket.formulaName}`);
  }
  if (Array.isArray(ticket.serviceItems) && ticket.serviceItems.length > 0) {
    const included = lineItems.filter((item) => item.kind === 'included_service');
    const billed = lineItems.filter((item) => item.kind !== 'included_service');
    for (const item of billed) {
      const qtyPrefix = item.quantity > 1 ? `${item.quantity}x ` : '';
      const quoteSuffix = item.quoteApproved ? ' (devis approuvé)' : '';
      lines.push(`- ${qtyPrefix}${item.name}${quoteSuffix} : ${item.totalPrice.toLocaleString('fr-FR')} FCFA`);
    }
    if (included.length > 0) {
      lines.push(`Inclus : ${included.map((item) => item.name).join(', ')}`);
    }
  }
  if (discount > 0) {
    lines.push(`Sous-total : ${ticket.price.toLocaleString('fr-FR')} FCFA`);
    lines.push(`Remise : -${discount.toLocaleString('fr-FR')} FCFA`);
  }
  lines.push(`Montant net : ${netAmount.toLocaleString('fr-FR')} FCFA`);
  const isPartial = !ticket.paid && amountPaid > 0 && balanceDue > 0;
  if (isPartial) {
    lines.push(`Acompte versé : ${amountPaid.toLocaleString('fr-FR')} FCFA`);
    lines.push(`Reste à payer : ${balanceDue.toLocaleString('fr-FR')} FCFA`);
  }
  const paymentStatus = ticket.status === 'cancelled'
    ? 'annulé'
    : ticket.paid
      ? 'payé'
      : isPartial
        ? 'partiellement payé'
        : 'à régler';
  lines.push(`Paiement : ${PAYMENT_METHODS.find((method) => method.id === ticket.paymentMethod)?.label ?? ticket.paymentMethod} · ${paymentStatus}`);
  if (ticket.notes?.trim()) {
    lines.push(`Note : ${ticket.notes.trim()}`);
  }
  if (branding.wifiName) {
    lines.push(`WiFi client : ${branding.wifiName}${branding.wifiPassword ? ` (mot de passe : ${branding.wifiPassword})` : ''}`);
  }
  lines.push(branding.receiptFooterNote || 'Merci de votre confiance !');
  if (branding.googleMapsUrl) {
    lines.push(`Votre avis compte : ${branding.googleMapsUrl}`);
  }
  return lines.join('\n');
}

export function buildReadyMessage(ticket: WashTicket, station: Station): string {
  const branding = resolveStationBranding(station);
  return applyReadyMessageTemplate(branding.readyMessageTemplate, {
    plate: ticket.plateNumber,
    station: station.name || branding.appName || 'LavePro CI',
    ticket: ticket.ticketNumber,
    client: ticket.clientName || 'Client',
  });
}

export function whatsappLink(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, '');
  const base = digits ? `https://wa.me/${digits}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(message)}`;
}

export function payrollReceiptNumber(entry: PayrollEntry): string {
  return entry.receiptNumber || `PAIE-${entry.periodEnd.slice(0, 10).replace(/-/g, '')}-${entry.washerId.slice(-6).toUpperCase()}`;
}

export function managerInviteLink(inviteToken: string, origin?: string): string {
  const base = origin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  return `${base}/#/invite/${encodeURIComponent(inviteToken)}`;
}

export function managerInviteEmailLink(
  email: string,
  inviteToken: string,
  stationName: string,
  origin?: string
): string {
  const link = managerInviteLink(inviteToken, origin);
  const subject = encodeURIComponent(`Invitation ${stationName} · LavePro CI`);
  const body = encodeURIComponent(`Bonjour,\n\nVous êtes invité à rejoindre ${stationName} sur LavePro CI.\nOuvrez votre invitation : ${link}\n\nLavePro CI`);
  return `mailto:${encodeURIComponent(email)}?subject=${subject}&body=${body}`;
}
