import { supabase } from './supabase';

export interface PushNotificationContext {
  userId?: string;
  stationId?: string;
}

export interface ServerNotificationInput extends PushNotificationContext {
  title: string;
  message: string;
  kind: string;
  channels?: Array<'sms' | 'whatsapp' | 'push'>;
  to?: string;
}

export interface ServerNotificationResult {
  ok: boolean;
  message: string;
  data?: unknown;
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export interface StoredPushSubscription {
  endpoint?: string;
  keys?: { p256dh?: string; auth?: string };
}

/** Enregistre l'abonnement Push sans rendre le mode hors ligne dépendant du réseau. */
export async function savePushSubscription(
  subscription: StoredPushSubscription,
  userId: string | undefined,
  stationId?: string,
): Promise<ServerNotificationResult> {
  if (isOffline() || !supabase || !userId || !uuidPattern.test(userId)) {
    return { ok: false, message: 'Abonnement Push conservé localement.' };
  }
  const endpoint = subscription.endpoint ?? '';
  const p256dh = subscription.keys?.p256dh ?? '';
  const auth = subscription.keys?.auth ?? '';
  if (!endpoint.startsWith('https://') || !p256dh || !auth) {
    return { ok: false, message: 'Abonnement Push incomplet ; conservation locale.' };
  }
  try {
    const { error } = await supabase.from('push_subscriptions').upsert({
      user_id: userId,
      station_id: stationId && uuidPattern.test(stationId) ? stationId : null,
      endpoint,
      p256dh,
      auth,
      user_agent: typeof navigator === 'undefined' ? null : navigator.userAgent,
    }, { onConflict: 'endpoint' });
    return error
      ? { ok: false, message: 'Abonnement Push local ; synchronisation serveur indisponible.' }
      : { ok: true, message: 'Abonnement Push synchronisé.' };
  } catch {
    return { ok: false, message: 'Abonnement Push local ; synchronisation serveur indisponible.' };
  }
}

export async function removePushSubscription(
  endpoint: string | undefined,
  userId: string | undefined,
): Promise<void> {
  if (isOffline() || !supabase || !endpoint || !userId || !uuidPattern.test(userId)) return;
  try {
    await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint).eq('user_id', userId);
  } catch {
    // La désinscription locale reste effective même hors ligne.
  }
}

/**
 * Appelle l'endpoint serveur et signale seulement un envoi effectivement
 * accepté. L'appelant peut ainsi conserver sa notification PWA locale en repli.
 */
export async function sendServerNotification(
  input: ServerNotificationInput,
): Promise<ServerNotificationResult> {
  if (isOffline() || !supabase) return { ok: false, message: 'Notifications locales hors ligne.' };
  try {
    const { data, error } = await supabase.functions.invoke('send-notification', {
      body: {
        stationId: input.stationId || undefined,
        userId: input.userId || undefined,
        title: input.title,
        message: input.message,
        kind: input.kind,
        channels: input.channels ?? ['push'],
        to: input.to,
      },
    });
    if (error) return { ok: false, message: error.message || 'Envoi serveur indisponible.', data };
    const results = typeof data === 'object' && data && 'results' in data
      ? (data as { results?: Array<{ status?: string }> }).results
      : undefined;
    const sent = results?.some((result) => result.status === 'sent') ?? false;
    return sent
      ? { ok: true, message: 'Notification serveur envoyée.', data }
      : { ok: false, message: 'Aucun canal serveur disponible ; repli PWA local.', data };
  } catch {
    return { ok: false, message: 'Notifications locales ; serveur indisponible.' };
  }
}
