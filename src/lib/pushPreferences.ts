import type { AppNotification } from './p2';

export type PushCategory =
  | 'stock'
  | 'tickets'
  | 'support'
  | 'fleet'
  | 'trial'
  | 'cash'
  | 'cancellations'
  | 'subscription';

export interface PushPreferences {
  enabled: boolean;
  stock: boolean;
  tickets: boolean;
  support: boolean;
  fleet: boolean;
  trial: boolean;
  cash: boolean;
  cancellations: boolean;
  subscription: boolean;
}

export const DEFAULT_PUSH_PREFERENCES: PushPreferences = {
  enabled: false,
  stock: true,
  tickets: true,
  support: true,
  fleet: true,
  trial: true,
  cash: true,
  cancellations: true,
  subscription: true,
};

export function categoryFor(notification: AppNotification): PushCategory {
  if (notification.kind === 'ready' || notification.kind === 'assignment') return 'tickets';
  if (notification.kind === 'cancellation') return 'cancellations';
  if (notification.kind === 'cash') return 'cash';
  if (notification.kind === 'subscription') return 'subscription';
  return notification.kind;
}