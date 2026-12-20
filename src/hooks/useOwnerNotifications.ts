import type { AppNotification } from '../lib/p2';
import { buildNotifications } from '../lib/p2';
import type { ERPDatabase, Station, UserAccount } from '../types';

interface OwnerNotificationsDeps {
  db: ERPDatabase;
  activeStation: Station | null;
  currentUser: UserAccount | null;
  nowMs: number;
}

/** Liste des notifications in-app dérivée de l'état ERP (badge du drawer). */
export function useOwnerNotifications({
  db,
  activeStation,
  currentUser,
  nowMs,
}: OwnerNotificationsDeps): AppNotification[] {
  return currentUser && activeStation ? buildNotifications(db, activeStation, currentUser, new Date(nowMs)) : [];
}
