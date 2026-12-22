import assert from 'node:assert/strict';
import test from 'node:test';
import { mapTicketRow } from '../src/store/supabaseRepository';

test('mapTicketRow maps a database row to a WashTicket with defaults', () => {
  const ticket = mapTicketRow({
    id: 't1',
    ticket_number: 'LAV-001',
    station_id: 's1',
    plate_number: 'ABC 123',
    client_name: 'Ada',
    client_phone: '+2250700000000',
    vehicle_type: 'suv',
    formula_id: 'complet',
    formula_name: 'Laveux Complet',
    price: '2500',
    payment_method: 'wave',
    paid: true,
    status: 'ready',
    bay_id: 'b1',
    washer_ids: ['w1', 2, null, 'w2'],
    notes: null,
    created_at: '2026-01-01T00:00:00.000Z',
    estimated_minutes: '45',
    original_price: '3000',
    discount_amount: 0,
    ready_at: null,
    updated_at: undefined,
  });

  assert.equal(ticket.id, 't1');
  assert.equal(ticket.ticketNumber, 'LAV-001');
  assert.equal(ticket.stationId, 's1');
  assert.equal(ticket.plateNumber, 'ABC 123');
  assert.equal(ticket.clientName, 'Ada');
  assert.equal(ticket.clientPhone, '+2250700000000');
  assert.equal(ticket.vehicleType, 'suv');
  assert.equal(ticket.formulaId, 'complet');
  assert.equal(ticket.formulaName, 'Laveux Complet');
  assert.equal(ticket.price, 2500);
  assert.equal(ticket.paymentMethod, 'wave');
  assert.equal(ticket.paid, true);
  assert.equal(ticket.status, 'ready');
  assert.equal(ticket.bayId, 'b1');
  assert.deepEqual(ticket.washerIds, ['w1', 'w2']);
  assert.equal(ticket.notes, undefined);
  assert.equal(ticket.createdAt, '2026-01-01T00:00:00.000Z');
  assert.equal(ticket.estimatedMinutes, 45);
  assert.equal(ticket.originalPrice, 3000);
  assert.equal(ticket.discountAmount, 0);
  assert.equal(ticket.readyAt, undefined);
  assert.equal(ticket.updatedAt, undefined);
});

test('mapTicketRow falls back safely when optional fields are missing', () => {
  const ticket = mapTicketRow({});

  assert.equal(ticket.id, '');
  assert.equal(ticket.ticketNumber, '');
  assert.equal(ticket.vehicleType, '');
  assert.equal(ticket.formulaId, '');
  assert.equal(ticket.paymentMethod, 'cash');
  assert.equal(ticket.price, 0);
  assert.equal(ticket.estimatedMinutes, 0);
  assert.deepEqual(ticket.washerIds, []);
  assert.equal(ticket.bayId, undefined);
  assert.equal(ticket.startedAt, undefined);
  assert.equal(ticket.originalPrice, undefined);
  assert.equal(ticket.amountPaid, undefined);
  assert.equal(ticket.serviceItems, undefined);
  assert.equal(ticket.supplements, undefined);
});

test('Phase 8: v2 ticket snapshot fields and truck category round-trip cleanly', async () => {
  const { toSupabaseRow, fromSupabaseRow } = await import('../src/store/entityMapper');
  const { prepareQueuedTicketRow } = await import('../src/store/syncMappings');

  const payload = {
    id: 'tkt_v2_1',
    ticketNumber: 'LAV-202',
    stationId: 'st_1',
    plateNumber: 'CI 9999 AA',
    clientName: 'Kouassi',
    clientPhone: '+2250701020304',
    vehicleType: 'truck',
    vehicleMeta: { label: 'Camion benne', axles: 3 },
    formulaId: 'pkg_prestige',
    formulaName: 'Forfait Prestige',
    packageId: 'pkg_prestige',
    packageTier: 'prestige',
    packageName: 'Prestige',
    price: 15000,
    amountPaid: 5000,
    paymentMethod: 'cash',
    paid: false,
    status: 'washing',
    washerIds: ['w1'],
    serviceItems: [
      { id: 'li_1', kind: 'package', name: 'Forfait Prestige', unitPrice: 12000, quantity: 1, totalPrice: 12000 },
      { id: 'li_2', kind: 'addon', name: 'Moteur', unitPrice: 3000, quantity: 1, totalPrice: 3000 },
    ],
    supplements: [{ id: 'sup_1', name: 'Boue épaisse', amount: 1500 }],
    pricingCatalogVersion: 3,
    estimatedMinutes: 90,
    createdAt: '2026-12-22T10:00:00.000Z',
  };

  const row = toSupabaseRow('ticket', payload);
  assert.equal(row.vehicle_type, 'truck');
  assert.equal(row.package_id, 'pkg_prestige');
  assert.equal(row.package_tier, 'prestige');
  assert.equal(row.package_name, 'Prestige');
  assert.equal(row.amount_paid, 5000);
  assert.equal(row.pricing_catalog_version, 3);
  assert.deepEqual(row.vehicle_meta, payload.vehicleMeta);
  assert.deepEqual(row.service_items, payload.serviceItems);
  assert.deepEqual(row.supplements, payload.supplements);

  const mapped = mapTicketRow({ id: 'tkt_v2_1', ...row });
  assert.equal(mapped.vehicleType, 'truck');
  assert.equal(mapped.packageId, 'pkg_prestige');
  assert.equal(mapped.packageTier, 'prestige');
  assert.equal(mapped.packageName, 'Prestige');
  assert.equal(mapped.amountPaid, 5000);
  assert.equal(mapped.pricingCatalogVersion, 3);
  assert.deepEqual(mapped.vehicleMeta, payload.vehicleMeta);
  assert.deepEqual(mapped.serviceItems, payload.serviceItems);
  assert.deepEqual(mapped.supplements, payload.supplements);

  const roundTrip = fromSupabaseRow('ticket', { id: 'tkt_v2_1', ...row });
  assert.equal(roundTrip.amountPaid, 5000);
  assert.equal(roundTrip.pricingCatalogVersion, 3);

  // Partial payment keeps amount_paid on queued direct write.
  const partialPrepared = prepareQueuedTicketRow('ticket', { ...payload, paid: false }, row);
  assert.equal(partialPrepared.wantsPayment, false);
  assert.equal(partialPrepared.row.amount_paid, 5000);

  // Full payment strips paid, payment_method, and amount_paid so pay_wash_ticket RPC owns them.
  const fullPrepared = prepareQueuedTicketRow('ticket', { ...payload, paid: true }, row);
  assert.equal(fullPrepared.wantsPayment, true);
  assert.equal('paid' in fullPrepared.row, false);
  assert.equal('payment_method' in fullPrepared.row, false);
  assert.equal('amount_paid' in fullPrepared.row, false);
});

test('Phase 9: rolling-migration fallback strips only optional ticket snapshot columns', async () => {
  const { stripMissingTicketSnapshotColumns } = await import('../src/store/supabaseSyncRepository');

  const ticketBody = {
    ticket_number: 'LAV-300',
    station_id: 'st_1',
    vehicle_type: 'truck',
    price: 5000,
    discount_amount: 500,
    paid: false,
    vehicle_meta: { axles: 3 },
    package_id: 'pkg_1',
    package_tier: 'standard',
    package_name: 'Standard',
    amount_paid: 1000,
    service_items: [],
    supplements: [],
    pricing_catalog_version: 2,
  };

  // PostgREST PGRST204 referencing an unmigrated v2 snapshot column.
  const stripped = stripMissingTicketSnapshotColumns('ticket', ticketBody, {
    code: 'PGRST204',
    message: "Could not find the 'service_items' column of 'wash_tickets' in the schema cache",
  });
  assert.ok(stripped);
  assert.equal(stripped.price, 5000);
  assert.equal(stripped.discount_amount, 500);
  assert.equal(stripped.vehicle_type, 'truck');
  assert.equal(stripped.station_id, 'st_1');
  assert.equal('service_items' in stripped, false);
  assert.equal('amount_paid' in stripped, false);
  assert.equal('vehicle_meta' in stripped, false);
  assert.equal('pricing_catalog_version' in stripped, false);

  // Never strips on unrelated column errors or non-ticket entities.
  assert.equal(
    stripMissingTicketSnapshotColumns('ticket', ticketBody, {
      code: '42703',
      message: 'column "price" of relation "wash_tickets" does not exist',
    }),
    null
  );
  assert.equal(
    stripMissingTicketSnapshotColumns('station', ticketBody, {
      code: 'PGRST204',
      message: "Could not find the 'service_items' column",
    }),
    null
  );
  assert.equal(
    stripMissingTicketSnapshotColumns('ticket', ticketBody, {
      code: '42501',
      message: 'permission denied for table wash_tickets',
    }),
    null
  );
});