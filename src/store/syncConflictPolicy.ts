import type { SyncEntity } from './entityMapper';

/** Entities whose concurrent writes must never be auto-resolved. */
const FINANCIAL_SYNC_ENTITIES: ReadonlySet<SyncEntity> = new Set<SyncEntity>([
  'ticket',
  'cashSession',
  'expense',
  'payroll',
  'fleetInvoice',
  'paymentIntent',
]);

export function isFinancialSyncEntity(entity: SyncEntity): boolean {
  return FINANCIAL_SYNC_ENTITIES.has(entity);
}

export type SyncConflictResolution = 'local' | 'remote' | 'manual';

function parseTime(value: unknown): number {
  return typeof value === 'string' ? Date.parse(value) : NaN;
}

/**
 * Resolve a version conflict (the row moved between our read and our write).
 *
 * Financial entities always require a human decision: silently overwriting a
 * payment, cash session, expense, payroll entry, invoice or payment intent can
 * corrupt the ledger. Every other entity — including station preferences such
 * as branding, opening hours or pricing metadata — uses last-write-wins on the
 * client/write timestamps: the newer writer wins, the older one yields.
 */
export function resolveVersionConflict(input: {
  entity: SyncEntity;
  clientUpdatedAt: string;
  remoteUpdatedAt: unknown;
}): SyncConflictResolution {
  if (isFinancialSyncEntity(input.entity)) return 'manual';
  const remoteTime = parseTime(input.remoteUpdatedAt);
  const clientTime = parseTime(input.clientUpdatedAt);
  if (!Number.isFinite(remoteTime) || !Number.isFinite(clientTime)) return 'local';
  return remoteTime > clientTime ? 'remote' : 'local';
}