import type { ERPDatabase, Station, WashTicket } from '../types';
import { ticketNetAmount } from '../lib/p2';

export type ReportPeriod = 'week' | 'month';
export interface PeriodBounds {
  from: string;
  to: string;
}

export interface PeriodTotals {
  revenue: number;
  operatingExpenses: number;
  advances: number;
  paidPayroll: number;
  net: number;
  tickets: number;
}

function asUtcDate(value: string | Date): Date {
  if (value instanceof Date) return new Date(value.getTime());
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(`${value}T00:00:00.000Z`);
  return new Date(value);
}

function day(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function addDays(value: Date, amount: number): Date {
  const next = new Date(value.getTime());
  next.setUTCDate(next.getUTCDate() + amount);
  return next;
}

function validBounds(bounds: PeriodBounds): PeriodBounds {
  if (!bounds.from || !bounds.to || bounds.from > bounds.to) {
    throw new Error('La période demandée est invalide.');
  }
  return bounds;
}

/** UTC date-only bounds keep imports and comparisons deterministic across devices. */
export function periodBounds(period: ReportPeriod, reference: string | Date = new Date()): PeriodBounds {
  const date = asUtcDate(reference);
  if (Number.isNaN(date.getTime())) throw new Error('Date de rapport invalide.');
  if (period === 'month') {
    const from = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
    const to = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));
    return { from: day(from), to: day(to) };
  }
  const weekday = date.getUTCDay();
  const from = addDays(date, -((weekday + 6) % 7));
  const to = addDays(from, 6);
  return { from: day(from), to: day(to) };
}

/** Previous period has the same number of days as the selected period. */
export function previousPeriodBounds(bounds: PeriodBounds): PeriodBounds {
  const valid = validBounds(bounds);
  const from = asUtcDate(valid.from);
  const to = asUtcDate(valid.to);
  const duration = Math.round((to.getTime() - from.getTime()) / 86_400_000) + 1;
  const previousTo = addDays(from, -1);
  const previousFrom = addDays(previousTo, -(duration - 1));
  return { from: day(previousFrom), to: day(previousTo) };
}

export function inPeriod(value: string, bounds: PeriodBounds): boolean {
  const date = String(value || '').slice(0, 10);
  return Boolean(date) && date >= bounds.from && date <= bounds.to;
}

export const netTicketAmount = ticketNetAmount;

function paidTickets(db: ERPDatabase, stationIds: Set<string>, bounds: PeriodBounds): WashTicket[] {
  return db.tickets.filter((ticket) =>
    stationIds.has(ticket.stationId) &&
    ticket.paid &&
    ticket.status !== 'cancelled' &&
    inPeriod(ticket.completedAt || ticket.createdAt, bounds)
  );
}

function totals(db: ERPDatabase, stationIds: Set<string>, bounds: PeriodBounds): PeriodTotals {
  const tickets = paidTickets(db, stationIds, bounds);
  const revenue = tickets.reduce((sum, ticket) => sum + netTicketAmount(ticket), 0);
  const expenses = db.expenses.filter((expense) =>
    stationIds.has(expense.stationId) && inPeriod(expense.expenseDate, bounds)
  );
  const operatingExpenses = expenses
    .filter((expense) => expense.category !== 'washer_advance')
    .reduce((sum, expense) => sum + expense.amount, 0);
  const advances = expenses
    .filter((expense) => expense.category === 'washer_advance')
    .reduce((sum, expense) => sum + expense.amount, 0);
  const paidPayroll = db.payrollEntries
    .filter((entry) =>
      stationIds.has(entry.stationId) &&
      entry.status === 'paid' &&
      Boolean(entry.paidAt) &&
      inPeriod(entry.paidAt!, bounds)
    )
    .reduce((sum, entry) => sum + entry.netPay, 0);
  return {
    revenue,
    operatingExpenses,
    advances,
    paidPayroll,
    net: revenue - operatingExpenses - advances - paidPayroll,
    tickets: tickets.length,
  };
}

function previousCalendarMonthBounds(bounds: PeriodBounds): PeriodBounds {
  const from = asUtcDate(bounds.from);
  const previousFrom = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() - 1, 1));
  const previousTo = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 0));
  return { from: day(previousFrom), to: day(previousTo) };
}

function isCalendarMonth(bounds: PeriodBounds): boolean {
  const from = asUtcDate(bounds.from);
  const expectedFrom = day(new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1)));
  const expectedTo = day(new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 0)));
  return bounds.from === expectedFrom && bounds.to === expectedTo;
}

export function buildPeriodComparison(
  db: ERPDatabase,
  stations: Station[],
  bounds: PeriodBounds,
  period?: ReportPeriod
): { current: PeriodTotals; previous: PeriodTotals; previousBounds: PeriodBounds } {
  const valid = validBounds(bounds);
  const stationIds = new Set(stations.map((station) => station.id));
  const useCalendarMonth = period === 'month' || (!period && isCalendarMonth(valid));
  const previousBounds = useCalendarMonth ? previousCalendarMonthBounds(valid) : previousPeriodBounds(valid);
  return {
    current: totals(db, stationIds, valid),
    previous: totals(db, stationIds, previousBounds),
    previousBounds,
  };
}

export interface BayProfitabilityRow {
  bayId: string;
  bay: string;
  tickets: number;
  revenue: number;
  commissions: number;
  contribution: number;
}

/**
 * Expenses have no bay_id in the real schema. This report therefore shows
 * contribution before station-level expenses, advances and fixed salaries; it
 * never invents an allocation.
 */
export function buildBayProfitabilityRows(
  db: ERPDatabase,
  stationId: string,
  bounds: PeriodBounds
): BayProfitabilityRow[] {
  const valid = validBounds(bounds);
  const tickets = paidTickets(db, new Set([stationId]), valid);
  const washers = new Map(db.washers.map((washer) => [washer.id, washer]));
  const rows = new Map<string, BayProfitabilityRow>();
  const ensure = (bayId: string, bay: string): BayProfitabilityRow => {
    const existing = rows.get(bayId);
    if (existing) return existing;
    const row = { bayId, bay, tickets: 0, revenue: 0, commissions: 0, contribution: 0 };
    rows.set(bayId, row);
    return row;
  };

  db.bays
    .filter((bay) => bay.stationId === stationId)
    .forEach((bay) => ensure(bay.id, bay.name));

  for (const ticket of tickets) {
    const bay = db.bays.find((item) => item.id === ticket.bayId && item.stationId === stationId);
    const row = ensure(ticket.bayId || 'unassigned', bay?.name ?? 'Non affectée');
    const amount = netTicketAmount(ticket);
    row.tickets += 1;
    row.revenue += amount;
    const shares = Math.max(1, ticket.washerIds.length);
    row.commissions += ticket.washerIds.reduce((sum, washerId) => {
      const washer = washers.get(washerId);
      if (!washer || washer.payrollRule === 'fixed') return sum;
      return sum + Math.round((amount * washer.commissionPercent) / 100 / shares);
    }, 0);
  }

  return [...rows.values()]
    .map((row) => ({ ...row, contribution: row.revenue - row.commissions }))
    .sort((a, b) => b.contribution - a.contribution);
}

export interface ConsolidatedStationRow {
  stationId: string;
  station: string;
  tickets: number;
  revenue: number;
  expenses: number;
  paidPayroll: number;
  net: number;
}

export function buildConsolidatedStationRows(
  db: ERPDatabase,
  stations: Station[],
  bounds: PeriodBounds
): ConsolidatedStationRow[] {
  const valid = validBounds(bounds);
  return stations.map((station) => {
    const stationIds = new Set([station.id]);
    const current = totals(db, stationIds, valid);
    return {
      stationId: station.id,
      station: station.name,
      tickets: current.tickets,
      revenue: current.revenue,
      expenses: current.operatingExpenses + current.advances,
      paidPayroll: current.paidPayroll,
      net: current.net,
    };
  }).sort((a, b) => b.revenue - a.revenue);
}
