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
});