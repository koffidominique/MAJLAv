import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  buildBayProfitabilityRows,
  buildConsolidatedStationRows,
  buildPeriodComparison,
  periodBounds,
  previousPeriodBounds,
} from '../src/utils/reports.ts';
import { INITIAL_DB } from '../src/store/seedData.ts';
import type { ERPDatabase, Station } from '../src/types.ts';

function makeStation(id: string, name: string): Station {
  return {
    id,
    ownerId: 'usr_owner',
    name,
    commune: 'Cocody',
    city: 'Abidjan',
    phone: '0700000000',
    openingHours: '07h-20h',
    managerName: 'Gérant',
    managerPhone: '0700000001',
    commissionRate: 20,
    createdAt: '2026-12-01T07:00:00.000Z',
  };
}

function makeReportDb(): ERPDatabase {
  const s1 = makeStation('st_1', 'Station Nord');
  const s2 = makeStation('st_2', 'Station Sud');
  return {
    ...INITIAL_DB,
    stations: [s1, s2],
    bays: [
      { id: 'bay_1', stationId: 'st_1', number: 1, name: 'Baie 1', type: 'standard', status: 'available', assignedWasherIds: [], estimatedMinutes: 30 },
      { id: 'bay_2', stationId: 'st_1', number: 2, name: 'Baie 2', type: 'haute_pression', status: 'available', assignedWasherIds: [], estimatedMinutes: 40 },
    ],
    washers: [
      { id: 'wsh_1', stationId: 'st_1', fullName: 'Kouassi', phone: '0700000010', specialty: 'Complet', status: 'disponible', commissionPercent: 20, washesToday: 0, earnedToday: 0, hiredAt: '2026-01-01T00:00:00.000Z' },
      { id: 'wsh_2', stationId: 'st_1', fullName: 'Yao', phone: '0700000011', specialty: 'Fixe', status: 'disponible', commissionPercent: 20, payrollRule: 'fixed', fixedMonthlySalary: 100000, washesToday: 0, earnedToday: 0, hiredAt: '2026-01-01T00:00:00.000Z' },
    ],
    tickets: [
      {
        id: 'tkt_cur_1', ticketNumber: 'T-1', stationId: 'st_1', plateNumber: '1111 AA 01',
        clientName: 'A', clientPhone: '0700', vehicleType: 'berline', formulaId: 'complet', formulaName: 'Complet',
        price: 5000, discountAmount: 1000, paymentMethod: 'cash', paid: true, status: 'completed',
        bayId: 'bay_1', washerIds: ['wsh_1', 'wsh_2'], estimatedMinutes: 30,
        createdAt: '2026-12-16T09:00:00.000Z', completedAt: '2026-12-16T09:30:00.000Z',
      },
      {
        id: 'tkt_cur_cancelled', ticketNumber: 'T-2', stationId: 'st_1', plateNumber: '2222 AA 01',
        clientName: 'B', clientPhone: '0700', vehicleType: 'berline', formulaId: 'complet', formulaName: 'Complet',
        price: 4000, paymentMethod: 'cash', paid: true, status: 'cancelled',
        bayId: 'bay_1', washerIds: ['wsh_1'], estimatedMinutes: 30,
        createdAt: '2026-12-16T10:00:00.000Z', completedAt: '2026-12-16T10:30:00.000Z',
      },
      {
        id: 'tkt_prev_1', ticketNumber: 'T-3', stationId: 'st_1', plateNumber: '3333 AA 01',
        clientName: 'C', clientPhone: '0700', vehicleType: 'berline', formulaId: 'complet', formulaName: 'Complet',
        price: 3000, paymentMethod: 'cash', paid: true, status: 'completed',
        bayId: 'bay_2', washerIds: ['wsh_1'], estimatedMinutes: 30,
        createdAt: '2026-12-10T09:00:00.000Z', completedAt: '2026-12-10T09:30:00.000Z',
      },
      {
        id: 'tkt_s2', ticketNumber: 'T-4', stationId: 'st_2', plateNumber: '4444 AA 01',
        clientName: 'D', clientPhone: '0700', vehicleType: 'suv', formulaId: 'premium', formulaName: 'Premium',
        price: 7000, paymentMethod: 'cash', paid: true, status: 'completed',
        washerIds: [], estimatedMinutes: 40,
        createdAt: '2026-12-16T11:00:00.000Z', completedAt: '2026-12-16T11:30:00.000Z',
      },
    ],
    expenses: [
      { id: 'exp_1', stationId: 'st_1', category: 'water', label: 'Eau', amount: 1000, paymentMethod: 'cash', expenseDate: '2026-12-16T12:00:00.000Z', createdAt: '2026-12-16T12:00:00.000Z' },
      { id: 'exp_2', stationId: 'st_1', category: 'washer_advance', label: 'Avance', amount: 500, paymentMethod: 'cash', washerId: 'wsh_1', expenseDate: '2026-12-16T13:00:00.000Z', createdAt: '2026-12-16T13:00:00.000Z' },
    ],
    payrollEntries: [
      { id: 'pay_1', stationId: 'st_1', washerId: 'wsh_1', periodStart: '2026-12-01', periodEnd: '2026-12-16', grossCommission: 1200, advanceAmount: 500, netPay: 700, status: 'paid', paidAt: '2026-12-16T17:00:00.000Z', createdAt: '2026-12-16T17:00:00.000Z' },
    ],
  };
}

test('reports: period bounds are deterministic UTC ranges', () => {
  const week = periodBounds('week', '2026-12-16');
  assert.deepEqual(week, { from: '2026-12-14', to: '2026-12-20' });
  assert.deepEqual(previousPeriodBounds(week), { from: '2026-12-07', to: '2026-12-13' });

  const month = periodBounds('month', '2026-12-16');
  assert.deepEqual(month, { from: '2026-12-01', to: '2026-12-31' });
});

test('reports: comparison, bay profitability and consolidated station rows use net amounts and isolate stations', () => {
  const db = makeReportDb();
  const week = periodBounds('week', '2026-12-16');

  const cmp = buildPeriodComparison(db, [db.stations[0]!], week, 'week');
  assert.equal(cmp.current.tickets, 1);
  assert.equal(cmp.current.revenue, 4000);
  assert.equal(cmp.current.operatingExpenses, 1000);
  assert.equal(cmp.current.advances, 500);
  assert.equal(cmp.current.paidPayroll, 700);
  assert.equal(cmp.current.net, 1800);
  assert.equal(cmp.previous.revenue, 3000);

  const bays = buildBayProfitabilityRows(db, 'st_1', week);
  const bay1 = bays.find((r) => r.bayId === 'bay_1');
  assert.ok(bay1);
  assert.equal(bay1.revenue, 4000);
  // Only wsh_1 is commission-based (wsh_2 is fixed salary), split across 2 assigned washers: 4000 * 20% / 2 = 400
  assert.equal(bay1.commissions, 400);
  assert.equal(bay1.contribution, 3600);

  const consolidated = buildConsolidatedStationRows(db, db.stations, week);
  assert.equal(consolidated[0]!.stationId, 'st_2');
  assert.equal(consolidated[0]!.revenue, 7000);
  assert.equal(consolidated[1]!.stationId, 'st_1');
  assert.equal(consolidated[1]!.revenue, 4000);
  assert.equal(consolidated[1]!.expenses, 1500);
  assert.equal(consolidated[1]!.net, 1800);
});
