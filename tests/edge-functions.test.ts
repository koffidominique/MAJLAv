// @ts-nocheck
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

type Handler = (request: Request) => Promise<Response>;
const handlers = new Map<string, Handler>();
const environment = new Map<string, string>();
let loadingSlug = '';
let fetchMock: (input: string | URL | Request, init?: RequestInit) => Promise<Response> = async () => {
  throw new Error('fetch mock non configuré');
};

(globalThis as any).Deno = {
  env: { get: (key: string) => environment.get(key) },
  serve: (handler: Handler) => { handlers.set(loadingSlug, handler); },
};
(globalThis as any).fetch = (input: string | URL | Request, init?: RequestInit) => fetchMock(input, init);

const baseEnvironment: Record<string, string> = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'test-anon',
  SUPABASE_PUBLISHABLE_KEY: 'test-publishable',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-role',
  APP_URL: 'https://app.example.ci',
  WAVE_WEBHOOK_SECRET: 'test-wave-secret',
  WAVE_API_KEY: 'test-wave-api',
  ORANGE_MONEY_WEBHOOK_SECRET: 'test-orange-secret',
  MTN_MOMO_WEBHOOK_SECRET: 'test-mtn-secret',
  MOOV_MONEY_WEBHOOK_SECRET: 'test-moov-secret',
  SMS_WEBHOOK_URL: 'https://sms.example.ci/send',
  SMS_API_KEY: 'test-sms-key',
  SMS_FROM: '+225000000000',
  WEB_PUSH_API_URL: 'https://push.example.ci/send',
  WEB_PUSH_API_KEY: 'test-push-key',
  VAPID_PUBLIC_KEY: 'test-vapid-public',
  VAPID_PRIVATE_KEY: 'test-vapid-private',
  VAPID_SUBJECT: 'mailto:test@example.ci',
};
for (const [key, value] of Object.entries(baseEnvironment)) environment.set(key, value);

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
}
function hmac(secret: string, value: string): string {
  return createHmac('sha256', secret).update(value).digest('hex');
}
function request(url: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}
function urlOf(input: string | URL | Request): string {
  return typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
}
async function bodyOf(init?: RequestInit): Promise<any> {
  if (typeof init?.body !== 'string') return null;
  return JSON.parse(init.body);
}

async function loadHandlers() {
  for (const slug of ['mobile-money-webhook', 'invite-manager', 'send-notification', 'wave-checkout', 'cash-reference-transmission']) {
    loadingSlug = slug;
    await import(`../supabase/functions/${slug}/index.ts`);
    assert.ok(handlers.has(slug), `handler ${slug} non enregistré`);
  }
}

test('Edge Functions : signatures, invitations et notifications', async (t) => {
  await loadHandlers();
  const webhook = handlers.get('mobile-money-webhook')!;
  const invite = handlers.get('invite-manager')!;
  const notify = handlers.get('send-notification')!;
  const waveCheckout = handlers.get('wave-checkout')!;

  await t.test('wave-checkout refuse le mode cash-only avant tout appel réseau', async () => {
    environment.delete('CASH_ONLY_PAYMENTS');
    let calls = 0;
    fetchMock = async () => { calls += 1; return jsonResponse({}); };
    const response = await waveCheckout(request('https://example.supabase.co/functions/v1/wave-checkout', {
      plan: 'starter', reference: 'WV-cash-only-test',
    }, { Authorization: 'Bearer user-jwt' }));
    assert.equal(response.status, 403);
    assert.equal(calls, 0);
  });

  await t.test('wave-checkout exige un opt-out serveur explicite pour Wave', async () => {
    environment.set('CASH_ONLY_PAYMENTS', 'false');
    try {
      let calls = 0;
      fetchMock = async () => { calls += 1; return jsonResponse({}); };
      const response = await waveCheckout(request('https://example.supabase.co/functions/v1/wave-checkout', {
        plan: 'starter', reference: 'WV-explicit-opt-out',
      }));
      assert.equal(response.status, 401);
      assert.equal(calls, 0);
    } finally {
      environment.delete('CASH_ONLY_PAYMENTS');
    }
  });

  await t.test('Wave accepte une signature HMAC horodatée et appelle la RPC', async () => {
    const rawBody = JSON.stringify({ id: 'evt-wave-1', type: 'checkout.session.completed', data: { id: 'cs_1', client_reference: 'ref_1' } });
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = hmac('test-wave-secret', timestamp + rawBody);
    const calls: Array<{ url: string; init?: RequestInit; body: any }> = [];
    fetchMock = async (input, init) => {
      const url = urlOf(input);
      const body = await bodyOf(init);
      calls.push({ url, init, body });
      assert.ok(url.endsWith('/rest/v1/rpc/process_mobile_money_webhook'));
      return jsonResponse({ received: true, result: 'activated' });
    };
    const response = await webhook(request('https://example.supabase.co/functions/v1/mobile-money-webhook', rawBody, {
      'Wave-Signature': `t=${timestamp},v1=${signature}`,
    }));
    assert.equal(response.status, 200);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].body.p_provider, 'wave');
    assert.equal(calls[0].body.p_event_id, 'evt-wave-1');
    assert.equal(calls[0].init?.headers?.Authorization, 'Bearer test-service-role');
  });

  await t.test('Wave rejette une signature invalide ou expirée sans appel SQL', async () => {
    const rawBody = JSON.stringify({ id: 'evt-wave-2', type: 'checkout.session.completed' });
    let calls = 0;
    fetchMock = async () => { calls++; return jsonResponse({}); };
    const invalid = await webhook(request('https://example.supabase.co/functions/v1/mobile-money-webhook', rawBody, {
      'Wave-Signature': `t=${Math.floor(Date.now() / 1000)},v1=${'0'.repeat(64)}`,
    }));
    assert.equal(invalid.status, 401);
    const timestamp = (Math.floor(Date.now() / 1000) - 1000).toString();
    const expired = await webhook(request('https://example.supabase.co/functions/v1/mobile-money-webhook', rawBody, {
      'Wave-Signature': `t=${timestamp},v1=${hmac('test-wave-secret', timestamp + rawBody)}`,
    }));
    assert.equal(expired.status, 401);
    assert.equal(calls, 0);
  });

  for (const [provider, header, secret] of [
    ['orange_money', 'Orange-Signature', 'test-orange-secret'],
    ['mtn_momo', 'X-Callback-Signature', 'test-mtn-secret'],
    ['moov_money', 'Moov-Signature', 'test-moov-secret'],
  ] as const) {
    await t.test(`${provider} accepte sa signature HMAC configurable`, async () => {
      const rawBody = JSON.stringify({ event_id: `evt-${provider}`, type: 'payment.completed', data: { reference: 'ref_1' } });
      let receivedProvider = '';
      fetchMock = async (input, init) => {
        assert.ok(urlOf(input).endsWith('/rest/v1/rpc/process_mobile_money_webhook'));
        receivedProvider = (await bodyOf(init)).p_provider;
        return jsonResponse({ received: true, result: 'activated' });
      };
      const response = await webhook(request('https://example.supabase.co/functions/v1/mobile-money-webhook', rawBody, {
        [header]: hmac(secret, rawBody),
      }));
      assert.equal(response.status, 200);
      assert.equal(receivedProvider, provider);
    });
  }

  await t.test('invitation publique : jeton, email et expiration avant magic link', async () => {
    const calls: Array<{ url: string; body: any }> = [];
    fetchMock = async (input, init) => {
      const url = urlOf(input);
      const body = await bodyOf(init);
      calls.push({ url, body });
      if (url.includes('/rest/v1/manager_invites?')) {
        return jsonResponse([{ id: '11111111-1111-4111-8111-111111111111', email: 'invitee@example.ci', expires_at: new Date(Date.now() + 60000).toISOString() }]);
      }
      if (url.includes('/auth/v1/otp')) return jsonResponse({});
      throw new Error(`URL inattendue ${url}`);
    };
    const response = await invite(request('https://example.supabase.co/functions/v1/manager-invite', {
      mode: 'request', email: 'invitee@example.ci', inviteToken: 'token-123',
    }));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).sent, true);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].body.create_user, true);
    assert.equal(calls[1].body.data.invite_token, 'token-123');
    assert.ok(calls[1].url.includes('redirect_to='));
  });

  await t.test('invitation publique refuse une autre adresse sans envoyer d’OTP', async () => {
    let otpCalls = 0;
    fetchMock = async (input) => {
      const url = urlOf(input);
      if (url.includes('/auth/v1/otp')) otpCalls++;
      return jsonResponse([{ id: '11111111-1111-4111-8111-111111111111', email: 'other@example.ci', expires_at: new Date(Date.now() + 60000).toISOString() }]);
    };
    const response = await invite(request('https://example.supabase.co/functions/v1/manager-invite', {
      mode: 'request', email: 'invitee@example.ci', inviteToken: 'token-123',
    }));
    assert.equal(response.status, 404);
    assert.equal(otpCalls, 0);
  });

  await t.test('propriétaire : création côté service_role avec station autorisée', async () => {
    const ownerId = '11111111-1111-4111-8111-111111111111';
    const stationId = '22222222-2222-4222-8222-222222222222';
    let upsert: any = null;
    fetchMock = async (input, init) => {
      const url = urlOf(input);
      const body = await bodyOf(init);
      if (url.includes('/auth/v1/user')) return jsonResponse({ id: ownerId });
      if (url.includes('/rest/v1/stations?')) return jsonResponse([{ id: stationId }]);
      if (url.includes('/rest/v1/manager_invites?local_id=')) return jsonResponse([]);
      if (url.includes('/rest/v1/manager_invites?invite_token=')) return jsonResponse([]);
      if (url.includes('/rest/v1/manager_invites?on_conflict=local_id')) { upsert = body; return jsonResponse([{ id: '33333333-3333-4333-8333-333333333333' }]); }
      if (url.includes('/auth/v1/otp')) return jsonResponse({});
      throw new Error(`URL inattendue ${url}`);
    };
    const response = await invite(request('https://example.supabase.co/functions/v1/invite-manager', {
      stationId, role: 'manager', email: 'manager@example.ci', inviteToken: 'token-owner', localId: 'local-owner-1',
    }, { Authorization: 'Bearer user-jwt' }));
    assert.equal(response.status, 200);
    assert.equal(upsert.owner_id, ownerId);
    assert.equal(upsert.station_id, stationId);
    assert.equal(upsert.invite_token, 'token-owner');
    assert.ok((await response.json()).inviteLink.includes('token-owner'));
  });

  await t.test('SMS est refusé à un caissier avant création de notification', async () => {
    const userId = '44444444-4444-4444-8444-444444444444';
    const stationId = '55555555-5555-4555-8555-555555555555';
    let notificationCalls = 0;
    fetchMock = async (input) => {
      const url = urlOf(input);
      if (url.includes('/auth/v1/user')) return jsonResponse({ id: userId });
      if (url.includes('/rest/v1/profiles?')) return jsonResponse([{ role: 'cashier', owner_id: null }]);
      if (url.includes('/rest/v1/stations?')) return jsonResponse([{ id: stationId, owner_id: userId }]);
      if (url.includes('/rest/v1/notifications')) notificationCalls++;
      return jsonResponse([]);
    };
    const response = await notify(request('https://example.supabase.co/functions/v1/send-notification', {
      stationId, channels: ['sms'], to: '+2250700000000', title: 'Reçu', message: 'Test', kind: 'receipt',
    }, { Authorization: 'Bearer user-jwt' }));
    assert.equal(response.status, 403);
    assert.equal(notificationCalls, 0);
  });

  await t.test('propriétaire : adaptateur SMS configurable et journal sent', async () => {
    const userId = '44444444-4444-4444-8444-444444444444';
    const stationId = '55555555-5555-4555-8555-555555555555';
    const notificationId = '66666666-6666-4666-8666-666666666666';
    const deliveryId = '77777777-7777-4777-8777-777777777777';
    let providerPayload: any = null;
    let deliveryUpdate: any = null;
    fetchMock = async (input, init) => {
      const url = urlOf(input);
      const body = await bodyOf(init);
      if (url.includes('/auth/v1/user')) return jsonResponse({ id: userId });
      if (url.includes('/rest/v1/profiles?')) return jsonResponse([{ role: 'owner', owner_id: null }]);
      if (url.includes('/rest/v1/stations?')) return jsonResponse([{ id: stationId, owner_id: userId }]);
      if (url.includes('/rest/v1/notifications') && init?.method === 'POST') return jsonResponse([{ id: notificationId }]);
      if (url.includes('/rest/v1/notification_deliveries') && init?.method === 'POST') return jsonResponse([{ id: deliveryId }]);
      if (url.includes('/rest/v1/notification_deliveries?id=')) { deliveryUpdate = body; return jsonResponse([]); }
      if (url === 'https://sms.example.ci/send') { providerPayload = body; return jsonResponse({ ok: true }); }
      throw new Error(`URL inattendue ${url}`);
    };
    const response = await notify(request('https://example.supabase.co/functions/v1/send-notification', {
      stationId, channels: ['sms'], to: '+2250700000000', title: 'Reçu', message: 'Paiement reçu', kind: 'receipt',
    }, { Authorization: 'Bearer user-jwt' }));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).results[0].status, 'sent');
    assert.equal(providerPayload.to, '+2250700000000');
    assert.equal(providerPayload.message, 'Paiement reçu');
    assert.equal(deliveryUpdate.status, 'sent');
  });

  await t.test('Web Push utilise l’abonnement stocké et les clés VAPID serveur', async () => {
    const userId = '44444444-4444-4444-8444-444444444444';
    const stationId = '55555555-5555-4555-8555-555555555555';
    const notificationId = '66666666-6666-4666-8666-666666666666';
    const deliveryId = '77777777-7777-4777-8777-777777777777';
    let pushPayload: any = null;
    fetchMock = async (input, init) => {
      const url = urlOf(input);
      const body = await bodyOf(init);
      if (url.includes('/auth/v1/user')) return jsonResponse({ id: userId });
      if (url.includes('/rest/v1/profiles?')) return jsonResponse([{ role: 'owner', owner_id: null }]);
      if (url.includes('/rest/v1/stations?')) return jsonResponse([{ id: stationId, owner_id: userId }]);
      if (url.includes('/rest/v1/notifications') && init?.method === 'POST') return jsonResponse([{ id: notificationId }]);
      if (url.includes('/rest/v1/notification_deliveries') && init?.method === 'POST') return jsonResponse([{ id: deliveryId }]);
      if (url.includes('/rest/v1/push_subscriptions?')) return jsonResponse([{ endpoint: 'https://push.example.ci/subscription/1', p256dh: 'key', auth: 'auth', user_id: userId, station_id: stationId }]);
      if (url.includes('/rest/v1/push_subscriptions?endpoint=')) return jsonResponse([]);
      if (url.includes('/rest/v1/notification_deliveries?id=')) return jsonResponse([]);
      if (url === 'https://push.example.ci/send') { pushPayload = body; return jsonResponse({ ok: true }); }
      throw new Error(`URL inattendue ${url}`);
    };
    const response = await notify(request('https://example.supabase.co/functions/v1/send-notification', {
      stationId, channels: ['push'], title: 'Fin d’essai', message: 'Votre essai se termine', kind: 'trial_ending',
    }, { Authorization: 'Bearer user-jwt' }));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).results[0].status, 'sent');
    assert.equal(pushPayload.subscription.endpoint, 'https://push.example.ci/subscription/1');
    assert.equal(pushPayload.vapid.privateKey, 'test-vapid-private');
  });
});

test('cash reference Edge Function : serveur uniquement, métadonnées et confirmation provider', async (t) => {
  await loadHandlers();
  const handler = handlers.get('cash-reference-transmission')!;
  const actorId = '22222222-2222-4222-8222-222222222222';
  const ownerId = '11111111-1111-4111-8111-111111111111';
  const requestId = '44444444-4444-4444-8444-444444444444';
  const referenceId = '55555555-5555-4555-8555-555555555555';
  const operation = {
    reference: '0123456789', reference_id: referenceId, expires_at: '2026-12-20T00:00:00.000Z',
    owner_id: ownerId, duplicate: false,
  };
  const call = (body: Record<string, unknown>, token = 'Bearer user-jwt') => handler(request(
    'https://example.supabase.co/functions/v1/cash-reference-transmission', body, { Authorization: token },
  ));
  const authAndActor = (role = 'super_admin') => {
    fetchMock = async (input) => {
      const url = urlOf(input);
      if (url.includes('/auth/v1/user')) return jsonResponse({ id: actorId });
      if (url.includes('/rest/v1/profiles?')) return jsonResponse([{ id: actorId, role, status: 'active' }]);
      throw new Error(`URL inattendue ${url}`);
    };
  };

  await t.test('refuse un Owner avant toute opération SQL', async () => {
    let calls = 0;
    fetchMock = async (input) => {
      calls += 1;
      const url = urlOf(input);
      if (url.includes('/auth/v1/user')) return jsonResponse({ id: ownerId });
      if (url.includes('/rest/v1/profiles?')) return jsonResponse([{ id: ownerId, role: 'owner', status: 'active' }]);
      return jsonResponse({});
    };
    const response = await call({ action: 'issue', requestId });
    assert.equal(response.status, 403);
    assert.equal(calls, 2);
  });

  await t.test('refuse tout canal de remise manuelle avant l autentification', async () => {
    let calls = 0;
    fetchMock = async () => { calls += 1; return jsonResponse({}); };
    const response = await call({ action: 'transmit', requestId, channel: 'counter' });
    assert.equal(response.status, 400);
    assert.equal(calls, 0);
  });

  await t.test('ne retourne jamais le code lors de la confirmation et emission', async () => {
    authAndActor();
    let rpcBody: any = null;
    let rpcAuthorization = '';
    fetchMock = async (input, init) => {
      const url = urlOf(input);
      if (url.includes('/auth/v1/user')) return jsonResponse({ id: actorId });
      if (url.includes('/rest/v1/profiles?')) return jsonResponse([{ id: actorId, role: 'super_admin', status: 'active' }]);
      if (url.endsWith('/rest/v1/rpc/cash_reference_server_operation')) {
        rpcBody = await bodyOf(init);
        rpcAuthorization = String((init?.headers as Record<string, string>).Authorization);
        return jsonResponse(operation);
      }
      throw new Error(`URL inattendue ${url}`);
    };
    const response = await call({ action: 'issue', requestId });
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.transmission, 'provider_required');
    assert.equal(payload.deliveryStatus, 'generated');
    assert.equal('reference' in payload, false);
    assert.equal('code' in payload, false);
    assert.equal(rpcBody.p_create, true);
    assert.equal(rpcBody.p_actor_id, actorId);
    assert.equal(rpcAuthorization, 'Bearer test-service-role');
  });

  await t.test('confirme SMS seulement après une réponse provider explicite', async () => {
    let providerBody: any = null;
    let transmissionBody: any = null;
    fetchMock = async (input, init) => {
      const url = urlOf(input);
      if (url.includes('/auth/v1/user')) return jsonResponse({ id: actorId });
      if (url.includes('/rest/v1/profiles?id=eq.' + actorId)) return jsonResponse([{ id: actorId, role: 'super_admin', status: 'active' }]);
      if (url.includes('/rest/v1/profiles?id=eq.' + ownerId)) return jsonResponse([{ phone: '+2250700000000', email: 'owner@example.ci' }]);
      if (url.endsWith('/rest/v1/rpc/cash_reference_server_operation')) return jsonResponse(operation);
      if (url === 'https://sms.example.ci/send') {
        providerBody = await bodyOf(init);
        return jsonResponse({ id: 'sms-test-1' });
      }
      if (url.endsWith('/rest/v1/rpc/record_cash_reference_provider_transmission')) {
        transmissionBody = await bodyOf(init);
        return jsonResponse({ ok: true });
      }
      throw new Error(`URL inattendue ${url}`);
    };
    const response = await call({ action: 'transmit', requestId, channel: 'sms' });
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.transmission, 'provider_confirmed');
    assert.equal('reference' in payload, false);
    assert.match(providerBody.message, /0123456789/);
    assert.equal(transmissionBody.p_channel, 'sms');
    assert.equal(transmissionBody.p_provider_receipt, 'sms-test-1');
  });

  await t.test('n’enregistre pas une transmission si le provider ne confirme pas', async () => {
    let transmissionCalls = 0;
    fetchMock = async (input, init) => {
      const url = urlOf(input);
      if (url.includes('/auth/v1/user')) return jsonResponse({ id: actorId });
      if (url.includes('/rest/v1/profiles?id=eq.' + actorId)) return jsonResponse([{ id: actorId, role: 'super_admin', status: 'active' }]);
      if (url.includes('/rest/v1/profiles?id=eq.' + ownerId)) return jsonResponse([{ phone: '+2250700000000', email: 'owner@example.ci' }]);
      if (url.endsWith('/rest/v1/rpc/cash_reference_server_operation')) return jsonResponse(operation);
      if (url === 'https://sms.example.ci/send') return jsonResponse({});
      if (url.endsWith('/rest/v1/rpc/record_cash_reference_provider_transmission')) transmissionCalls += 1;
      return jsonResponse({});
    };
    const response = await call({ action: 'transmit', requestId, channel: 'sms' });
    assert.equal(response.status, 502);
    assert.equal(transmissionCalls, 0);
  });
});
