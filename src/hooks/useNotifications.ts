import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppNotification } from '../lib/p2';
import { showPwaNotification } from '../lib/pwaNotifications';
import { sendServerNotification, type PushNotificationContext } from '../lib/serverNotifications';
import { usePushSubscription } from './usePushSubscription';

export type PushCategory = 'stock' | 'tickets' | 'support' | 'fleet' | 'trial';

export interface PushPreferences {
  enabled: boolean;
  stock: boolean;
  tickets: boolean;
  support: boolean;
  fleet: boolean;
  trial: boolean;
}

export const DEFAULT_PUSH_PREFERENCES: PushPreferences = {
  enabled: false,
  stock: true,
  tickets: true,
  support: true,
  fleet: true,
  trial: true,
};

const HISTORY_KEY = 'lavepro-notification-history-v1';
const READ_KEY = 'lavepro-notification-read-v1';
const PREFERENCES_KEY = 'lavepro-push-preferences-v1';

function stored<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const value = window.localStorage.getItem(key);
    return value ? JSON.parse(value) as T : fallback;
  } catch {
    return fallback;
  }
}

function store(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage is optional in private browsing.
  }
}

function categoryFor(notification: AppNotification): PushCategory {
  return notification.kind === 'ready' ? 'tickets' : notification.kind;
}

/** In-app alert history plus browser/PWA notification preferences. */
export function useNotifications(
  notifications: AppNotification[],
  context: PushNotificationContext = {},
) {
  const push = usePushSubscription(context);
  const [history, setHistory] = useState<AppNotification[]>(() => stored<AppNotification[]>(HISTORY_KEY, []));
  const [read, setRead] = useState<Set<string>>(() => new Set(stored<string[]>(READ_KEY, [])));
  const [preferences, setPreferences] = useState<PushPreferences>(() => ({
    ...DEFAULT_PUSH_PREFERENCES,
    ...stored<Partial<PushPreferences>>(PREFERENCES_KEY, {}),
  }));
  const [message, setMessage] = useState('');
  const pushRef = useRef(push);
  pushRef.current = push;
  const observed = useRef<Set<string>>(new Set());
  const hasBaseline = useRef(false);

  const deliver = useCallback(async (
    title: string,
    message: string,
    tag: string,
    kind: string,
  ): Promise<boolean> => {
    if (context.userId || context.stationId) {
      const result = await sendServerNotification({
        userId: context.userId,
        stationId: context.stationId,
        title,
        message,
        kind: kind === 'ready' ? 'ticket_ready' : kind === 'trial' ? 'trial_ending' : kind,
        channels: ['push'],
      });
      if (result.ok) return true;
    }
    // Le repli local est volontaire : hors ligne ou sans gateway, l'alerte
    // reste visible sur cet appareil sans bloquer la synchronisation ERP.
    return showPwaNotification(title, message, tag);
  }, [context.userId, context.stationId]);

  useEffect(() => {
    setHistory((previous) => {
      const byId = new Map(previous.map((notification) => [notification.id, notification]));
      notifications.forEach((notification) => {
        const existing = byId.get(notification.id);
        byId.set(notification.id, existing ? { ...notification, createdAt: existing.createdAt } : notification);
      });
      const next = [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const signature = (items: AppNotification[]) => items.map((item) => `${item.id}|${item.createdAt}|${item.message}|${item.severity}`).join('|');
      return signature(previous) === signature(next) ? previous : next;
    });

    const isBaseline = !hasBaseline.current && notifications.length > 0;
    const fresh = notifications.filter((notification) => !observed.current.has(notification.id));
    fresh.forEach((notification) => observed.current.add(notification.id));
    if (isBaseline) {
      hasBaseline.current = true;
      return;
    }
    if (notifications.length > 0) hasBaseline.current = true;
    if (!preferences.enabled || push.permission !== 'granted') return;
    fresh
      .filter((notification) => preferences[categoryFor(notification)])
      .forEach((notification) => {
        void deliver(notification.title, notification.message, notification.id, notification.kind);
      });
  }, [notifications, preferences, push.permission, deliver]);

  useEffect(() => { store(HISTORY_KEY, history); }, [history]);
  useEffect(() => { store(READ_KEY, [...read]); }, [read]);
  useEffect(() => { store(PREFERENCES_KEY, preferences); }, [preferences]);

  const enable = useCallback(async () => {
    const result = await pushRef.current.enable();
    setPreferences((previous) => ({ ...previous, enabled: result.ok }));
    setMessage(result.message);
    return result;
  }, []);

  const disable = useCallback(async () => {
    setPreferences((previous) => ({ ...previous, enabled: false }));
    await pushRef.current.disable();
    setMessage('Push Web désactivé sur cet appareil. L’historique des alertes reste disponible.');
  }, []);

  const toggleEnabled = useCallback(async (enabled: boolean) => {
    if (enabled) await enable();
    else await disable();
  }, [enable, disable]);

  const sendTest = useCallback(async () => {
    const shown = await deliver('LavePro CI', 'Les notifications de votre station fonctionnent.', 'test', 'test');
    setMessage(shown ? 'Notification de test envoyée.' : 'Autorisez les notifications ou réessayez lorsque le serveur est disponible.');
    return shown;
  }, [deliver]);

  const markRead = useCallback((id: string) => {
    setRead((previous) => new Set(previous).add(id));
  }, []);

  const markAllRead = useCallback(() => {
    setRead(new Set(history.map((notification) => notification.id)));
  }, [history]);

  const unread = useMemo(() => history.filter((notification) => !read.has(notification.id)), [history, read]);

  return {
    notifications,
    history,
    read,
    setRead,
    unread,
    unreadCount: unread.length,
    preferences,
    setPreferences,
    message,
    permission: push.permission,
    supported: push.supported,
    subscription: push.subscription,
    loading: push.loading,
    error: push.error,
    enable,
    disable,
    toggleEnabled,
    sendTest,
    markRead,
    markAllRead,
    show: push.show,
  };
}
