import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  buildCashRows,
  buildStationRevenueRows,
  buildWasherRows,
  csvCell,
  htmlCell,
  reportTotal,
  sanitizeSpreadsheetText,
} from '../src/lib/exports.ts';
import { applyRealtimeChange } from '../src/store/realtime.ts';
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

function makeExportDb(): ERPDatabase {
  const s1 = makeStation('st_1', 'Station Plateau');
  const s2 = makeStation('st_2', 'Station Marcory');
  return {
    ...INITIAL_DB,
    stations: [s1, s2],
    washers: [
      {
        id: 'wsh_1',
        stationId: 'st_1',
        fullName: 'Kouassi',
        phone: '0700000010',
        specialty: 'Complet',
        status: 'disponible',
        commissionPercent: 20,
        payrollRule: 'commission',
        washesToday: 0,
        earnedToday: 0,
        hiredAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'wsh_2',
        stationId: 'st_1',
        fullName: 'Awa',
        phone: '0700000011',
        specialty: 'Fixe',
        status: 'disponible',
        commissionPercent: 25,
        payrollRule: 'fixed',
        fixedMonthlySalary: 120000,
        washesToday: 0,
        earnedToday: 0,
        hiredAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    tickets: [
      {
        id: 'tkt_paid_shared',
        ticketNumber: 'T-10',
        stationId: 'st_1',
        plateNumber: '1111 AA 01',
        clientName: 'Client 1',
        clientPhone: '0700000001',
        vehicleType: 'berline',
        formulaId: 'complet',
        formulaName: 'Complet',
        price: 5000,
        discountAmount: 1000,
        paymentMethod: 'cash',
        paid: true,
        status: 'completed',
        washerIds: ['wsh_1', 'wsh_2'],
        estimatedMinutes: 30,
        createdAt: '2026-12-16T09:00:00.000Z',
        completedAt: '2026-12-16T09:30:00.000Z',
        updatedAt: '2026-12-16T09:30:00.000Z',
      },
      {
        id: 'tkt_unpaid_completed',
        ticketNumber: 'T-11',
        stationId: 'st_1',
        plateNumber: '2222 AA 01',
        clientName: 'Client 2',
        clientPhone: '0700000002',
        vehicleType: 'berline',
        formulaId: 'complet',
        formulaName: 'Complet',
        price: 6000,
        paymentMethod: 'cash',
        paid: false,
        status: 'completed',
        washerIds: ['wsh_1'],
        estimatedMinutes: 30,
        createdAt: '2026-12-16T10:00:00.000Z',
        completedAt: '2026-12-16T10:30:00.000Z',
      },
      {
        id: 'tkt_cancelled',
        ticketNumber: 'T-12',
        stationId: 'st_1',
        plateNumber: '3333 AA 01',
        clientName: 'Client 3',
        clientPhone: '0700000003',
        vehicleType: 'berline',
        formulaId: 'complet',
        formulaName: 'Complet',
        price: 3000,
        paymentMethod: 'cash',
        paid: true,
        status: 'cancelled',
        washerIds: ['wsh_1'],
        estimatedMinutes: 30,
        createdAt: '2026-12-16T11:00:00.000Z',
        completedAt: '2026-12-16T11:20:00.000Z',
      },
      {
        id: 'tkt_s2',
        ticketNumber: 'T-20',
        stationId: 'st_2',
        plateNumber: '4444 AA 01',
        clientName: 'Client 4',
        clientPhone: '0700000004',
        vehicleType: 'suv',
        formulaId: 'premium',
        formulaName: 'Premium',
        price: 8000,
        discountAmount: 500,
        paymentMethod: 'cash',
        paid: true,
        status: 'completed',
        washerIds: [],
        estimatedMinutes: 40,
        createdAt: '2026-12-16T12:00:00.000Z',
        completedAt: '2026-12-16T12:40:00.000Z',
      },
    ],
    expenses: [
      {
        id: 'exp_1',
        stationId: 'st_1',
        category: 'water',
        label: '=CMD|\'calc\'!A0',
        amount: 1500,
        paymentMethod: 'cash',
        expenseDate: '2026-12-16',
        createdAt: '2026-12-16T13:00:00.000Z',
      },
    ],
    cashSessions: [
      {
        id: 'cs_closed',
        stationId: 'st_1',
        openedAt: '2026-12-16T07:00:00.000Z',
        closedAt: '2026-12-16T19:00:00.000Z',
        openingFloat: 5000,
        theoreticalByMethod: { cash: 4000, wave: 0, orange_money: 0, mtn_momo: 0, moov_money: 0 },
        actualByMethod: { cash: 9000, wave: 0, orange_money: 0, mtn_momo: 0, moov_money: 0 },
        difference: 0,
        status: 'closed',
        createdAt: '2026-12-16T07:00:00.000Z',
        updatedAt: '2026-12-16T19:00:00.000Z',
      },
    ],
  };
}

test('exports: sanitizeSpreadsheetText, csvCell, and htmlCell prevent formula injection and escape HTML', () => {
  assert.equal(sanitizeSpreadsheetText('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(sanitizeSpreadsheetText('+1+1'), "'+1+1");
  assert.equal(sanitizeSpreadsheetText('-2+3'), "'-2+3");
  assert.equal(sanitizeSpreadsheetText('@evil'), "'@evil");
  assert.equal(sanitizeSpreadsheetText('\t=cmd'), "'\t=cmd");
  assert.equal(sanitizeSpreadsheetText('\r=cmd'), "'\r=cmd");
  assert.equal(sanitizeSpreadsheetText('Client normal'), 'Client normal');
  // Numeric negatives stay valid numeric text (e.g., expenses in cash report)
  assert.equal(sanitizeSpreadsheetText(-1500), '-1500');
  assert.equal(csvCell(-1500), '"-1500"');
  assert.equal(csvCell('=HYPERLINK("http://evil")'), '"\'=HYPERLINK(""http://evil"")"');
  assert.equal(
    htmlCell('<script>"\'=1</script>'),
    '&lt;script&gt;&quot;&#39;=1&lt;/script&gt;'
  );
  assert.equal(htmlCell('=1+1'), '&#39;=1+1');
  assert.equal(htmlCell(-1500), '-1500');
});

test('exports: buildWasherRows uses paid non-cancelled net tickets, splits shares, and zeroes fixed-salary commission', () => {
  const db = makeExportDb();
  const rows = buildWasherRows(db, 'st_1', '2026-12-16', '2026-12-16');
  const kouassi = rows.find((r) => r.Laveur === 'Kouassi');
  const awa = rows.find((r) => r.Laveur === 'Awa');

  assert.ok(kouassi);
  assert.ok(awa);
  // Only tkt_paid_shared (net 4000) qualifies; unpaid completed & cancelled are excluded.
  assert.equal(kouassi.Lavages, 1);
  assert.equal(kouassi['CA attribué'], 2000);
  // 4000 * 20% / 2 washers = 400
  assert.equal(kouassi.Commission, 400);

  assert.equal(awa.Lavages, 1);
  assert.equal(awa['CA attribué'], 2000);
  // Fixed salary washer has 0 variable commission
  assert.equal(awa.Commission, 0);
});

test('exports: buildCashRows and buildStationRevenueRows reconcile net amounts and negative expenses', () => {
  const db = makeExportDb();
  const cashRows = buildCashRows(db, 'st_1', '2026-12-16', '2026-12-16');
  assert.equal(cashRows.length, 2);
  assert.equal(reportTotal(cashRows), 2500);
  const expenseRow = cashRows.find((r) => r.Type === 'Dépense');
  assert.ok(expenseRow);
  assert.equal(expenseRow.Montant, -1500);
  assert.ok(csvCell(expenseRow['Référence']!).startsWith('"\'=CMD'));

  const stations = buildStationRevenueRows(db, db.stations, '2026-12-16', '2026-12-16');
  assert.equal(stations[0]!['CA encaissé'], 4000);
  assert.equal(stations[1]!['CA encaissé'], 7500);
});

test('realtime: ignores stale out-of-order updates and prevents terminal regressions without newer timestamp', () => {
  const db = makeExportDb();

  // Delayed older update trying to mark a paid completed ticket back to unpaid/waiting
  const afterStaleTicket = applyRealtimeChange(
    db,
    {
      table: 'wash_tickets',
      eventType: 'UPDATE',
      row: {
        id: 'tkt_paid_shared',
        station_id: 'st_1',
        paid: false,
        status: 'waiting',
        updated_at: '2026-12-16T09:05:00.000Z',
      },
    },
    [],
    {}
  );
  const ticketAfterStale = afterStaleTicket.tickets.find((t) => t.id === 'tkt_paid_shared');
  assert.equal(ticketAfterStale?.paid, true);
  assert.equal(ticketAfterStale?.status, 'completed');

  // Partial update without updated_at trying to regress a paid completed ticket
  const afterNoTsRegression = applyRealtimeChange(
    db,
    {
      table: 'wash_tickets',
      eventType: 'UPDATE',
      row: {
        id: 'tkt_paid_shared',
        station_id: 'st_1',
        paid: false,
        status: 'washing',
      },
    },
    [],
    {}
  );
  const ticketAfterNoTs = afterNoTsRegression.tickets.find((t) => t.id === 'tkt_paid_shared');
  assert.equal(ticketAfterNoTs?.paid, true);
  assert.equal(ticketAfterNoTs?.status, 'completed');

  // Partial update without updated_at trying to reopen a closed cash session
  const afterSessionRegression = applyRealtimeChange(
    db,
    {
      table: 'cash_sessions',
      eventType: 'UPDATE',
      row: {
        id: 'cs_closed',
        station_id: 'st_1',
        status: 'open',
      },
    },
    [],
    {}
  );
  const sessionAfter = afterSessionRegression.cashSessions.find((s) => s.id === 'cs_closed');
  assert.equal(sessionAfter?.status, 'closed');
});
