import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { createFleetInvoice, fleetTicketsForPeriod } from '../src/lib/p2.ts';
import { sanitizeSpreadsheetText as formatSanitize } from '../src/utils/format.ts';
import { sanitizeSpreadsheetText as exportSanitize } from '../src/lib/exports.ts';
import type { FleetAccount, FleetInvoice, WashTicket } from '../src/types.ts';

function makeAccount(): FleetAccount {
  return {
    id: 'flt_1',
    stationId: 'st_1',
    ownerId: 'usr_owner',
    name: 'Yango Partner CI',
    contactName: 'Koffi',
    phone: '0700000099',
    plateNumbers: ['1234 AB 01', '5678 CD 01'],
    monthlyAmount: 50000,
    billingDay: 1,
    status: 'active',
    createdAt: '2026-12-01T00:00:00.000Z',
  };
}

function makeTicket(overrides: Partial<WashTicket>): WashTicket {
  return {
    id: 'tkt_1',
    ticketNumber: 'T-1',
    stationId: 'st_1',
    plateNumber: '1234 AB 01',
    clientName: 'Driver',
    clientPhone: '0700000001',
    vehicleType: 'berline',
    formulaId: 'complet',
    formulaName: 'Complet',
    price: 5000,
    paymentMethod: 'cash',
    paid: true,
    status: 'completed',
    washerIds: [],
    estimatedMinutes: 30,
    createdAt: '2026-12-10T09:00:00.000Z',
    completedAt: '2026-12-10T09:30:00.000Z',
    ...overrides,
  };
}

test('fleet billing: isolates tickets to account station and ignores non-completed or already invoiced tickets', () => {
  const account = makeAccount();
  const existingInvoices: FleetInvoice[] = [
    {
      id: 'inv_issued',
      fleetAccountId: 'flt_1',
      stationId: 'st_1',
      invoiceNumber: 'FLT-202612-0001',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      dueDate: '2026-12-31',
      amount: 55000,
      status: 'issued',
      ticketIds: ['tkt_already_invoiced'],
      createdAt: '2026-12-05T00:00:00.000Z',
    },
    {
      id: 'inv_draft',
      fleetAccountId: 'flt_1',
      stationId: 'st_1',
      invoiceNumber: 'FLT-202612-0002',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      dueDate: '2026-12-31',
      amount: 50000,
      status: 'draft',
      ticketIds: ['tkt_draft_ok'],
      createdAt: '2026-12-06T00:00:00.000Z',
    },
  ];

  const tickets: WashTicket[] = [
    makeTicket({ id: 'tkt_ok', plateNumber: '1234-ab-01', price: 6000, discountAmount: 1000 }),
    makeTicket({ id: 'tkt_other_station', stationId: 'st_2', plateNumber: '1234 AB 01', price: 7000 }),
    makeTicket({ id: 'tkt_already_invoiced', plateNumber: '5678 CD 01', price: 5000 }),
    makeTicket({ id: 'tkt_draft_ok', plateNumber: '5678 CD 01', price: 4000, discountAmount: 500 }),
    makeTicket({ id: 'tkt_cancelled', status: 'cancelled', plateNumber: '1234 AB 01', price: 5000 }),
  ];

  const selected = fleetTicketsForPeriod(account, tickets, existingInvoices, '2026-12-15');
  assert.deepEqual(
    selected.map((t) => t.id),
    ['tkt_ok', 'tkt_draft_ok']
  );

  const invoice = createFleetInvoice(
    account,
    tickets,
    existingInvoices,
    '2026-12-15',
    new Date('2026-12-20T12:00:00.000Z')
  );
  // 50000 monthly + (6000 - 1000) + (4000 - 500) = 58500
  assert.equal(invoice.amount, 58500);
  assert.deepEqual(invoice.ticketIds, ['tkt_ok', 'tkt_draft_ok']);
});

test('spreadsheet sanitization helper is shared identically between utils/format and lib/exports', () => {
  assert.equal(formatSanitize, exportSanitize);
  assert.equal(formatSanitize('=1+1'), "'=1+1");
  assert.equal(formatSanitize(-2500), '-2500');
});
