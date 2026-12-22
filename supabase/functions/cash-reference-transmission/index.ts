import { makeLogger } from '../_shared/logger';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const phonePattern = /^\+[1-9]\d{7,14}$/;
const channels = ['sms', 'whatsapp', 'email'] as const;
type Channel = typeof channels[number];
const deliveryStatuses = ['generated', 'pending', 'communicated', 'not_transmitted'] as const;
type DeliveryStatus = typeof deliveryStatuses[number];

function safeMessage(error: unknown): string {
  // Do not include provider/Supabase response bodies: they can contain the
  // clear code, provider credentials, or other sensitive data.
  return error instanceof Error && error.message.startsWith('Cash:')
    ? error.message.slice(5, 180)
    : 'Le service serveur de transmission cash a échoué.';
}

function providerConfirmed(response: Response, payload: unknown): boolean {
  if (!response.ok) return false;
  if (!payload || typeof payload !== 'object') return false;
  const value = payload as Record<string, unknown>;
  const status = String(value.status ?? value.state ?? '').toLowerCase();
  return value.ok === true || value.success === true
    || ['accepted', 'sent', 'delivered', 'queued'].includes(status)
    || typeof value.id === 'string' || typeof value.message_id === 'string';
}

function providerReceipt(payload: unknown, status: number): string {
  if (payload && typeof payload === 'object') {
    const value = payload as Record<string, unknown>;
    const id = value.id ?? value.message_id ?? value.messageId;
    // A provider must return a receipt, never the activation code itself.
    if (typeof id === 'string' && !/^[0-9]{10}$/.test(id)
      && /^[A-Za-z0-9_.:-]{1,120}$/.test(id)) return id;
  }
  return `http_${status}`;
}

Deno.serve(async (request) => {
  const log = makeLogger('cash-reference-transmission', request);
  if (request.method === 'OPTIONS') {
    log.info('request.options', 'Preflight CORS');
    return new Response('ok', { headers: cors });
  }
  if (request.method !== 'POST') {
    log.warn('request.method_not_allowed', `Méthode ${request.method} refusée.`);
    return json({ error: 'Méthode non autorisée.' }, 405);
  }

  log.info('request.received', 'Réception d’une demande de transmission de référence cash.', {
    action: 'cash_reference_server_operation',
  });

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const authorization = request.headers.get('Authorization') ?? '';
  if (!url || !anonKey || !serviceKey) {
    log.error('config.incomplete', 'Configuration Supabase serveur incomplète.');
    return json({ error: 'Configuration Supabase serveur incomplète.' }, 503);
  }
  if (!authorization) {
    log.warn('auth.missing', 'Authentification requise.');
    return json({ error: 'Authentification requise.' }, 401);
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    log.warn('payload.invalid_json', 'Corps JSON invalide.');
    return json({ error: 'Corps JSON invalide.' }, 400);
  }
  const action = String(body.action ?? 'issue');
  const requestId = String(body.requestId ?? '');
  const channel = body.channel === null || body.channel === undefined ? '' : String(body.channel);
  const note = body.note === null || body.note === undefined ? null : String(body.note).trim();
  if (!['issue', 'transmit'].includes(action) || !uuidPattern.test(requestId)
    || (action === 'issue' && channel !== '')
    || (action === 'transmit' && !channels.includes(channel as Channel))
    || (note !== null && note.length > 500)) {
    log.warn('payload.invalid', 'Action, demande, canal provider ou note invalide.', {
      action: 'cash_reference_server_operation',
      extra: { requested_action: action, channel },
    });
    return json({ error: 'Action, demande, canal provider ou note invalide.' }, 400);
  }

  log.info('payload.valid', 'Requête validée.', {
    action: 'cash_reference_server_operation',
    entity: 'cash_reference',
    extra: { request_id: requestId, requested_action: action, channel },
  });

  const rest = async (path: string, init: RequestInit = {}, service = true) => {
    const key = service ? serviceKey : anonKey;
    const result = await fetch(`${url}/rest/v1${path}`, {
      ...init,
      headers: {
        apikey: key,
        Authorization: service ? `Bearer ${serviceKey}` : authorization,
        'Content-Type': 'application/json',
        ...init.headers,
      },
    });
    const text = await result.text();
    if (!result.ok) throw new Error(`Cash:Supabase ${result.status}`);
    return text ? JSON.parse(text) : null;
  };

  try {
    const userResponse = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: authorization },
    });
    if (!userResponse.ok) {
      log.warn('auth.invalid', 'Session utilisateur invalide.');
      return json({ error: 'Session utilisateur invalide.' }, 401);
    }
    const user = await userResponse.json();
    const actorId = String(user.id ?? '');
    if (!uuidPattern.test(actorId)) {
      log.warn('auth.invalid_actor', 'Session utilisateur invalide.');
      return json({ error: 'Session utilisateur invalide.' }, 401);
    }
    log.info('auth.ok', 'Utilisateur authentifié.', {
      action: 'cash_reference_server_operation',
      userId: actorId,
    });

    const profiles = await rest(`/profiles?id=eq.${encodeURIComponent(actorId)}&select=id,role,status`);
    const actor = profiles?.[0];
    if (!actor || actor.role !== 'super_admin' || actor.status !== 'active') {
      log.warn('auth.forbidden', 'Accès réservé à un Webmaster actif.', {
        action: 'cash_reference_server_operation',
        userId: actorId,
        extra: { role: actor?.role, status: actor?.status },
      });
      return json({ error: 'Accès réservé à un Webmaster actif.' }, 403);
    }

    // This RPC is service_role-only. It returns a clear code only for the
    // transmit operation, and only inside this server function. Issue returns
    // metadata without a code and never contacts a provider.
    const operation = await rest('/rpc/cash_reference_server_operation', {
      method: 'POST',
      body: JSON.stringify({
        p_request_id: requestId,
        p_note: note,
        p_actor_id: actorId,
        p_create: action === 'issue',
      }),
    });
    const referenceId = String(operation?.reference_id ?? '');
    const expiresAt = String(operation?.expires_at ?? '');
    const ownerId = String(operation?.owner_id ?? '');
    if (!uuidPattern.test(referenceId) || !expiresAt || !uuidPattern.test(ownerId)) {
      log.error('server.invalid_response', 'Réponse serveur invalide.', {
        action: 'cash_reference_server_operation',
        userId: actorId,
        entity: 'cash_reference',
        extra: { request_id: requestId },
      }, new Error('Cash:Réponse serveur invalide.'), 400);
      throw new Error('Cash:Réponse serveur invalide.');
    }
    const rawDeliveryStatus = String(operation?.delivery_status ?? (action === 'issue' ? 'generated' : 'pending'));
    const deliveryStatus = (deliveryStatuses.includes(rawDeliveryStatus as DeliveryStatus)
      ? rawDeliveryStatus : action === 'issue' ? 'generated' : 'pending') as DeliveryStatus;
    const metadata = {
      ok: true,
      requestId,
      referenceId,
      expiresAt,
      duplicate: Boolean(operation?.duplicate),
      deliveryStatus,
      transmission: (deliveryStatus === 'communicated' ? 'provider_confirmed' : 'provider_required') as
        'provider_required' | 'provider_confirmed',
    };

    // Confirmation of cash and issuance never sends the code. An already
    // communicated reference is also idempotent and is not sent a second time.
    if (action === 'issue' || deliveryStatus === 'communicated') {
      log.info('operation.done', 'Opération terminée (issue ou déjà communiquée).', {
        action: 'cash_reference_server_operation',
        userId: actorId,
        entity: 'cash_reference',
        extra: { request_id: requestId, reference_id: referenceId, delivery_status: deliveryStatus },
      });
      return json(metadata);
    }

    const code = typeof operation?.reference === 'string' ? operation.reference : '';
    if (!/^[0-9]{10}$/.test(code)) {
      log.error('server.missing_code', 'Code serveur absent pour la transmission.', {
        action: 'cash_reference_server_operation',
        userId: actorId,
        entity: 'cash_reference',
        extra: { request_id: requestId },
      }, new Error('Cash:Code serveur absent pour la transmission.'), 400);
      throw new Error('Cash:Code serveur absent pour la transmission.');
    }

    const ownerProfiles = await rest(`/profiles?id=eq.${encodeURIComponent(ownerId)}&select=phone,email`);
    const owner = ownerProfiles?.[0];
    const phone = String(owner?.phone ?? '').trim();
    const email = String(owner?.email ?? '').trim();
    // Le code de validation n'est jamais écrit dans les logs structurés.
    const providerMessage = `LavePro CI — votre code de validation à 10 chiffres est ${code}. Il expire le ${expiresAt} et est à usage unique.`;
    let providerUrl = '';
    let providerKey = '';
    let providerPayload: Record<string, unknown> = {};
    if (channel === 'sms') {
      providerUrl = Deno.env.get('SMS_WEBHOOK_URL') ?? '';
      providerKey = Deno.env.get('SMS_API_KEY') ?? '';
      if (!phonePattern.test(phone)) {
        log.warn('validation.invalid_phone', 'Téléphone Owner E.164 requis pour le SMS.', {
          action: 'cash_reference_server_operation',
          userId: actorId,
          entity: 'cash_reference',
          extra: { request_id: requestId, channel },
        });
        return json({ error: 'Téléphone Owner E.164 requis pour le SMS.' }, 400);
      }
      providerPayload = { to: phone, from: Deno.env.get('SMS_FROM') ?? '', message: providerMessage };
    } else if (channel === 'whatsapp') {
      if (Deno.env.get('WHATSAPP_PROVIDER') === 'meta') {
        const phoneNumberId = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID');
        const token = Deno.env.get('WHATSAPP_ACCESS_TOKEN');
        const graphVersion = Deno.env.get('WHATSAPP_GRAPH_API_VERSION') ?? 'v22.0';
        if (!phoneNumberId || !token || !/^v\d+\.\d+$/.test(graphVersion)) {
          log.error('config.whatsapp_not_configured', 'WhatsApp Meta n’est pas configuré.', {
            action: 'cash_reference_server_operation',
            userId: actorId,
            entity: 'cash_reference',
            extra: { request_id: requestId, channel },
          });
          return json({ error: 'WhatsApp Meta n’est pas configuré.' }, 503);
        }
        if (!phonePattern.test(phone)) {
          log.warn('validation.invalid_phone', 'Téléphone Owner E.164 requis pour WhatsApp.', {
            action: 'cash_reference_server_operation',
            userId: actorId,
            entity: 'cash_reference',
            extra: { request_id: requestId, channel },
          });
          return json({ error: 'Téléphone Owner E.164 requis pour WhatsApp.' }, 400);
        }
        providerUrl = `https://graph.facebook.com/${encodeURIComponent(graphVersion)}/${encodeURIComponent(phoneNumberId)}/messages`;
        providerKey = token;
        providerPayload = {
          messaging_product: 'whatsapp', to: phone, type: 'text', text: { body: providerMessage },
        };
      } else {
        providerUrl = Deno.env.get('WHATSAPP_WEBHOOK_URL') ?? '';
        providerKey = Deno.env.get('WHATSAPP_API_KEY') ?? '';
        if (!phonePattern.test(phone)) {
          log.warn('validation.invalid_phone', 'Téléphone Owner E.164 requis pour WhatsApp.', {
            action: 'cash_reference_server_operation',
            userId: actorId,
            entity: 'cash_reference',
            extra: { request_id: requestId, channel },
          });
          return json({ error: 'Téléphone Owner E.164 requis pour WhatsApp.' }, 400);
        }
        providerUrl = Deno.env.get('WHATSAPP_WEBHOOK_URL') ?? '';
        providerKey = Deno.env.get('WHATSAPP_API_KEY') ?? '';
        providerPayload = { to: phone, from: Deno.env.get('WHATSAPP_FROM') ?? '', message: providerMessage };
      }
    } else {
      providerUrl = Deno.env.get('CASH_EMAIL_WEBHOOK_URL') ?? '';
      providerKey = Deno.env.get('CASH_EMAIL_API_KEY') ?? '';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        log.warn('validation.invalid_email', 'E-mail Owner invalide.', {
          action: 'cash_reference_server_operation',
          userId: actorId,
          entity: 'cash_reference',
          extra: { request_id: requestId, channel },
        });
        return json({ error: 'E-mail Owner invalide.' }, 400);
      }
      providerPayload = { to: email, subject: 'LavePro CI — code de validation', message: providerMessage };
    }
    if (!providerUrl || !providerKey) {
      log.error('config.provider_not_configured', `Le provider ${channel} n’est pas configuré.`, {
        action: 'cash_reference_server_operation',
        userId: actorId,
        entity: 'cash_reference',
        extra: { request_id: requestId, channel },
      });
      return json({ error: `Le provider ${channel} n’est pas configuré.` }, 503);
    }

    const providerResponse = await fetch(providerUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${providerKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(providerPayload),
    });
    const providerText = await providerResponse.text();
    let providerResponsePayload: unknown = null;
    try { providerResponsePayload = providerText ? JSON.parse(providerText) : null; } catch { /* not JSON */ }
    if (!providerConfirmed(providerResponse, providerResponsePayload)) {
      log.error('provider.not_confirmed', `Le provider ${channel} n’a pas confirmé la transmission.`, {
        action: 'cash_reference_server_operation',
        userId: actorId,
        entity: 'cash_reference',
        extra: { request_id: requestId, channel },
      }, undefined, providerResponse.status);
      return json({ error: `Le provider ${channel} n’a pas confirmé la transmission.` }, 502);
    }
    const receipt = await rest('/rpc/record_cash_reference_provider_transmission', {
      method: 'POST',
      body: JSON.stringify({
        p_request_id: requestId,
        p_channel: channel,
        p_actor_id: actorId,
        p_provider_receipt: providerReceipt(providerResponsePayload, providerResponse.status),
      }),
    });
    if (receipt && typeof receipt === 'object' && (receipt as { ok?: boolean }).ok === false) {
      log.error('server.receipt_failed', 'Le statut provider n’a pas pu être enregistré.', {
        action: 'cash_reference_server_operation',
        userId: actorId,
        entity: 'cash_reference',
        extra: { request_id: requestId, channel },
      });
      return json({ error: 'Le statut provider n’a pas pu être enregistré.' }, 502);
    }
    log.info('operation.success', 'Référence cash transmise et statut enregistré.', {
      action: 'cash_reference_server_operation',
      userId: actorId,
      entity: 'cash_reference',
      extra: { request_id: requestId, reference_id: referenceId, channel, delivery_status: 'communicated' },
    });
    return json({ ...metadata, deliveryStatus: 'communicated', transmission: 'provider_confirmed' });
  } catch (error) {
    log.error('operation.error', safeMessage(error), {
      action: 'cash_reference_server_operation',
      entity: 'cash_reference',
    }, error, 400);
    return json({ error: safeMessage(error) }, 400);
  }
});
