import { makeLogger } from '../_shared/logger';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, wave-signature, orange-signature, x-orange-signature, x-callback-signature, x-mtn-signature, x-moov-signature, moov-signature, x-mobile-money-provider',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...cors, 'Content-Type': 'application/json' },
});

type Provider = 'wave' | 'orange_money' | 'mtn_momo' | 'moov_money';
const providerHeaders: Record<Provider, string[]> = {
  wave: ['wave-signature'],
  orange_money: ['orange-signature', 'x-orange-signature'],
  mtn_momo: ['x-callback-signature', 'x-mtn-signature'],
  moov_money: ['x-moov-signature', 'moov-signature'],
};

function providerSecret(provider: Provider): string | undefined {
  if (provider === 'wave') return Deno.env.get('WAVE_WEBHOOK_SECRET');
  if (provider === 'orange_money') return Deno.env.get('ORANGE_MONEY_WEBHOOK_SECRET') ?? Deno.env.get('ORANGE_WEBHOOK_SECRET');
  if (provider === 'mtn_momo') return Deno.env.get('MTN_MOMO_WEBHOOK_SECRET') ?? Deno.env.get('MTN_WEBHOOK_SECRET');
  return Deno.env.get('MOOV_MONEY_WEBHOOK_SECRET') ?? Deno.env.get('MOOV_WEBHOOK_SECRET');
}

async function hmac(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const result = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(result)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function equalSignature(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

function normalizedExpected(value: string): string {
  const cleaned = value.replace(/^sha256=/i, '').trim();
  if (/^[a-f0-9]{64}$/i.test(cleaned)) return cleaned.toLowerCase();
  try {
    const raw = atob(cleaned);
    if (raw.length === 32) return Array.from(raw).map((char) => char.charCodeAt(0).toString(16).padStart(2, '0')).join('');
  } catch {
    // Un format non reconnu sera rejeté par l'appelant.
  }
  return '';
}

async function validSignature(provider: Provider, secret: string, header: string, rawBody: string): Promise<boolean> {
  const timestamp = header.match(/(?:^|,)t=(\d+)/)?.[1];
  if (provider === 'wave') {
    const expected = header.match(/(?:^|,)v1=([a-f0-9]{64})/i)?.[1];
    if (!timestamp || !expected) return false;
    const age = Math.floor(Date.now() / 1000) - Number(timestamp);
    if (age > 300 || age < -30) return false;
    return equalSignature(await hmac(secret, timestamp + rawBody), expected.toLowerCase());
  }

  // Orange/MTN/Moov peuvent envoyer hexadécimal ou base64. Si un timestamp
  // est fourni, il est vérifié et inclus dans le message signé.
  const expectedMatch = header.match(/v1=([A-Za-z0-9+/_=-]+)/i);
  const expected = normalizedExpected(expectedMatch?.[1] ?? header);
  if (!expected) return false;
  const candidates = [await hmac(secret, rawBody)];
  if (timestamp) {
    const age = Math.floor(Date.now() / 1000) - Number(timestamp);
    if (age > 300 || age < -30) return false;
    candidates.push(await hmac(secret, timestamp + rawBody));
  }
  return candidates.some((candidate) => equalSignature(candidate, expected));
}

function detectProvider(request: Request): Provider | null {
  const requested = request.headers.get('x-mobile-money-provider')?.trim().toLowerCase();
  const aliases: Record<string, Provider> = {
    wave: 'wave', orange: 'orange_money', orange_money: 'orange_money',
    mtn: 'mtn_momo', mtn_momo: 'mtn_momo', momo: 'mtn_momo',
    moov: 'moov_money', moov_money: 'moov_money',
  };
  if (requested) return aliases[requested] ?? null;
  for (const provider of Object.keys(providerHeaders) as Provider[]) {
    if (providerHeaders[provider].some((name) => request.headers.has(name))) return provider;
  }
  return null;
}

Deno.serve(async (request) => {
  const log = makeLogger('mobile-money-webhook', request);
  if (request.method === 'OPTIONS') {
    log.info('request.options', 'Preflight CORS');
    return new Response('ok', { headers: cors });
  }
  if (request.method !== 'POST') {
    log.warn('request.method_not_allowed', `Méthode ${request.method} refusée.`);
    return json({ error: 'Méthode non autorisée.' }, 405);
  }

  log.info('request.received', 'Réception d’un webhook mobile money.', {
    action: 'process_mobile_money_webhook',
    entity: 'payment_intent',
  });

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) {
    log.error('config.incomplete', 'Webhook non configuré.');
    return json({ error: 'Webhook non configuré.' }, 503);
  }
  const provider = detectProvider(request);
  const secret = provider ? providerSecret(provider) : undefined;
  if (!provider || !secret) {
    log.warn('provider.missing', 'Provider ou secret webhook manquant.');
    return json({ error: 'Provider ou secret webhook manquant.' }, 503);
  }
  log.info('provider.detected', `Provider détecté : ${provider}.`, {
    action: 'process_mobile_money_webhook',
    entity: 'payment_intent',
    extra: { provider },
  });

  const rest = async (path: string, init: RequestInit = {}) => {
    const result = await fetch(`${url}/rest/v1${path}`, {
      ...init,
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        ...init.headers,
      },
    });
    const text = await result.text();
    if (!result.ok) throw new Error(`Supabase ${result.status}: ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
  };

  const rawBody = await request.text();
  const signatureHeader = providerHeaders[provider]
    .map((name) => request.headers.get(name))
    .find((value): value is string => Boolean(value)) ?? '';
  if (!signatureHeader || !(await validSignature(provider, secret, signatureHeader, rawBody))) {
    log.warn('signature.invalid', 'Signature absente, expirée ou invalide.', {
      action: 'process_mobile_money_webhook',
      entity: 'payment_intent',
      extra: { provider },
    });
    return json({ error: 'Signature absente, expirée ou invalide.' }, 401);
  }
  log.info('signature.valid', 'Signature du webhook validée.', {
    action: 'process_mobile_money_webhook',
    entity: 'payment_intent',
    extra: { provider },
  });

  let event: any;
  try {
    event = JSON.parse(rawBody);
  } catch {
    log.warn('payload.invalid_json', 'Corps JSON invalide.', {
      action: 'process_mobile_money_webhook',
      entity: 'payment_intent',
      extra: { provider },
    });
    return json({ error: 'Corps JSON invalide.' }, 400);
  }
  if (!event || typeof event !== 'object' || Array.isArray(event)) {
    log.warn('payload.invalid_shape', 'Événement invalide.', {
      action: 'process_mobile_money_webhook',
      entity: 'payment_intent',
      extra: { provider },
    });
    return json({ error: 'Événement invalide.' }, 400);
  }
  const data = event.data && typeof event.data === 'object' && !Array.isArray(event.data) ? event.data : event;
  const eventId = String(event.id ?? event.event_id ?? data.id ?? '');
  const eventType = String(event.type ?? event.event ?? event.event_type ?? data.event ?? data.status ?? '');
  if (!eventId || eventId.length > 200 || !eventType || eventType.length > 200) {
    log.warn('payload.invalid_event', 'Identifiant ou type d’événement invalide.', {
      action: 'process_mobile_money_webhook',
      entity: 'payment_intent',
      extra: { provider, event_id: eventId, event_type: eventType },
    });
    return json({ error: 'Identifiant ou type d’événement invalide.' }, 400);
  }

  log.info('event.parsed', 'Événement parsé.', {
    action: 'process_mobile_money_webhook',
    entity: 'payment_intent',
    extra: { provider, event_id: eventId, event_type: eventType },
  });

  try {
    const result = await rest('/rpc/process_mobile_money_webhook', {
      method: 'POST',
      body: JSON.stringify({
        p_event_id: eventId,
        p_provider: provider,
        p_event_type: eventType,
        p_payload: event,
      }),
    });
    if (result?.retry) {
      log.warn('rpc.retry', 'Traitement temporaire impossible (retry demandé par le serveur).', {
        action: 'process_mobile_money_webhook',
        entity: 'payment_intent',
        extra: { provider, event_id: eventId, event_type: eventType },
      });
      return json({ error: 'Traitement temporaire impossible.', retry: true }, 500);
    }
    log.info('rpc.success', 'Événement traité avec succès.', {
      action: 'process_mobile_money_webhook',
      entity: 'payment_intent',
      extra: { provider, event_id: eventId, event_type: eventType },
    });
    return json(result ?? { received: true });
  } catch (error) {
    log.error('rpc.error', 'Traitement temporaire impossible.', {
      action: 'process_mobile_money_webhook',
      entity: 'payment_intent',
      extra: { provider, event_id: eventId, event_type: eventType },
    }, error, 500);
    return json({ error: 'Traitement temporaire impossible.' }, 500);
  }
});
