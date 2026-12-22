import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatPendingAge,
  getSyncItemAmountFcfa,
  summarizePendingSyncQueue,
} from '../src/store/syncQueueSummary';
import type { SyncQueueItem } from '../src/store/syncTypes';

function makeItem(overrides: Partial<SyncQueueItem>): SyncQueueItem {
  return {
    id: overrides.id ?? 'sq_1',
    entity: overrides.entity ?? 'ticket',
    action: overrides.action ?? 'create',
    entityId: overrides.entityId ?? 'tkt_1',
    label: overrides.label ?? 'Création ticket',
    payload: overrides.payload ?? {},
    clientUpdatedAt: overrides.clientUpdatedAt ?? '2026-12-22T10:00:00.000Z',
    createdAt: overrides.createdAt ?? '2026-12-22T10:00:00.000Z',
    retries: overrides.retries ?? 0,
    status: overrides.status ?? 'pending',
    ...overrides,
  };
}

test('summarizePendingSyncQueue returns clean empty summary when queue is synced', () => {
  const summary = summarizePendingSyncQueue([
    makeItem({ id: 's1', status: 'synced', payload: { price: 5000 } }),
  ]);

  assert.equal(summary.total, 0);
  assert.equal(summary.byEntity.length, 0);
  assert.equal(summary.pendingTicketCount, 0);
  assert.equal(summary.pendingTicketNetFcfa, 0);
  assert.equal(summary.oldestCreatedAt, null);
  assert.equal(summary.nextRetryAt, null);
  assert.equal(summary.hasProblems, false);
});

test('summarizePendingSyncQueue groups status, action, entity, and keeps FCFA totals separated by entity', () => {
  const items: SyncQueueItem[] = [
    makeItem({
      id: 'i1',
      entity: 'ticket',
      action: 'create',
      status: 'pending',
      createdAt: '2026-12-22T09:30:00.000Z',
      payload: { price: 4500, discountAmount: 500 },
    }),
    makeItem({
      id: 'i2',
      entity: 'ticket',
      action: 'update',
      status: 'syncing',
      createdAt: '2026-12-22T09:45:00.000Z',
      payload: { price: 3000 },
      followUp: {
        entity: 'ticket',
        action: 'update',
        label: 'Modif ticket',
        payload: { price: 3000, status: 'ready' },
      },
    }),
    makeItem({
      id: 'i3',
      entity: 'expense',
      action: 'create',
      status: 'error',
      retries: 2,
      nextRetryAt: '2026-12-22T10:05:00.000Z',
      createdAt: '2026-12-22T09:50:00.000Z',
      payload: { amount: 2500 },
    }),
    makeItem({
      id: 'i4',
      entity: 'ticket',
      action: 'delete',
      status: 'conflict',
      retries: 1,
      createdAt: '2026-12-22T09:55:00.000Z',
      payload: { price: 9999 },
    }),
    makeItem({
      id: 'i5',
      entity: 'bay',
      action: 'update',
      status: 'failed',
      retries: 5,
      createdAt: '2026-12-22T09:58:00.000Z',
      payload: { status: 'occupied' },
    }),
    makeItem({
      id: 'i6',
      entity: 'ticket',
      action: 'create',
      status: 'synced',
      payload: { price: 15000 },
    }),
  ];

  const summary = summarizePendingSyncQueue(items);
  assert.equal(summary.total, 5);
  assert.deepEqual(summary.byStatus, {
    pending: 1,
    syncing: 1,
    retryableError: 1,
    conflict: 1,
    failed: 1,
  });
  assert.deepEqual(summary.byAction, {
    create: 2,
    update: 2,
    delete: 1,
  });
  assert.equal(summary.pendingTicketCount, 3);
  // Ticket delete amount (9999) and already-synced ticket (15000) must be excluded.
  assert.equal(summary.pendingTicketNetFcfa, 7000);
  assert.equal(summary.oldestCreatedAt, '2026-12-22T09:30:00.000Z');
  assert.equal(summary.nextRetryAt, '2026-12-22T10:05:00.000Z');
  assert.equal(summary.followUpCount, 1);
  assert.equal(summary.totalRetries, 8);
  assert.equal(summary.hasProblems, true);

  const ticketGroup = summary.byEntity.find((g) => g.entity === 'ticket');
  assert.deepEqual(ticketGroup, {
    entity: 'ticket',
    label: 'Tickets',
    count: 3,
    amountFcfa: 7000,
  });
  const expenseGroup = summary.byEntity.find((g) => g.entity === 'expense');
  assert.deepEqual(expenseGroup, {
    entity: 'expense',
    label: 'Dépenses',
    count: 1,
    amountFcfa: 2500,
  });
  const bayGroup = summary.byEntity.find((g) => g.entity === 'bay');
  assert.deepEqual(bayGroup, {
    entity: 'bay',
    label: 'Baies',
    count: 1,
    amountFcfa: null,
  });
});

test('getSyncItemAmountFcfa handles integer rounding, discounts, and clamping safely', () => {
  assert.equal(
    getSyncItemAmountFcfa(makeItem({ entity: 'ticket', payload: { price: 2000.4, discountAmount: 5000 } })),
    0
  );
  assert.equal(
    getSyncItemAmountFcfa(makeItem({ entity: 'payroll', payload: { netPay: '12500.6' } })),
    12501
  );
  assert.equal(getSyncItemAmountFcfa(makeItem({ entity: 'task', payload: { title: 'Test' } })), null);
});

test('formatPendingAge formats seconds, minutes, hours, and days cleanly', () => {
  const now = Date.parse('2026-12-22T12:00:00.000Z');
  assert.equal(formatPendingAge('2026-12-22T11:59:30.000Z', now), 'À l’instant');
  assert.equal(formatPendingAge('2026-12-22T11:45:00.000Z', now), '15 min');
  assert.equal(formatPendingAge('2026-12-22T09:30:00.000Z', now), '2 h 30 min');
  assert.equal(formatPendingAge('2026-12-19T12:00:00.000Z', now), '3 j');
  assert.equal(formatPendingAge(null, now), '—');
});
