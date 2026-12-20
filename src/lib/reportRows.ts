import type {
  ERPDatabase,
  FleetAccount,
  FleetInvoice,
  Station,
  WashTicket,
  Washer,
} from '../types';
import { formatXof, ticketNetAmount } from './p2';
import { getPaymentLabel } from '../utils/format';

export type ReportRow = Record<string, string | number>;

function inRange(dateValue: string, from?: string, to?: string): boolean {
  const day = String(dateValue || '').slice(0, 10);
  return (!from || day >= from) && (!to || day <= to);
}

export function buildCashRows(db: ERPDatabase, stationId: string, from?: string, to?: string): ReportRow[] {
  const rows: ReportRow[] = [];
  db.tickets
    .filter((ticket) => ticket.stationId === stationId && ticket.paid && ticket.status !== 'cancelled')
    .filter((ticket) => inRange(ticket.completedAt || ticket.createdAt, from, to))
    .forEach((ticket) => {
      rows.push({
        Date: (ticket.completedAt || ticket.createdAt).slice(0, 10),
        Type: 'Encaissement ticket',
        Référence: ticket.ticketNumber,
        Plaque: ticket.plateNumber,
        Paiement: getPaymentLabel(ticket.paymentMethod),
        Montant: ticketNetAmount(ticket),
      });
    });
  db.expenses
    .filter((expense) => expense.stationId === stationId)
    .filter((expense) => inRange(expense.expenseDate, from, to))
    .forEach((expense) => {
      rows.push({
        Date: expense.expenseDate,
        Type: 'Dépense',
        Référence: expense.label,
        Plaque: '—',
        Paiement: getPaymentLabel(expense.paymentMethod),
        Montant: -Math.abs(expense.amount),
      });
    });
  return rows.sort((a, b) => String(a.Date).localeCompare(String(b.Date)));
}

export function buildWasherRows(db: ERPDatabase, stationId: string, from?: string, to?: string): ReportRow[] {
  const tickets = db.tickets.filter(
    (ticket) =>
      ticket.stationId === stationId &&
      ticket.paid &&
      ticket.status !== 'cancelled' &&
      inRange(ticket.completedAt || ticket.createdAt, from, to)
  );
  return db.washers
    .filter((washer) => washer.stationId === stationId)
    .map((washer) => {
      const assigned = tickets.filter((ticket) => ticket.washerIds.includes(washer.id));
      const attributedRevenue = assigned.reduce((sum, ticket) => {
        const shares = Math.max(1, ticket.washerIds.length);
        return sum + Math.round(ticketNetAmount(ticket) / shares);
      }, 0);
      const commission =
        washer.payrollRule === 'fixed'
          ? 0
          : assigned.reduce((sum, ticket) => {
              const shares = Math.max(1, ticket.washerIds.length);
              return sum + Math.round((ticketNetAmount(ticket) * washer.commissionPercent) / 100 / shares);
            }, 0);
      return {
        Laveur: washer.fullName,
        Lavages: assigned.length,
        'CA attribué': attributedRevenue,
        Commission: commission,
      };
    })
    .sort((a, b) => Number(b.Lavages) - Number(a.Lavages));
}

export function buildStationRevenueRows(
  db: ERPDatabase,
  stations: Station[],
  from?: string,
  to?: string
): ReportRow[] {
  return stations.map((station) => {
    const tickets = db.tickets.filter(
      (ticket) =>
        ticket.stationId === station.id &&
        ticket.paid &&
        ticket.status !== 'cancelled' &&
        inRange(ticket.completedAt || ticket.createdAt, from, to)
    );
    return {
      Station: station.name,
      Commune: station.commune,
      Tickets: tickets.length,
      'CA encaissé': tickets.reduce((sum, ticket) => sum + ticketNetAmount(ticket), 0),
      'Ticket moyen': tickets.length ? Math.round(tickets.reduce((sum, ticket) => sum + ticketNetAmount(ticket), 0) / tickets.length) : 0,
    };
  });
}

export function buildFleetStatementRows(
  account: FleetAccount,
  invoice: FleetInvoice,
  tickets: WashTicket[],
  washers: Washer[]
): ReportRow[] {
  const selected = tickets.filter((ticket) => invoice.ticketIds.includes(ticket.id));
  return [
    { Date: invoice.periodStart, Description: 'Abonnement flotte mensuel', Plaque: '—', Montant: account.monthlyAmount },
    ...selected.map((ticket) => ({
      Date: (ticket.completedAt || ticket.createdAt).slice(0, 10),
      Description: `${ticket.ticketNumber} · ${ticket.formulaName}${ticket.washerIds.length ? ` · ${washers.find((washer) => washer.id === ticket.washerIds[0])?.fullName || ''}` : ''}`,
      Plaque: ticket.plateNumber,
      Montant: ticketNetAmount(ticket),
    })),
    { Date: invoice.dueDate, Description: 'TOTAL DE LA FACTURE', Plaque: invoice.invoiceNumber, Montant: invoice.amount },
  ];
}

export function reportTotal(rows: ReportRow[], key = 'Montant'): number {
  return rows.reduce((sum, row) => sum + Number(row[key] || 0), 0);
}

export function money(value: number): string {
  return formatXof(value);
}
