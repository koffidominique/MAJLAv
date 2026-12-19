import type { ERPDatabase } from '../types';
import { defaultStationPricing } from '../utils/p1';

/** Upgrade caches created before the P1 collections without losing local data. */
export function normalizeP1Database(db: ERPDatabase): ERPDatabase {
  return {
    ...db,
    stations: (db.stations ?? []).map((station) => ({
      ...station,
      pricing: station.pricing ?? defaultStationPricing(),
    })),
    cashSessions: db.cashSessions ?? [],
    expenses: db.expenses ?? [],
    payrollEntries: db.payrollEntries ?? [],
    managerInvites: db.managerInvites ?? [],
    paymentIntents: db.paymentIntents ?? [],
    fleetAccounts: db.fleetAccounts ?? [],
    fleetInvoices: db.fleetInvoices ?? [],
    auditEntries: db.auditEntries ?? [],
  };
}
