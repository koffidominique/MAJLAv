import type {
  AuditEntry,
  ERPDatabase,
  FleetAccount,
  FleetInvoice,
  Station,
  SupportTicket,
  UserAccount,
  WashTicket,
} from '../types';
import { PLANS } from '../constants';
import { getStockOrderSuggestion, isStockAtOrBelowThreshold } from './stockReorder';

function normalizePlateKey(plate: string): string {
  return plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export const READY_LATE_MINUTES = 30;
const RECENT_EVENT_WINDOW_MS = 24 * 60 * 60 * 1000;
const CASH_DIFFERENCE_ALERT = 5000;

function isRecentEvent(iso: string | undefined, nowMs: number, windowMs = RECENT_EVENT_WINDOW_MS): boolean {
  if (!iso) return false;
  const timestamp = Date.parse(iso);
  return Number.isFinite(timestamp) && nowMs - timestamp >= 0 && nowMs - timestamp <= windowMs;
}

export function formatXof(amount: number): string {
  return `${new Intl.NumberFormat('fr-CI').format(Math.round(amount || 0))} FCFA`;
}

export function monthBounds(reference: string | Date = new Date()): { start: string; end: string; label: string } {
  const date = typeof reference === 'string' ? new Date(`${reference.slice(0, 7)}-01T12:00:00`) : reference;
  const year = date.getFullYear();
  const month = date.getMonth();
  const start = new Date(year, month, 1, 12);
  const end = new Date(year, month + 1, 0, 12);
  const iso = (value: Date) => {
    const offset = value.getTimezoneOffset();
    return new Date(value.getTime() - offset * 60_000).toISOString().slice(0, 10);
  };
  return {
    start: iso(start),
    end: iso(end),
    label: new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(start),
  };
}

export function ticketNetAmount(ticket: WashTicket): number {
  return Math.max(0, Math.round(ticket.price || 0) - Math.round(ticket.discountAmount || 0));
}

export function fleetTicketsForPeriod(
  account: FleetAccount,
  tickets: WashTicket[],
  invoices: FleetInvoice[],
  reference: string | Date
): WashTicket[] {
  const bounds = monthBounds(reference);
  const plates = new Set(account.plateNumbers.map(normalizePlateKey));
  const alreadyInvoiced = new Set(
    invoices
      .filter((invoice) => invoice.fleetAccountId === account.id && invoice.status !== 'draft')
      .flatMap((invoice) => invoice.ticketIds)
  );
  return tickets.filter((ticket) => {
    const date = String(ticket.completedAt || ticket.createdAt || '').slice(0, 10);
    return (
      ticket.stationId === account.stationId &&
      ticket.status === 'completed' &&
      plates.has(normalizePlateKey(ticket.plateNumber)) &&
      date >= bounds.start &&
      date <= bounds.end &&
      !alreadyInvoiced.has(ticket.id)
    );
  });
}

export function createFleetInvoice(
  account: FleetAccount,
  tickets: WashTicket[],
  invoices: FleetInvoice[],
  reference: string | Date,
  now = new Date()
): FleetInvoice {
  const bounds = monthBounds(reference);
  const selected = fleetTicketsForPeriod(account, tickets, invoices, reference);
  const washTotal = selected.reduce((sum, ticket) => sum + ticketNetAmount(ticket), 0);
  return {
    id: `fleet_inv_${now.getTime()}_${Math.random().toString(36).slice(2, 7)}`,
    fleetAccountId: account.id,
    stationId: account.stationId,
    invoiceNumber: `FLT-${bounds.start.slice(0, 7).replace('-', '')}-${String(invoices.length + 1).padStart(4, '0')}`,
    periodStart: bounds.start,
    periodEnd: bounds.end,
    dueDate: bounds.end,
    amount: Math.max(0, Math.round(account.monthlyAmount) + washTotal),
    status: 'issued',
    ticketIds: selected.map((ticket) => ticket.id),
    issuedAt: now.toISOString(),
    createdAt: now.toISOString(),
  };
}

export interface AppNotification {
  id: string;
  kind: 'stock' | 'trial' | 'ready' | 'assignment' | 'support' | 'fleet' | 'cash' | 'cancellation' | 'subscription';
  severity: 'info' | 'warning' | 'danger';
  title: string;
  message: string;
  createdAt: string;
  tab: string;
}

function supportNeedsReply(ticket: SupportTicket): boolean {
  const messages = [...ticket.messages].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
  const last = messages[messages.length - 1];
  return Boolean(last && last.senderRole === 'super_admin' && ticket.status !== 'resolved');
}

export function buildNotifications(
  db: ERPDatabase,
  station: Station,
  user: UserAccount,
  now = new Date()
): AppNotification[] {
  const notifications: AppNotification[] = [];
  const nowMs = now.getTime();
  const stationTickets = db.tickets.filter((ticket) => ticket.stationId === station.id);

  db.inventory
    .filter((item) => item.stationId === station.id && isStockAtOrBelowThreshold(item))
    .forEach((item) => {
      const suggestion = getStockOrderSuggestion(item);
      const supplier = item.supplierName?.trim() || 'Fournisseur non renseigné';
      const contact = [item.supplierPhone?.trim(), item.supplierEmail?.trim()]
        .filter(Boolean)
        .join(' · ');
      const reorder = suggestion
        ? ` Commande suggérée : ${suggestion.quantity} ${item.unit} (${formatXof(suggestion.estimatedCost)}).`
        : '';
      notifications.push({
        id: `stock:${item.id}`,
        kind: 'stock',
        severity: item.quantity === 0 ? 'danger' : 'warning',
        title: item.quantity === 0 ? 'Stock épuisé' : 'Stock sous le seuil',
        message: `${item.name} · ${item.quantity} ${item.unit} restant${item.quantity > 1 ? 's' : ''} (seuil ${item.minThreshold}).${reorder} Fournisseur : ${supplier}${contact ? ` (${contact})` : ''}.`,
        createdAt: item.updatedAt || now.toISOString(),
        tab: 'finance',
      });
    });

  if (user.trialEndsAt && user.plan === 'free_trial') {
    const daysLeft = Math.ceil((new Date(user.trialEndsAt).getTime() - nowMs) / 86_400_000);
    if (daysLeft >= 0 && daysLeft <= 2) {
      notifications.push({
        id: `trial:${user.id}:${user.trialEndsAt}`,
        kind: 'trial',
        severity: daysLeft === 0 ? 'danger' : 'warning',
        title: daysLeft === 0 ? 'Fin d’essai aujourd’hui' : `Fin d’essai dans J-${daysLeft}`,
        message: 'Choisissez une offre avant la fin de la période d’essai.',
        createdAt: now.toISOString(),
        tab: 'subscription',
      });
    }
  }

  stationTickets
    .filter((ticket) => ticket.status === 'ready')
    .forEach((ticket) => {
      const readyAt = ticket.readyAt || ticket.updatedAt || ticket.createdAt;
      const lateMinutes = Math.floor((nowMs - new Date(readyAt).getTime()) / 60_000);
      if (lateMinutes >= READY_LATE_MINUTES) {
        notifications.push({
          id: `ready:${ticket.id}:${readyAt}`,
          kind: 'ready',
          severity: 'warning',
          title: 'Ticket prêt en retard',
          message: `${ticket.ticketNumber} · ${ticket.plateNumber} attend le client depuis ${lateMinutes} min.`,
          createdAt: readyAt,
          tab: 'tickets',
        });
      }
    });

  const stationBays = db.bays ?? [];
  const stationWashers = db.washers ?? [];
  stationTickets
    .filter((ticket) => ticket.status === 'washing' && isRecentEvent(ticket.startedAt || ticket.createdAt, nowMs))
    .forEach((ticket) => {
      const assignedAt = ticket.startedAt || ticket.createdAt;
      const bayName = ticket.bayId
        ? stationBays.find((bay) => bay.id === ticket.bayId)?.name ?? 'Baie assignée'
        : 'Baie assignée';
      const washerNames = (ticket.washerIds ?? [])
        .map((id) => stationWashers.find((washer) => washer.id === id)?.fullName.split(' ')[0])
        .filter((name): name is string => Boolean(name))
        .join(', ');
      notifications.push({
        id: `assignment:${ticket.id}:${assignedAt}`,
        kind: 'assignment',
        severity: 'info',
        title: 'Véhicule affecté en lavage',
        message: `${ticket.ticketNumber} · ${ticket.plateNumber} → ${bayName}${washerNames ? ` · Laveur : ${washerNames}` : ''}.`,
        createdAt: assignedAt,
        tab: 'bays',
      });
    });

  db.supportTickets
    .filter((ticket) => ticket.userId === user.id && supportNeedsReply(ticket))
    .forEach((ticket) => {
      const last = [...ticket.messages].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )[0];
      notifications.push({
        id: `support:${ticket.id}:${last?.id}`,
        kind: 'support',
        severity: 'info',
        title: 'Réponse du support',
        message: `${ticket.subject} · ${last?.body.slice(0, 100) || 'Nouvelle réponse à consulter'}.`,
        createdAt: last?.createdAt || now.toISOString(),
        tab: 'support',
      });
    });

  db.fleetInvoices
    .filter((invoice) => {
      if (invoice.stationId !== station.id || invoice.status === 'paid' || invoice.status === 'draft') return false;
      return new Date(`${invoice.dueDate}T23:59:59`).getTime() < nowMs;
    })
    .forEach((invoice) => {
      const account = db.fleetAccounts.find((item) => item.id === invoice.fleetAccountId);
      notifications.push({
        id: `fleet:${invoice.id}`,
        kind: 'fleet',
        severity: 'danger',
        title: 'Facture flotte en retard',
        message: `${account?.name || 'Société'} · ${invoice.invoiceNumber} · ${formatXof(invoice.amount)}.`,
        createdAt: invoice.dueDate,
        tab: 'fleets',
      });
    });

  db.cashSessions
    .filter((session) => session.stationId === station.id
      && session.status === 'closed'
      && typeof session.difference === 'number'
      && session.difference !== 0
      && isRecentEvent(session.closedAt ?? session.updatedAt ?? session.openedAt, nowMs))
    .forEach((session) => {
      const difference = session.difference as number;
      notifications.push({
        id: `cash:${session.id}:${session.closedAt ?? session.updatedAt ?? session.openedAt}`,
        kind: 'cash',
        severity: Math.abs(difference) >= CASH_DIFFERENCE_ALERT ? 'danger' : 'warning',
        title: 'Écart de caisse',
        message: `Clôture de caisse · écart de ${formatXof(Math.abs(difference))} (${difference > 0 ? 'excédent' : 'manquant'}).`,
        createdAt: session.closedAt ?? session.updatedAt ?? session.openedAt,
        tab: 'finance',
      });
    });

  db.tickets
    .filter((ticket) => ticket.stationId === station.id
      && ticket.status === 'cancelled'
      && isRecentEvent(ticket.cancelledAt, nowMs))
    .forEach((ticket) => {
      notifications.push({
        id: `cancel:${ticket.id}:${ticket.cancelledAt}`,
        kind: 'cancellation',
        severity: 'warning',
        title: 'Ticket annulé',
        message: `${ticket.ticketNumber} · ${ticket.plateNumber}${ticket.cancelReason ? ` · ${ticket.cancelReason}` : ''}.`,
        createdAt: ticket.cancelledAt as string,
        tab: 'tickets',
      });
    });

  db.subscriptionRequests
    .filter((request) => request.status === 'pending' && request.userId === user.id)
    .forEach((request) => {
      notifications.push({
        id: `subscription:${request.id}`,
        kind: 'subscription',
        severity: 'info',
        title: 'Demande d’abonnement en attente',
        message: `${PLANS[request.requestedPlan]?.name ?? request.requestedPlan} · ${formatXof(request.amount)} · ${request.paymentMethod}.`,
        createdAt: request.createdAt,
        tab: 'subscription',
      });
    });

  return notifications.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function createAuditEntry(
  input: Omit<AuditEntry, 'id' | 'createdAt'>
): AuditEntry {
  const now = new Date().toISOString();
  return {
    ...input,
    id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: now,
  };
}

export function ticketQrPayload(ticket: WashTicket): string {
  return `LAVEPRO:TICKET:${ticket.id}`;
}

export function parseScannerValue(value: string): { kind: 'ticket' | 'plate'; value: string } | null {
  const raw = value.trim();
  const match = raw.match(/^LAVEPRO:(TICKET|PLATE):(.+)$/i);
  if (match) return { kind: match[1]!.toLowerCase() === 'ticket' ? 'ticket' : 'plate', value: match[2]!.trim() };
  if (/^CI[- ]?\d{4}/i.test(raw) || /\d{3,}/.test(raw)) return { kind: 'plate', value: raw };
  return null;
}

export function findScannedTicket(
  tickets: WashTicket[],
  value: string,
  kind: 'ticket' | 'plate'
): WashTicket | undefined {
  if (kind === 'ticket') {
    return tickets.find(
      (ticket) => ticket.id === value || ticket.ticketNumber.toLowerCase() === value.toLowerCase()
    );
  }
  const plate = normalizePlateKey(value);
  return tickets.find((ticket) => normalizePlateKey(ticket.plateNumber) === plate);
}
