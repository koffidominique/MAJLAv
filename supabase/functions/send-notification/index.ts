const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

type Channel = 'sms' | 'whatsapp' | 'push';
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const phonePattern = /^\+[1-9]\d{7,14}$/;

function safeError(error: unknown): string {
  return error instanceof Error && error.message.startsWith('HTTP ')
    ? error.message.slice(0, 80)
    : 'Erreur du provider de notification.';
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (request.method !== 'POST') return json({ error: 'Méthode non autorisée.' }, 405);

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anonKey || !serviceKey) return json({ error: 'Configuration Supabase incomplète.' }, 503);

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

  const authorization = request.headers.get('Authorization') ?? '';
  const isServiceRole = authorization === `Bearer ${serviceKey}`;
  let userId = '';
  let profile: any = null;
  if (!isServiceRole) {
    if (!authorization) return json({ error: 'Authentification requise.' }, 401);
    const userResponse = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: authorization },
    });
    if (!userResponse.ok) return json({ error: 'Session invalide.' }, 401);
    const user = await userResponse.json();
    userId = String(user.id ?? '');
    const profiles = await rest(`/profiles?id=eq.${encodeURIComponent(userId)}&select=role,owner_id`);
    profile = profiles?.[0] ?? null;
    if (!profile) return json({ error: 'Profil introuvable.' }, 403);
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Corps JSON invalide.' }, 400);
  }
  const stationId = String(body.stationId ?? '');
  const requestedUserId = String(body.userId ?? '');
  if ((stationId && !uuidPattern.test(stationId)) || (requestedUserId && !uuidPattern.test(requestedUserId))) {
    return json({ error: 'Identifiant station ou utilisateur invalide.' }, 400);
  }
  if (!isServiceRole) {
    if (requestedUserId && requestedUserId !== userId) return json({ error: 'Destinataire non autorisé.' }, 403);
    userId = userId || requestedUserId;
  } else {
    userId = requestedUserId;
  }
  if (!stationId && !userId) return json({ error: 'Station ou destinataire requis.' }, 400);

  if (!isServiceRole) {
    if (!stationId && profile.role !== 'super_admin') {
      return json({ error: 'Une station est requise.' }, 403);
    }
    if (stationId && profile.role !== 'super_admin') {
      const stations = await rest(`/stations?id=eq.${encodeURIComponent(stationId)}&select=id,owner_id`);
      const station = stations?.[0];
      const allowed = station && (station.owner_id === userId || profile.owner_id === station.owner_id);
      if (!allowed) return json({ error: 'Accès à cette station refusé.' }, 403);
    }
  }

  const title = String(body.title ?? '').trim();
  const message = String(body.message ?? body.body ?? '').trim();
  const kind = String(body.kind ?? 'info').trim();
  if (title.length < 1 || title.length > 120 || message.length < 1 || message.length > 1000
    || !/^[a-z_]{1,40}$/.test(kind)) {
    return json({ error: 'Titre, message ou kind invalide.' }, 400);
  }
  const requestedChannels = Array.isArray(body.channels) ? body.channels : ['push'];
  const channels = [...new Set(requestedChannels.map(String))] as Channel[];
  if (!channels.length || channels.some((channel) => !['sms', 'whatsapp', 'push'].includes(channel))) {
    return json({ error: 'Canal de notification invalide.' }, 400);
  }
  if (!isServiceRole && channels.some((channel) => channel !== 'push')
    && profile.role !== 'owner' && profile.role !== 'super_admin') {
    return json({ error: 'Seul le propriétaire ou le webmaster peut envoyer des SMS/WhatsApp.' }, 403);
  }
  const to = String(body.to ?? '').trim();
  if (channels.some((channel) => channel !== 'push') && !phonePattern.test(to)) {
    return json({ error: 'Numéro de destination invalide (format E.164).' }, 400);
  }

  try {
    const inserted = await rest('/notifications', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        station_id: stationId || null,
        user_id: userId || null,
        title,
        body: message,
        kind,
        data: { channels, source: 'send-notification' },
      }),
    });
    const notificationId = inserted?.[0]?.id;
    if (!notificationId) throw new Error('Notification non créée');
    const results: Array<Record<string, unknown>> = [];

    const postProvider = async (endpoint: string, apiKey: string, payload: Record<string, unknown>) => {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    };

    for (const channel of channels) {
      const provider = channel === 'sms' ? 'sms-gateway'
        : channel === 'whatsapp' ? (Deno.env.get('WHATSAPP_PROVIDER') === 'meta' ? 'meta' : 'whatsapp-gateway')
          : 'web-push-gateway';
      const delivery = await rest('/notification_deliveries', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ notification_id: notificationId, channel, provider, status: 'pending' }),
      });
      const deliveryId = delivery?.[0]?.id;
      if (!deliveryId) throw new Error('Delivery non créé');
      try {
        if (channel === 'sms') {
          const endpoint = Deno.env.get('SMS_WEBHOOK_URL');
          const apiKey = Deno.env.get('SMS_API_KEY');
          if (!endpoint || !apiKey) throw new Error('SMS non configuré.');
          await postProvider(endpoint, apiKey, { to, from: Deno.env.get('SMS_FROM') ?? '', message });
        } else if (channel === 'whatsapp') {
          if (Deno.env.get('WHATSAPP_PROVIDER') === 'meta') {
            const phoneNumberId = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID');
            const token = Deno.env.get('WHATSAPP_ACCESS_TOKEN');
            if (!phoneNumberId || !token) throw new Error('WhatsApp Meta non configuré.');
            const graphVersion = Deno.env.get('WHATSAPP_GRAPH_API_VERSION') ?? 'v22.0';
            if (!/^v\d+\.\d+$/.test(graphVersion)) throw new Error('Version Graph WhatsApp invalide.');
            const response = await fetch(`https://graph.facebook.com/${encodeURIComponent(graphVersion)}/${encodeURIComponent(phoneNumberId)}/messages`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                messaging_product: 'whatsapp', to, type: 'text', text: { body: message },
              }),
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
          } else {
            const endpoint = Deno.env.get('WHATSAPP_WEBHOOK_URL');
            const apiKey = Deno.env.get('WHATSAPP_API_KEY');
            if (!endpoint || !apiKey) throw new Error('WhatsApp non configuré.');
            await postProvider(endpoint, apiKey, {
              to, from: Deno.env.get('WHATSAPP_FROM') ?? '', message,
            });
          }
        } else {
          const gateway = Deno.env.get('WEB_PUSH_API_URL');
          const apiKey = Deno.env.get('WEB_PUSH_API_KEY');
          const publicKey = Deno.env.get('VAPID_PUBLIC_KEY');
          const privateKey = Deno.env.get('VAPID_PRIVATE_KEY');
          if (!gateway || !apiKey || !publicKey || !privateKey) throw new Error('Web Push VAPID non configuré.');
          let subscriptions: any[] = [];
          if (isServiceRole && body.subscription) {
            subscriptions = [body.subscription];
          } else {
            const filters = userId
              ? `user_id=eq.${encodeURIComponent(userId)}`
              : `station_id=eq.${encodeURIComponent(stationId)}`;
            subscriptions = await rest(`/push_subscriptions?${filters}&select=endpoint,p256dh,auth,user_id,station_id`);
          }
          subscriptions = subscriptions.filter((subscription) =>
            typeof subscription.endpoint === 'string' && subscription.endpoint.startsWith('https://')
            && typeof subscription.p256dh === 'string' && typeof subscription.auth === 'string');
          if (!subscriptions.length) throw new Error('Aucun abonnement Web Push.');
          for (const subscription of subscriptions) {
            await postProvider(gateway, apiKey, {
              subscription: { endpoint: subscription.endpoint, p256dh: subscription.p256dh, auth: subscription.auth },
              payload: { title, body: message },
              vapid: {
                publicKey,
                privateKey,
                subject: Deno.env.get('VAPID_SUBJECT') ?? 'mailto:support@example.ci',
              },
            });
            if (subscription.user_id || subscription.station_id) {
              await rest(`/push_subscriptions?endpoint=eq.${encodeURIComponent(subscription.endpoint)}`, {
                method: 'PATCH', body: JSON.stringify({ last_used_at: new Date().toISOString() }),
              }).catch(() => undefined);
            }
          }
        }
        await rest(`/notification_deliveries?id=eq.${encodeURIComponent(deliveryId)}`, {
          method: 'PATCH', body: JSON.stringify({ status: 'sent', error: null }),
        });
        results.push({ channel, status: 'sent' });
      } catch (error) {
        const errorMessage = safeError(error);
        await rest(`/notification_deliveries?id=eq.${encodeURIComponent(deliveryId)}`, {
          method: 'PATCH', body: JSON.stringify({ status: 'failed', error: errorMessage }),
        }).catch(() => undefined);
        results.push({ channel, status: 'failed', error: errorMessage });
      }
    }
    return json({ notificationId, results });
  } catch {
    return json({ error: 'Envoi de notification impossible.' }, 500);
  }
});
