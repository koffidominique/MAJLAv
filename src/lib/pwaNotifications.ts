export type PushSetupResult = {
  ok: boolean;
  mode: 'local' | 'push' | 'unsupported';
  message: string;
};

function urlBase64ToUint8Array(value: string): ArrayBuffer {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes.buffer as ArrayBuffer;
}

export async function showPwaNotification(title: string, body: string, tag: string): Promise<boolean> {
  if (!('Notification' in window) || Notification.permission !== 'granted') return false;
  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.ready;
      await registration.showNotification(title, {
        body,
        tag,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        data: { url: window.location.href },
      });
      return true;
    }
  } catch {
    // Fall through to the Notification constructor for browsers without SW notifications.
  }
  try {
    new Notification(title, { body, tag, icon: '/pwa-192x192.png' });
    return true;
  } catch {
    return false;
  }
}

export async function disablePwaNotifications(): Promise<void> {
  if (typeof window === 'undefined') return;
  try { window.localStorage.removeItem('lavepro-push-subscription'); } catch { /* Storage is optional. */ }
  if (!('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (subscription) await subscription.unsubscribe();
  } catch {
    // Local preferences are disabled even if the browser cannot unsubscribe.
  }
}

export async function setupPwaNotifications(): Promise<PushSetupResult> {
  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    return { ok: false, mode: 'unsupported', message: 'Ce navigateur ne prend pas en charge les notifications PWA.' };
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { ok: false, mode: 'local', message: 'Autorisation de notification refusée. Vous pouvez la modifier dans les réglages du navigateur.' };
  }
  const vapidKey = import.meta.env?.VITE_VAPID_PUBLIC_KEY as string | undefined;
  if (vapidKey && 'PushManager' in window) {
    try {
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const subscription = existing || (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      }));
      // Keep a local copy as an offline fallback. usePushSubscription also
      // synchronizes it with Supabase when a user/station context is available.
      window.localStorage.setItem('lavepro-push-subscription', JSON.stringify(subscription.toJSON()));
      return {
        ok: true,
        mode: 'push',
        message: 'Push Web activé sur cet appareil. L’abonnement est conservé localement et synchronisé avec le backend si configuré.',
      };
    } catch {
      return { ok: false, mode: 'local', message: 'Push Web indisponible ; les alertes locales PWA restent activées.' };
    }
  }
  return {
    ok: true,
    mode: 'local',
    message: 'Notifications locales PWA activées. Configurez VITE_VAPID_PUBLIC_KEY et send-notification pour le push distant.',
  };
}
