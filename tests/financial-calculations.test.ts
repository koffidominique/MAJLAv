import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { buildReceiptMessage, calculateCashReport, calculatePayroll } from '../src/utils/p1.ts';
import { ticketNetAmount } from '../src/lib/p2.ts';
import type { CashSession, Expense, PayrollEntry, Station, WashTicket, Washer } from '../src/types.ts';

const station: Station = {
  id: 'st_1',
  ownerId: 'usr_1',
  name: 'LavePro Cocody',
  commune: 'Cocody',
  city: 'Abidjan',
  phone: '0700000000',
  openingHours: '07h-20h',
  managerName: 'Kouadio',
  managerPhone: '0700000001',
  commissionRate: 20,
  createdAt: '2026-12-20T07:00:00.000Z',
};

function ticket(overrides: Partial<WashTicket>): WashTicket {
  return {
    id: 'tkt_1',
    ticketNumber: 'T-001',
    stationId: 'st_1',
    plateNumber: '1234 AB 01',
    clientName: 'Client',
    clientPhone: '0700000002',
    vehicleType: 'berline',
    formulaId: 'complet',
    formulaName: 'Lavage complet',
    price: 5000,
    paymentMethod: 'cash',
    paid: true,
    status: 'completed',
    washerIds: ['wsh_1', 'wsh_2'],
    estimatedMinutes: 35,
    createdAt: '2026-12-20T09:00:00.000Z',
    completedAt: '2026-12-20T09:30:00.000Z',
    ...overrides,
  };
}

test('calculateCashReport: subtracts discounts, excludes cancelled tickets, and deducts expenses/advances/payroll', () => {
  const session: CashSession = {
    id: 'cash_1',
    stationId: 'st_1',
    openedAt: '2026-12-20T08:00:00.000Z',
    closedAt: '2026-12-20T18:00:00.000Z',
    openingFloat: 10000,
    actualByMethod: { cash: 16500 },
    status: 'open',
    createdAt: '2026-12-20T08:00:00.000Z',
  };
  const tickets: WashTicket[] = [
    ticket({ id: 'tkt_1', price: 5000, discountAmount: 1000, paid: true }), // net 4000
    ticket({ id: 'tkt_2', price: 3000, discountAmount: 500, paid: true }),  // net 2500
    ticket({ id: 'tkt_3', price: 4000, status: 'cancelled', paid: true }),  // excluded
    ticket({ id: 'tkt_4', price: 6000, paid: false }),                      // excluded
  ];
  const expenses: Expense[] = [
    {
      id: 'exp_1',
      stationId: 'st_1',
      category: 'water',
      label: 'Eau',
      amount: 1000,
      paymentMethod: 'cash',
      expenseDate: '2026-12-20T10:00:00.000Z',
      createdAt: '2026-12-20T10:00:00.000Z',
    },
    {
      id: 'exp_2',
      stationId: 'st_1',
      category: 'washer_advance',
      label: 'Avance Kouassi',
      amount: 500,
      paymentMethod: 'cash',
      washerId: 'wsh_1',
      expenseDate: '2026-12-20T11:00:00.000Z',
      createdAt: '2026-12-20T11:00:00.000Z',
    },
  ];
  const payrollEntries: PayrollEntry[] = [
    {
      id: 'pay_1',
      stationId: 'st_1',
      washerId: 'wsh_1',
      periodStart: '2026-12-01T00:00:00.000Z',
      periodEnd: '2026-12-20T00:00:00.000Z',
      grossCommission: 2000,
      advanceAmount: 500,
      netPay: 1500,
      status: 'paid',
      paidAt: '2026-12-20T15:00:00.000Z',
      createdAt: '2026-12-20T15:00:00.000Z',
    },
  ];

  const report = calculateCashReport(session, tickets, expenses, payrollEntries);
  assert.equal(report.theoreticalByMethod.cash, 6500);
  assert.equal(report.expectedByMethod.cash, 16500);
  assert.equal(report.differenceByMethod.cash, 0);
  assert.equal(report.operatingExpenses, 1000);
  assert.equal(report.advances, 500);
  assert.equal(report.paidPayroll, 1500);
  assert.equal(report.netReal, 3500);
});

test('calculatePayroll: shares commission on net amount across washers and deducts advances', () => {
  const washer: Washer = {
    id: 'wsh_1',
    stationId: 'st_1',
    fullName: 'Kouassi',
    phone: '0700000010',
    specialty: 'Complet',
    status: 'disponible',
    commissionPercent: 20,
    washesToday: 0,
    earnedToday: 0,
    hiredAt: '2026-01-01T00:00:00.000Z',
  };
  const tickets: WashTicket[] = [
    ticket({ id: 'tkt_1', price: 5000, discountAmount: 1000, washerIds: ['wsh_1', 'wsh_2'], paid: true }), // net 4000 -> 20% = 800 -> /2 = 400
  ];
  const expenses: Expense[] = [
    {
      id: 'exp_1',
      stationId: 'st_1',
      category: 'washer_advance',
      label: 'Avance',
      amount: 150,
      paymentMethod: 'cash',
      washerId: 'wsh_1',
      expenseDate: '2026-12-20T11:00:00.000Z',
      createdAt: '2026-12-20T11:00:00.000Z',
    },
  ];
  const payroll = calculatePayroll(washer, tickets, expenses, '2026-12-20T00:00:00.000Z', '2026-12-20T23:59:59.000Z');
  assert.equal(payroll.grossCommission, 400);
  assert.equal(payroll.advanceAmount, 150);
  assert.equal(payroll.netPay, 250);
});

test('buildReceiptMessage & ticketNetAmount: display discount and clamp safely', () => {
  const discounted = ticket({ price: 5000, discountAmount: 1000, paid: true });
  assert.equal(ticketNetAmount(discounted), 4000);
  assert.equal(ticketNetAmount(ticket({ price: 3000, discountAmount: 9000 })), 0);

  const msg = buildReceiptMessage(discounted, station);
  assert.ok(msg.includes('Sous-total'));
  assert.ok(msg.includes('Remise'));
  assert.ok(msg.includes('Montant net'));
  assert.ok(msg.includes('4'));
});
