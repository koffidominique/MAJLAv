import { makeLogger } from '../_shared/logger';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

async function hmac(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function applicationUrl(): string | null {
  const value = Deno.env.get('APP_URL');
  if (!value) return null;
  try {
    const url = new URL(value);
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return null;
    return value.replace(/\/$/, '');
  } catch {
    return null;
  }
}

// Fail closed: an omitted value keeps Wave disabled. Reactivating Wave requires
// an explicit CASH_ONLY_PAYMENTS=false on the server and a matching client change.
function cashOnlyPayments(): boolean {
  return Deno.env.get('CASH_ONLY_PAYMENTS')?.trim().toLowerCase() !== 'false';
}

Deno.serve(async (request) => {
  const log = makeLogger('wave-checkout', request);
  if (request.method === 'OPTIONS') {
    log.info('request.options', 'Preflight CORS');
    return new Response('ok', { headers: cors });
  }
  if (request.method !== 'POST') {
    log.warn('request.method_not_allowed', `Méthode ${request.method} refusée.`);
    return response({ error: 'Méthode non autorisée.' }, 405);
  }

  // This guard must remain before authentication, REST writes and Wave calls.
  if (cashOnlyPayments()) {
    log.warn('request.blocked_cash_only', 'Le Checkout Wave est désactivé en mode espèces.', { action: 'wave_checkout' });
    return response({ error: 'Le Checkout Wave est désactivé en mode espèces. Demandez une référence au webmaster.' }, 403);
  }

  try {
    log.info('request.received', 'Début du traitement du Checkout Wave.', { action: 'wave_checkout' });

    const url = Deno.env.get('SUPABASE_URL');
    const anonKey = Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const waveKey = Deno.env.get('WAVE_API_KEY');
    const appUrl = applicationUrl();
    if (!url || !anonKey || !serviceKey || !waveKey || !appUrl) {
      log.error('config.incomplete', 'Configuration Wave/Supabase serveur ou APP_URL incomplète.', { action: 'wave_checkout' });
      return response({ error: 'Configuration Wave/Supabase serveur ou APP_URL incomplète.' }, 503);
    }

    const authorization = request.headers.get('Authorization');
    if (!authorization) {
      log.warn('auth.missing', 'Authentification requise.');
      return response({ error: 'Authentification requise.' }, 401);
    }
    const userResponse = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: authorization },
    });
    if (!userResponse.ok) {
      log.warn('auth.invalid', 'Session utilisateur invalide.', { http_status: userResponse.status });
      return response({ error: 'Session utilisateur invalide.' }, 401);
    }
    const user = await userResponse.json();
    log.info('auth.ok', 'Utilisateur authentifié.', { userId: user.id, action: 'wave_checkout' });

    const body = await request.json();
    const plan = body.plan as 'starter' | 'pro';
    const reference = String(body.reference ?? '');
    if (!['starter', 'pro'].includes(plan) || !/^[A-Za-z0-9_-]{8,80}$/.test(reference)) {
      log.warn('payload.invalid', 'Offre ou référence invalide.', { action: 'wave_checkout', entity: 'payment_intent' });
      return response({ error: 'Offre ou référence invalide.' }, 400);
    }
    const localId = String(body.localId ?? crypto.randomUUID());
    const subscriptionRequestId = String(body.subscriptionRequestId ?? `sub_${reference}`);
    if (!/^[A-Za-z0-9_-]{1,120}$/.test(localId) || !/^[A-Za-z0-9_-]{1,120}$/.test(subscriptionRequestId)) {
      log.warn('payload.invalid_ids', 'Identifiant local invalide.', { action: 'wave_checkout', entity: 'payment_intent' });
      return response({ error: 'Identifiant local invalide.' }, 400);
    }
    const amount = plan === 'pro' ? 25000 : 10000;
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

    const profiles = await rest(`/profiles?select=plan&id&id=eq.${encodeURIComponent(user.id)}`);
    if (!profiles?.length) {
      log.warn('profile.missing', 'Profil utilisateur introuvable.', { userId: user.id, action: 'wave_checkout' });
      return response({ error: 'Profil utilisateur introuvable.' }, 403);
    }
    const currentPlan = profiles[0].plan ?? 'free_trial';

    // Local IDs are replay keys, not a way to overwrite another user's rows.
    const existingIntents = await rest(`/payment_intents?local_id=eq.${encodeURIComponent(localId)}&select=local_id,user_id,reference,status`);
    if (existingIntents?.length) {
      const row = existingIntents[0];
      if (row.user_id !== user.id || row.reference !== reference) {
        log.warn('intent.conflict_owner', 'Cet identifiant local appartient à une autre demande.', {
          userId: user.id, localId, reference, action: 'wave_checkout', entity: 'payment_intent',
        });
        return response({ error: 'Cet identifiant local appartient à une autre demande.' }, 409);
      }
      if (row.status !== 'pending') {
        log.warn('intent.already_processed', 'Cette demande de paiement est déjà traitée.', {
          userId: user.id, localId, reference, status: row.status, action: 'wave_checkout', entity: 'payment_intent',
        });
        return response({ error: 'Cette demande de paiement est déjà traitée.' }, 409);
      }
    }
    const referenceOwners = await rest(`/payment_intents?reference=eq.${encodeURIComponent(reference)}&select=local_id,user_id,status`);
    if (referenceOwners?.some((row: any) => row.user_id !== user.id || row.local_id !== localId)) {
      log.warn('reference.conflict', 'Cette référence de paiement existe déjà.', {
        userId: user.id, reference, action: 'wave_checkout', entity: 'payment_intent',
      });
      return response({ error: 'Cette référence de paiement existe déjà.' }, 409);
    }
    const existingRequests = await rest(`/subscription_requests?local_id=eq.${encodeURIComponent(subscriptionRequestId)}&select=local_id,user_id,payment_reference,status`);
    if (existingRequests?.length) {
      const row = existingRequests[0];
      if (row.user_id !== user.id || row.payment_reference !== reference || row.status !== 'pending') {
        log.warn('subscription_request.conflict', 'Cette demande d’abonnement ne peut pas être réutilisée.', {
          userId: user.id, subscriptionRequestId, reference, status: row.status, action: 'wave_checkout', entity: 'subscription_request',
        });
        return response({ error: 'Cette demande d’abonnement ne peut pas être réutilisée.' }, 409);
      }
    }

    const intentRow = {
      local_id: localId,
      user_id: user.id,
      reference,
      amount,
      currency: 'XOF',
      status: 'pending',
      plan,
      current_plan: currentPlan,
      started_at: new Date().toISOString(),
    };
    await rest('/payment_intents?on_conflict=local_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify(intentRow),
    });
    log.info('intent.created', 'Payment intent créé/enregistré.', {
      userId: user.id, localId, reference, amount, currency: 'XOF', action: 'wave_checkout', entity: 'payment_intent',
    });
    await rest('/subscription_requests?on_conflict=local_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({
        local_id: subscriptionRequestId,
        user_id: user.id,
        current_plan: currentPlan,
        requested_plan: plan,
        amount,
        payment_method: 'wave',
        payment_reference: reference,
        provider: 'wave',
        status: 'pending',
      }),
    });
    log.info('subscription_request.created', 'Subscription request créé/enregistré.', {
      userId: user.id, subscriptionRequestId, reference, amount, plan, action: 'wave_checkout', entity: 'subscription_request',
    });

    const checkoutBody = JSON.stringify({
      amount: String(amount),
      currency: 'XOF',
      client_reference: reference,
      success_url: `${appUrl}/?payment=success#subscription`,
      error_url: `${appUrl}/?payment=error#subscription`,
    });
    const headers: Record<string, string> = {
      Authorization: `Bearer ${waveKey}`,
      'Content-Type': 'application/json',
    };
    const signingSecret = Deno.env.get('WAVE_SIGNING_SECRET');
    if (signingSecret) {
      const timestamp = Math.floor(Date.now() / 1000).toString();
      headers['Wave-Signature'] = `t=${timestamp},v1=${await hmac(signingSecret, timestamp + checkoutBody)}`;
    }
    const waveResponse = await fetch('https://api.wave.com/v1/checkout/sessions', {
      method: 'POST', headers, body: checkoutBody,
    });
    const waveText = await waveResponse.text();
    if (!waveResponse.ok) {
      log.error('wave.rejected', `Wave a refusé le Checkout (${waveResponse.status}).`, {
        userId: user.id, reference, amount, action: 'wave_checkout', entity: 'payment_intent',
      }, undefined, waveResponse.status);
      return response({ error: `Wave a refusé le Checkout (${waveResponse.status}).` }, 502);
    }
    const session = JSON.parse(waveText);
    if (!session.id || !session.wave_launch_url) {
      log.error('wave.invalid_response', 'Réponse Wave invalide.', {
        userId: user.id, reference, action: 'wave_checkout', entity: 'payment_intent',
      });
      return response({ error: 'Réponse Wave invalide.' }, 502);
    }
    try {
      if (new URL(session.wave_launch_url).protocol !== 'https:') throw new Error('invalid URL');
    } catch {
      log.error('wave.invalid_url', 'Lien Wave invalide.', {
        userId: user.id, reference, action: 'wave_checkout', entity: 'payment_intent',
      });
      return response({ error: 'Lien Wave invalide.' }, 502);
    }
    await rest(`/payment_intents?reference=eq.${encodeURIComponent(reference)}&user_id=eq.${encodeURIComponent(user.id)}`, {
      method: 'PATCH', body: JSON.stringify({ checkout_session_id: session.id }),
    });
    await rest(`/subscription_requests?local_id=eq.${encodeURIComponent(subscriptionRequestId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ checkout_session_id: session.id, wave_launch_url: session.wave_launch_url }),
    });
    log.info('request.success', 'Checkout Wave créé avec succès.', {
      userId: user.id, reference, checkoutSessionId: session.id, action: 'wave_checkout', entity: 'payment_intent',
    });
    return response({ checkoutSessionId: session.id, waveLaunchUrl: session.wave_launch_url, reference });
  } catch (error) {
    log.error('request.error', 'Impossible de créer le Checkout Wave.', undefined, error, 500);
    return response({ error: 'Impossible de créer le Checkout Wave.' }, 500);
  }
});
