import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import vm from 'node:vm';
import {
  fromSupabaseRow,
  isUuid,
  replaceIdReferences,
  toSupabaseRow,
} from '../src/store/entityMapper.ts';

test('entityMapper: toSupabaseRow strips derived labels and server-owned read-only fields', () => {
  const cashRow = toSupabaseRow('cashSession', {
    id: 'local_1',
    stationId: 'st_1',
    openingFloat: 5000,
    status: 'open',
    // Read-only server-computed fields must never be sent from offline queue
    theoreticalTotal: 999999,
    expectedTotal: 999999,
    countedTotal: 999999,
    difference: 0,
    locked: true,
    // Derived UI field
    stationName: 'Station Hack',
  });
  assert.deepEqual(cashRow, {
    station_id: 'st_1',
    opening_float: 5000,
    status: 'open',
  });

  const auditFromDb = fromSupabaseRow('auditEntry', {
    id: 'aud_1',
    station_id: 'st_1',
    action: 'ticket_price_changed',
    actor_name: 'Gérant',
    old_value: { price: 5000 },
    new_value: { price: 4000 },
    created_at: '2026-12-20T07:00:00.000Z',
  });
  assert.equal(auditFromDb.oldValue, '{"price":5000}');
  assert.equal(auditFromDb.newValue, '{"price":4000}');
});

test('entityMapper: isUuid and replaceIdReferences handle nested structures cleanly', () => {
  assert.equal(isUuid('550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(isUuid('local_tmp_123'), false);

  const rewritten = replaceIdReferences(
    {
      bayId: 'local_bay',
      assignedWasherIds: ['local_w1', 'w_existing'],
      nested: { ticketId: 'local_t1' },
    },
    {
      local_bay: '550e8400-e29b-41d4-a716-446655440001',
      local_w1: '550e8400-e29b-41d4-a716-446655440002',
      local_t1: '550e8400-e29b-41d4-a716-446655440003',
    }
  );
  assert.deepEqual(rewritten, {
    bayId: '550e8400-e29b-41d4-a716-446655440001',
    assignedWasherIds: ['550e8400-e29b-41d4-a716-446655440002', 'w_existing'],
    nested: { ticketId: '550e8400-e29b-41d4-a716-446655440003' },
  });
});

test('entityMapper: toSupabaseRow maps inventory supplier and reorder fields', () => {
  const row = toSupabaseRow('inventory', {
    id: 'inv_1',
    stationId: 'st_1',
    name: 'Shampoing',
    category: 'shampoing',
    quantity: 2,
    unit: 'bidons',
    minThreshold: 5,
    unitCost: 1500,
    supplierName: 'Savon Pro',
    supplierPhone: '+225 07 00 00 00',
    supplierEmail: 'contact@savonpro.ci',
    supplierAddress: 'Abidjan, Cocody',
    reorderQuantity: 12,
    lastOrderedAt: '2026-12-20T07:00:00.000Z',
  });
  assert.deepEqual(row, {
    station_id: 'st_1',
    name: 'Shampoing',
    category: 'shampoing',
    quantity: 2,
    unit: 'bidons',
    min_threshold: 5,
    unit_cost: 1500,
    supplier_name: 'Savon Pro',
    supplier_phone: '+225 07 00 00 00',
    supplier_email: 'contact@savonpro.ci',
    supplier_address: 'Abidjan, Cocody',
    reorder_quantity: 12,
    last_ordered_at: '2026-12-20T07:00:00.000Z',
  });
});

test('entityMapper: fromSupabaseRow maps inventory supplier and reorder fields back', () => {
  const item = fromSupabaseRow('inventory', {
    id: 'inv_1',
    station_id: 'st_1',
    name: 'Shampoing',
    category: 'shampoing',
    quantity: 2,
    unit: 'bidons',
    min_threshold: 5,
    unit_cost: 1500,
    supplier_name: 'Savon Pro',
    supplier_phone: '+225 07 00 00 00',
    supplier_email: 'contact@savonpro.ci',
    supplier_address: 'Abidjan, Cocody',
    reorder_quantity: 12,
    last_ordered_at: '2026-12-20T07:00:00.000Z',
  });
  assert.equal(item.supplierName, 'Savon Pro');
  assert.equal(item.supplierPhone, '+225 07 00 00 00');
  assert.equal(item.supplierEmail, 'contact@savonpro.ci');
  assert.equal(item.supplierAddress, 'Abidjan, Cocody');
  assert.equal(item.reorderQuantity, 12);
  assert.equal(item.lastOrderedAt, '2026-12-20T07:00:00.000Z');
});


test('service worker: blocks external notification redirects and bypasses Supabase API paths', () => {
  const swSource = fs.readFileSync('public/sw.js', 'utf8');
  assert.ok(swSource.includes('/rest/v1/'));
  assert.ok(swSource.includes('/auth/v1/'));
  assert.ok(swSource.includes('/functions/v1/'));

  const listeners = new Map<string, (event: unknown) => void>();
  const context = {
    URL,
    self: {
      location: { origin: 'https://lavepro.ci' },
      addEventListener: (type: string, fn: (event: unknown) => void) => listeners.set(type, fn),
      skipWaiting: () => undefined,
      clients: { claim: () => undefined, matchAll: async () => [], openWindow: async () => undefined },
      registration: { showNotification: async () => undefined },
    },
    caches: { open: async () => ({}), match: async () => undefined, keys: async () => [], delete: async () => true },
    fetch: async () => {
      throw new Error('offline');
    },
  };
  vm.runInNewContext(swSource, context);
  const resolveUrl = vm.runInNewContext('resolveNotificationUrl', context) as (raw: unknown) => string;

  assert.equal(resolveUrl('/#/tickets?id=12'), '/#/tickets?id=12');
  assert.equal(resolveUrl('https://lavepro.ci/app#dashboard'), '/app#dashboard');
  assert.equal(resolveUrl('https://evil.example/phish'), '/');
  assert.equal(resolveUrl('javascript:alert(1)'), '/');
  assert.equal(resolveUrl(''), '/');
  assert.equal(resolveUrl(null), '/');
});
