import { useCallback, useEffect, useState } from 'react';
import {
  disablePwaNotifications,
  setupPwaNotifications,
  showPwaNotification,
  type PushSetupResult,
} from '../lib/pwaNotifications';
import {
  removePushSubscription,
  savePushSubscription,
  type PushNotificationContext,
} from '../lib/serverNotifications';

export type BrowserPermission = NotificationPermission | 'unsupported';
export type StoredPushSubscription = ReturnType<PushSubscription['toJSON']>;

function browserPermission(): BrowserPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

function storedSubscription(): StoredPushSubscription | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem('lavepro-push-subscription');
    return raw ? JSON.parse(raw) as StoredPushSubscription : null;
  } catch {
    return null;
  }
}

/** Browser permission + PushSubscription state, with an optional server sync. */
export function usePushSubscription(context: PushNotificationContext = {}) {
  const [permission, setPermission] = useState<BrowserPermission>(() => browserPermission());
  const [subscription, setSubscription] = useState<StoredPushSubscription | null>(storedSubscription);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setPermission(browserPermission());
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      setSubscription(storedSubscription());
      return;
    }
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const current = await registration?.pushManager.getSubscription();
      setSubscription(current ? current.toJSON() : storedSubscription());
    } catch {
      setSubscription(storedSubscription());
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'lavepro-push-subscription') setSubscription(storedSubscription());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [refresh]);

  const enable = useCallback(async (): Promise<PushSetupResult> => {
    setLoading(true);
    setError(null);
    try {
      const result = await setupPwaNotifications();
      setPermission(browserPermission());
      await refresh();
      if (result.ok && result.mode === 'push' && context.userId && 'serviceWorker' in navigator) {
        const registration = await navigator.serviceWorker.getRegistration();
        const current = await registration?.pushManager.getSubscription();
        if (current) {
          const saved = await savePushSubscription(current.toJSON(), context.userId, context.stationId);
          if (!saved.ok) setError(saved.message);
        }
      }
      if (!result.ok) setError(result.message);
      return result;
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Activation des notifications impossible.';
      setError(message);
      return { ok: false, mode: 'unsupported', message };
    } finally {
      setLoading(false);
    }
  }, [refresh, context.userId, context.stationId]);

  const disable = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const endpoint = subscription?.endpoint;
      await disablePwaNotifications();
      await removePushSubscription(endpoint, context.userId);
      setSubscription(null);
      setPermission(browserPermission());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Désactivation impossible.');
    } finally {
      setLoading(false);
    }
  }, [subscription, context.userId]);

  const show = useCallback((title: string, body: string, tag: string) =>
    showPwaNotification(title, body, tag), []);

  return {
    permission,
    supported: permission !== 'unsupported',
    subscription,
    loading,
    error,
    enable,
    disable,
    refresh,
    show,
  };
}
