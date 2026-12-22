import type { ERPDatabase } from '../types';
import { isSupabaseConfigured } from '../lib/supabase';
import { normalizeP1Database } from './p1Database';

/**
 * Base vide utilisée en production. Les données de démonstration ne sont
 * chargées que dans le bundle de développement (voir getSeedDatabase).
 */
export const INITIAL_DB: ERPDatabase = {
  users: [],
  stations: [],
  bays: [],
  washers: [],
  tickets: [],
  inventory: [],
  clients: [],
  tasks: [],
  subscriptionRequests: [],
  cashSessions: [],
  expenses: [],
  payrollEntries: [],
  attendances: [],
  washerPerformances: [],
  managerInvites: [],
  paymentIntents: [],
  supportTickets: [],
  fleetAccounts: [],
  fleetInvoices: [],
  auditEntries: [],
};

/** Remove legacy local-auth demo records when a production cache is upgraded. */
export function sanitizeDatabaseForEnvironment(db: ERPDatabase): ERPDatabase {
  db = normalizeP1Database(db);
  const users = db.users.map((user) => {
    const copy = { ...user } as unknown as Record<string, unknown>;
    // Migration for caches written by the former local-demo authenticator.
    // Match password-like legacy fields without retaining any local credential.
    for (const key of Object.keys(copy)) {
      if (key.toLowerCase().includes('password')) delete copy[key];
    }
    return copy as unknown as ERPDatabase['users'][number];
  });
  const scrubbed = { ...db, users };
  if (import.meta.env?.DEV && !isSupabaseConfigured) return scrubbed;
  const legacyUserIds = new Set(
    db.users.filter((user) => user.id.startsWith('usr_')).map((user) => user.id)
  );
  if (legacyUserIds.size === 0) return scrubbed;
  const legacyStationIds = new Set(
    db.stations.filter((station) => legacyUserIds.has(station.ownerId)).map((station) => station.id)
  );
  const keepStation = (stationId: string) => !legacyStationIds.has(stationId);
  return {
    ...scrubbed,
    users: scrubbed.users.filter((user) => !legacyUserIds.has(user.id)),
    stations: db.stations.filter((station) => !legacyUserIds.has(station.ownerId)),
    bays: db.bays.filter((bay) => keepStation(bay.stationId)),
    washers: db.washers.filter((washer) => keepStation(washer.stationId)),
    tickets: db.tickets.filter((ticket) => keepStation(ticket.stationId)),
    inventory: db.inventory.filter((item) => keepStation(item.stationId)),
    clients: db.clients.filter((client) => keepStation(client.stationId)),
    tasks: db.tasks.filter((task) => keepStation(task.stationId)),
    subscriptionRequests: db.subscriptionRequests.filter((request) => !legacyUserIds.has(request.userId)),
    supportTickets: db.supportTickets.filter((ticket) => !legacyUserIds.has(ticket.userId)),
  };
}

export async function getSeedDatabase(): Promise<ERPDatabase> {
  if (!import.meta.env?.DEV || isSupabaseConfigured) return INITIAL_DB;
  // @vite-ignore keeps the demo dataset out of production bundles. Vite's dev
  // server still resolves this relative TypeScript module in development.
  const { DEMO_DB } = await import(/* @vite-ignore */ './devSeedData.ts');
  return DEMO_DB;
}
