import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  isCashPaymentMethod,
  isCashSubscriptionRequest,
  containsCashReferenceCode,
  isValidCashReference,
  normalizeCashReference,
  planPrice,
  redactCashReferenceText,
} from '../src/lib/cashSubscriptionUtils.ts';
import { diffDatabases } from '../src/store/databaseDiff.ts';
import { toSupabaseRow } from '../src/store/entityMapper.ts';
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
  assert.equal(containsCashReferenceCode('Code 0123456789'), true);
  assert.equal(containsCashReferenceCode('0123456789'), true);
  assert.equal(containsCashReferenceCode('Code 0482 917365'), true);
  assert.equal(containsCashReferenceCode('Code 0482-917365'), true);
  assert.equal(containsCashReferenceCode('Téléphone 0700000000'), false);
  assert.equal(containsCashReferenceCode('Téléphone 07 00 00 00 00'), false);
  assert.equal(containsCashReferenceCode('Référence CSH-0123456789ABCDEF0123456789ABCDEF'), false);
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

test('cash subscription: support chat preserves its request link and sender identity', () => {
  const previous = emptyDatabase();
  const requestId = '11111111-1111-4111-8111-111111111111';
  const ticket: ERPDatabase['supportTickets'][number] = {
    id: 'sup_cash_chat',
    localId: 'sup_cash_chat',
    userId: 'usr_owner',
    subscriptionRequestId: requestId,
    ownerName: 'Owner',
    stationName: 'Station',
    subject: 'Souscription espèces',
    priority: 'normal',
    status: 'open',
    createdAt: '2026-12-19T00:00:00.000Z',
    updatedAt: '2026-12-19T00:00:00.000Z',
    messages: [{
      id: 'msg_cash_chat',
      localId: 'msg_cash_chat',
      ticketId: 'sup_cash_chat',
      senderRole: 'owner',
      senderName: 'Owner',
      body: 'Bonjour, je souhaite confirmer ma demande.',
      createdAt: '2026-12-19T00:00:00.000Z',
    }],
  };
  const changes = diffDatabases(
    previous,
    { ...previous, supportTickets: [ticket] },
    'usr_owner',
  );
  const support = changes.find((item) => item.entity === 'support');
  const message = changes.find((item) => item.entity === 'supportMessage');
  assert.equal(support?.payload.subscriptionRequestId, requestId);
  assert.equal(message?.payload.senderId, 'usr_owner');
  assert.equal(message?.payload.ticketId, 'sup_cash_chat');
  assert.equal(message?.payload.localId, 'msg_cash_chat');
  assert.equal(message?.label.includes(ticket.subject), false);
  assert.equal(message?.label.includes('msg_cash_chat'), true);
  assert.equal(toSupabaseRow('support', support?.payload ?? {}).subscription_request_id, requestId);
  assert.equal(toSupabaseRow('supportMessage', message?.payload ?? {}).sender_id, 'usr_owner');
  assert.equal('messages' in (support?.payload ?? {}), false);
  assert.equal('ownerName' in (support?.payload ?? {}), false);
  assert.equal('senderName' in (message?.payload ?? {}), false);

  const reply: ERPDatabase['supportTickets'][number]['messages'][number] = {
    id: 'msg_cash_reply',
    localId: 'msg_cash_reply',
    ticketId: ticket.id,
    senderId: 'usr_owner',
    senderRole: 'owner',
    senderName: 'Owner',
    body: 'Je réponds dans le fil privé.',
    createdAt: '2026-12-19T00:01:00.000Z',
    updatedAt: '2026-12-19T00:01:00.000Z',
  };
  const replied = { ...ticket, messages: [...ticket.messages, reply] };
  const replyChanges = diffDatabases(
    { ...previous, supportTickets: [ticket] },
    { ...previous, supportTickets: [replied] },
    'usr_owner',
  );
  assert.equal(replyChanges.some((item) => item.entity === 'support'), false);
  assert.equal(replyChanges.filter((item) => item.entity === 'supportMessage').length, 1);
  assert.equal(replyChanges[0]?.action, 'create');
  assert.equal(replyChanges[0]?.payload.localId, 'msg_cash_reply');

  const edited = {
    ...ticket,
    messages: [{ ...ticket.messages[0]!, body: 'Modification interdite' }],
  };
  assert.equal(diffDatabases(
    { ...previous, supportTickets: [ticket] },
    { ...previous, supportTickets: [edited] },
    'usr_owner',
  ).length, 0);
  assert.equal(diffDatabases(
    { ...previous, supportTickets: [ticket] },
    { ...previous, supportTickets: [{ ...ticket, messages: [] }] },
    'usr_owner',
  ).length, 0);

  const unsafeTicket = {
    ...ticket,
    messages: [{ ...ticket.messages[0]!, body: 'Code 0123456789' }],
  };
  const unsafeChanges = diffDatabases(
    emptyDatabase(),
    { ...emptyDatabase(), supportTickets: [unsafeTicket] },
    'usr_owner',
  );
  assert.equal(unsafeChanges.some((item) => item.entity === 'supportMessage'), false);
  assert.equal(JSON.stringify(unsafeChanges).includes('0123456789'), false);

  const unsafeSubjectChanges = diffDatabases(
    emptyDatabase(),
    { ...emptyDatabase(), supportTickets: [{ ...ticket, subject: 'Code 0123456789', messages: [] }] },
    'usr_owner',
  );
  assert.equal(unsafeSubjectChanges.length, 0);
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
