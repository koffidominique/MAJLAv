import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { diffDatabases } from '../src/store/databaseDiff.ts';
import {
  discardSyncMutation,
  enqueueSyncMutation,
  getPendingSyncMutations,
  getRecentSyncMutations,
  getSyncMutationById,
  retryFailedSyncMutations,
  retrySyncMutation,
} from '../src/store/offlineDb.ts';
import { INITIAL_DB } from '../src/store/seedData.ts';
import { prepareQueuedTicketRow } from '../src/store/syncMappings.ts';
import type { ERPDatabase, WashTicket } from '../src/types.ts';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mock = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    get length() {
      return store.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mock,
    configurable: true,
    writable: true,
  });
  return store;
}

function makeTicket(id = 'tkt_offline_1', stationId = 'st_alpha'): WashTicket {
  return {
    id,
    ticketNumber: 'T-9001',
    stationId,
    plateNumber: '1234 AB 01',
    clientName: 'Client Test',
    clientPhone: '0700000000',
    vehicleType: 'berline',
    formulaId: 'complet',
    formulaName: 'Lavage complet',
    price: 3000,
    paymentMethod: 'cash',
    paid: false,
    status: 'waiting',
    bayId: 'bay_1',
    washerIds: ['wsh_1'],
    estimatedMinutes: 35,
    createdAt: '2026-12-20T08:00:00.000Z',
    updatedAt: '2026-12-20T08:00:00.000Z',
  };
}

test('offline diff: emits userId, stationId and idempotencyKey for operations', () => {
  const previous: ERPDatabase = { ...INITIAL_DB, tickets: [] };
  const ticket = makeTicket();
  const next: ERPDatabase = { ...previous, tickets: [ticket] };

  const created = diffDatabases(previous, next, 'usr_owner_1');
  const ticketCreate = created.find((item) => item.entity === 'ticket');
  assert.ok(ticketCreate);
  assert.equal(ticketCreate.userId, 'usr_owner_1');
  assert.equal(ticketCreate.stationId, 'st_alpha');
  assert.equal(ticketCreate.idempotencyKey, 'ticket:create:tkt_offline_1');

  const updatedTicket = { ...ticket, plateNumber: '5678 CD 01' };
  const updated = diffDatabases(next, { ...next, tickets: [updatedTicket] }, 'usr_owner_1');
  const ticketUpdate = updated.find((item) => item.entity === 'ticket');
  assert.ok(ticketUpdate);
  assert.equal(ticketUpdate.userId, 'usr_owner_1');
  assert.equal(ticketUpdate.stationId, 'st_alpha');
  assert.ok(ticketUpdate.idempotencyKey?.startsWith('ticket:update:tkt_offline_1:'));

  const deleted = diffDatabases(next, previous, 'usr_owner_1');
  const ticketDelete = deleted.find((item) => item.entity === 'ticket');
  assert.ok(ticketDelete);
  assert.equal(ticketDelete.userId, 'usr_owner_1');
  assert.equal(ticketDelete.stationId, 'st_alpha');
  assert.ok(ticketDelete.idempotencyKey?.startsWith('ticket:delete:tkt_offline_1:'));
});

test('offline diff: empty paymentMethod on non-wave subscription is not misclassified as non-cash server-owned', () => {
  const previous: ERPDatabase = { ...INITIAL_DB, subscriptionRequests: [] };
  const legacyReq = {
    id: 'req_legacy_empty_method',
    localId: 'req_legacy_empty_method',
    userId: 'usr_owner_1',
    ownerName: 'Owner',
    stationName: 'Station',
    city: 'Abidjan',
    phone: '0700000000',
    currentPlan: 'free_trial' as const,
    requestedPlan: 'starter' as const,
    amount: 10000,
    paymentMethod: '' as unknown as ERPDatabase['subscriptionRequests'][number]['paymentMethod'],
    paymentReference: 'REF-EMPTY-1',
    provider: 'manual' as const,
    status: 'pending' as const,
    createdAt: '2026-12-20T08:00:00.000Z',
  };
  const changes = diffDatabases(previous, { ...previous, subscriptionRequests: [legacyReq] }, 'usr_owner_1');
  assert.equal(changes.filter((item) => item.entity === 'subscription').length, 1);

  const nonCashReq = { ...legacyReq, id: 'req_om_1', localId: 'req_om_1', paymentMethod: 'orange_money' as const };
  const blocked = diffDatabases(previous, { ...previous, subscriptionRequests: [nonCashReq] }, 'usr_owner_1');
  assert.equal(blocked.filter((item) => item.entity === 'subscription').length, 0);
});

test('offline queue: preserves conflict quarantine, retry eligibility and maxRetries metadata', async () => {
  const storage = installMemoryLocalStorage();

  const item = await enqueueSyncMutation({
    entity: 'ticket',
    action: 'update',
    entityId: 'tkt_conflict_1',
    userId: 'usr_owner_1',
    stationId: 'st_alpha',
    idempotencyKey: 'ticket:update:tkt_conflict_1:1',
    label: 'Ticket T-9001',
    payload: { id: 'tkt_conflict_1', stationId: 'st_alpha', price: 3000 },
  });
  assert.ok(item);
  assert.equal(item.userId, 'usr_owner_1');
  assert.equal(item.stationId, 'st_alpha');
  assert.equal(item.idempotencyKey, 'ticket:update:tkt_conflict_1:1');
  assert.equal(item.maxRetries, 5);

  const conflictItem = {
    id: 'sq_conflict_case',
    entity: 'ticket' as const,
    action: 'update' as const,
    entityId: 'tkt_conflict_2',
    localId: 'tkt_conflict_2',
    userId: 'usr_owner_1',
    stationId: 'st_alpha',
    idempotencyKey: 'ticket:update:tkt_conflict_2:1',
    label: 'Ticket conflict',
    payload: { id: 'tkt_conflict_2', price: 3500 },
    createdAt: '2026-12-20T08:01:00.000Z',
    clientUpdatedAt: '2026-12-20T08:01:00.000Z',
    retries: 1,
    maxRetries: 5,
    status: 'conflict' as const,
    lastError: 'Conflit financier : vérification requise.',
  };
  const failedItem = {
    id: 'sq_failed_case',
    entity: 'task' as const,
    action: 'create' as const,
    entityId: 'tsk_failed_1',
    localId: 'tsk_failed_1',
    userId: 'usr_owner_1',
    stationId: 'st_alpha',
    idempotencyKey: 'task:create:tsk_failed_1',
    label: 'Task failed',
    payload: { id: 'tsk_failed_1', title: 'Rincer baie' },
    createdAt: '2026-12-20T08:02:00.000Z',
    clientUpdatedAt: '2026-12-20T08:02:00.000Z',
    retries: 5,
    maxRetries: 5,
    status: 'failed' as const,
    lastError: 'Timeout serveur',
  };
  const rawQueue = JSON.parse(storage.get('lavepro_ci_sync_queue_v1') ?? '[]');
  storage.set('lavepro_ci_sync_queue_v1', JSON.stringify([...rawQueue, conflictItem, failedItem]));

  const pending = await getPendingSyncMutations();
  assert.equal(pending.length, 3);

  // Bulk retry MUST re-queue failed/error/retry items but NEVER silently override a financial conflict.
  await retryFailedSyncMutations();
  assert.equal((await getSyncMutationById('sq_conflict_case'))?.status, 'conflict');
  assert.equal((await getSyncMutationById('sq_failed_case'))?.status, 'pending');
  assert.equal((await getSyncMutationById('sq_failed_case'))?.lastError, undefined);

  // Explicit manual retry resets a specific item when an authorized operator decides to.
  await retrySyncMutation('sq_conflict_case');
  assert.equal((await getSyncMutationById('sq_conflict_case'))?.status, 'pending');

  await discardSyncMutation(item.id);
  const recent = await getRecentSyncMutations(10);
  assert.equal(recent.length, 2);
});

test('offline sync: queued ticket payments are stripped from the row and replayed as RPC intent', () => {
  const payload = { paid: true, paymentMethod: 'cash', status: 'completed', price: 5000 };
  const row = { paid: true, payment_method: 'cash', status: 'completed', price: 5000 };
  const prepared = prepareQueuedTicketRow('ticket', payload, row);
  assert.equal(prepared.wantsPayment, true);
  assert.equal(Object.hasOwn(prepared.row, 'paid'), false);
  assert.equal(Object.hasOwn(prepared.row, 'payment_method'), false);
  assert.equal(prepared.row.status, 'completed');
  assert.equal(prepared.row.price, 5000);

  // Unpaid ticket updates pass through untouched (status/notes sync stays direct).
  const unpaid = prepareQueuedTicketRow('ticket', { paid: false }, { paid: false, status: 'washing' });
  assert.equal(unpaid.wantsPayment, false);
  assert.equal(unpaid.row.paid, false);

  // Non-ticket entities are never treated as a payment intent.
  const other = prepareQueuedTicketRow('expense', { paid: true }, { paid: true });
  assert.equal(other.wantsPayment, false);
  assert.equal(other.row.paid, true);
});
