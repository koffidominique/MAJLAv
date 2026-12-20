import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  isCashPaymentMethod,
  isCashSubscriptionRequest,
  isValidCashReference,
  normalizeCashReference,
  planPrice,
  redactCashReferenceText,
} from '../src/lib/cashSubscriptionUtils.ts';
import { diffDatabases } from '../src/store/databaseDiff.ts';
import { createWaveCheckout } from '../src/lib/wave.ts';
import { INITIAL_DB } from '../src/store/seedData.ts';
import type { ERPDatabase, SubscriptionRequest } from '../src/types.ts';

function emptyDatabase(): ERPDatabase {
  return { ...INITIAL_DB };
}

function cashRequest(id = 'req_cash_test'): SubscriptionRequest {
  return {
    id,
    localId: id,
    userId: 'usr_owner',
    ownerName: 'Owner',
    stationName: 'Station',
    city: 'Abidjan',
    phone: '0700000000',
    currentPlan: 'free_trial',
    requestedPlan: 'pro',
    amount: 25000,
    paymentMethod: 'cash',
    paymentReference: 'CSH-test',
    provider: 'cash',
    status: 'pending',
    createdAt: '2026-12-19T00:00:00.000Z',
  };
}

test('cash subscription: references are exactly ten digits', () => {
  assert.equal(normalizeCashReference(' 0482 917365\n'), '0482917365');
  assert.equal(isValidCashReference('0482917365'), true);
  assert.equal(isValidCashReference('048291736'), false);
  assert.equal(isValidCashReference('04829173650'), false);
  assert.equal(isValidCashReference('048291736A'), false);
  assert.equal(isValidCashReference(''), false);
  assert.equal(redactCashReferenceText('Code 0123456789'), 'Code [code masqué]');
  assert.equal(redactCashReferenceText('0123456789'), '[code masqué]');
  assert.equal(redactCashReferenceText('Téléphone 0700000000', false), 'Téléphone 0700000000');
  assert.equal(
    redactCashReferenceText('Référence CSH-0123456789ABCDEF0123456789ABCDEF'),
    'Référence CSH-0123456789ABCDEF0123456789ABCDEF',
  );
  assert.equal(
    redactCashReferenceText('reference_id=12345678-1234-1234-1234-0123456789AB'),
    'reference_id=12345678-1234-1234-1234-0123456789AB',
  );
  assert.equal(planPrice('starter'), 10000);
  assert.equal(planPrice('pro'), 25000);
});

test('cash subscription: offline diff never replays approval, deletion or a remote UUID create', () => {
  const previous = emptyDatabase();
  const request = cashRequest();
  const withRequest: ERPDatabase = { ...previous, subscriptionRequests: [request] };

  const create = diffDatabases(previous, withRequest, 'usr_owner');
  assert.equal(create.filter((item) => item.entity === 'subscription').length, 1);
  assert.equal(create.find((item) => item.entity === 'subscription')?.action, 'create');

  const approved = { ...request, status: 'approved' as const };
  const update = diffDatabases(
    withRequest,
    { ...withRequest, subscriptionRequests: [approved] },
    'usr_owner',
  );
  assert.equal(update.filter((item) => item.entity === 'subscription').length, 0);

  const deletion = diffDatabases(withRequest, previous, 'usr_owner');
  assert.equal(deletion.filter((item) => item.entity === 'subscription').length, 0);

  const remoteRequest = { ...request, id: '11111111-1111-4111-8111-111111111111' };
  const remoteCreate = diffDatabases(
    previous,
    { ...previous, subscriptionRequests: [remoteRequest] },
    'usr_owner',
  );
  assert.equal(remoteCreate.filter((item) => item.entity === 'subscription').length, 0);
});

test('cash subscription: the Wave wrapper cannot bypass cash-only mode', async () => {
  await assert.rejects(
    () => createWaveCheckout('starter', 'WV-cash-only-test'),
    /Checkout Wave est désactivé en mode espèces/,
  );
});

test('cash subscription: Wave requests stay on the existing server-owned path', () => {
  const previous = emptyDatabase();
  const wave = { ...cashRequest('req_wave_test'), paymentMethod: 'wave' as const, provider: 'wave' as const };
  const changes = diffDatabases(
    previous,
    { ...previous, subscriptionRequests: [wave] },
    'usr_owner',
  );
  assert.equal(changes.filter((item) => item.entity === 'subscription').length, 0);
});

test('cash subscription: cash aliases and provider-only legacy rows are recognized', () => {
  assert.equal(isCashPaymentMethod(' CASH '), true);
  assert.equal(isCashPaymentMethod('wave'), false);
  assert.equal(isCashSubscriptionRequest({ paymentMethod: 'wave', provider: 'cash' }), true);
  assert.equal(isCashSubscriptionRequest({
    paymentMethod: 'CASH' as unknown as SubscriptionRequest['paymentMethod'],
    provider: 'manual',
  }), true);
  assert.equal(isCashSubscriptionRequest({ paymentMethod: 'wave', provider: 'wave' }), false);
});

test('cash subscription: offline filtering normalizes method and provider without replaying updates', () => {
  const previous = emptyDatabase();
  const aliased = {
    ...cashRequest('req_cash_alias'),
    // Simulate a legacy persisted value that is normalized at the boundary.
    paymentMethod: 'CASH' as unknown as SubscriptionRequest['paymentMethod'],
    provider: 'manual' as SubscriptionRequest['provider'],
  };
  const create = diffDatabases(
    previous,
    { ...previous, subscriptionRequests: [aliased] },
    'usr_owner',
  );
  assert.equal(create.filter((item) => item.entity === 'subscription').length, 1);

  const conflictingUpdate = { ...aliased, status: 'approved' as const };
  const update = diffDatabases(
    { ...previous, subscriptionRequests: [aliased] },
    { ...previous, subscriptionRequests: [conflictingUpdate] },
    'usr_owner',
  );
  assert.equal(update.filter((item) => item.entity === 'subscription').length, 0);
});
