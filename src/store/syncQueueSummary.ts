import type { SyncEntity } from './entityMapper';
import type { SyncAction, SyncItemStatus, SyncQueueItem } from './syncTypes';

export const SYNC_ENTITY_LABELS: Record<SyncEntity, string> = {
  ticket: 'Tickets',
  bay: 'Baies',
  washer: 'Laveurs',
  inventory: 'Stock',
  loyalty: 'Fidélité',
  task: 'Tâches',
  station: 'Station & tarifs',
  subscription: 'Abonnements',
  support: 'Support',
  supportMessage: 'Messages support',
  cashSession: 'Sessions de caisse',
  expense: 'Dépenses',
  payroll: 'Paie',
  managerInvite: 'Invitations',
  paymentIntent: 'Paiements',
  fleetAccount: 'Comptes flotte',
  fleetInvoice: 'Factures flotte',
  auditEntry: 'Audit',
};

export const SYNC_ACTION_LABELS: Record<SyncAction, string> = {
  create: 'Création',
  update: 'Modification',
  delete: 'Suppression',
};

export interface SyncEntityBreakdown {
  entity: SyncEntity;
  label: string;
  count: number;
  amountFcfa: number | null;
}

export interface PendingSyncSummary {
  total: number;
  byStatus: {
    pending: number;
    syncing: number;
    retryableError: number;
    conflict: number;
    failed: number;
  };
  byAction: Record<SyncAction, number>;
  byEntity: SyncEntityBreakdown[];
  pendingTicketCount: number;
  pendingTicketNetFcfa: number;
  oldestCreatedAt: string | null;
  nextRetryAt: string | null;
  followUpCount: number;
  totalRetries: number;
  hasProblems: boolean;
}

export function isPendingSyncStatus(status: SyncItemStatus): boolean {
  return status !== 'synced';
}

export function isProblemSyncStatus(status: SyncItemStatus): boolean {
  return status === 'error' || status === 'failed' || status === 'conflict';
}

function toSafeInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.round(value));
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return Math.max(0, Math.round(parsed));
  }
  return null;
}

/** Extract an integer FCFA amount for display without mixing unrelated entity kinds. */
export function getSyncItemAmountFcfa(item: SyncQueueItem): number | null {
  const payload = item.payload ?? {};
  switch (item.entity) {
    case 'ticket': {
      const price = toSafeInt(payload.price);
      if (price === null) return null;
      const discount = toSafeInt(payload.discountAmount) ?? 0;
      return Math.max(0, price - discount);
    }
    case 'expense':
    case 'subscription':
    case 'fleetInvoice':
    case 'paymentIntent':
      return toSafeInt(payload.amount);
    case 'payroll':
      return toSafeInt(payload.netPay);
    default:
      return null;
  }
}

export function formatPendingAge(iso: string | null, nowMs = Date.now()): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '—';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return `À l’instant`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} h ${diffMin % 60} min`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} j`;
}

export function summarizePendingSyncQueue(items: SyncQueueItem[]): PendingSyncSummary {
  const pendingItems = items.filter((item) => isPendingSyncStatus(item.status));

  const byStatus = {
    pending: 0,
    syncing: 0,
    retryableError: 0,
    conflict: 0,
    failed: 0,
  };
  const byAction: Record<SyncAction, number> = {
    create: 0,
    update: 0,
    delete: 0,
  };
  const entityMap = new Map<SyncEntity, { count: number; amountSum: number; hasAmount: boolean }>();

  let pendingTicketCount = 0;
  let pendingTicketNetFcfa = 0;
  let oldestCreatedAt: string | null = null;
  let oldestMs = Infinity;
  let nextRetryAt: string | null = null;
  let nextRetryMs = Infinity;
  let followUpCount = 0;
  let totalRetries = 0;

  for (const item of pendingItems) {
    if (item.status === 'pending') byStatus.pending += 1;
    else if (item.status === 'syncing' || item.status === 'processing') byStatus.syncing += 1;
    else if (item.status === 'conflict') byStatus.conflict += 1;
    else if (item.status === 'failed') byStatus.failed += 1;
    else byStatus.retryableError += 1;

    if (item.action in byAction) byAction[item.action] += 1;
    if (item.followUp) followUpCount += 1;
    if (Number.isFinite(item.retries) && item.retries > 0) totalRetries += item.retries;

    const amount = item.action === 'delete' ? null : getSyncItemAmountFcfa(item);
    const currentEntity = entityMap.get(item.entity) ?? { count: 0, amountSum: 0, hasAmount: false };
    currentEntity.count += 1;
    if (amount !== null) {
      currentEntity.amountSum += amount;
      currentEntity.hasAmount = true;
    }
    entityMap.set(item.entity, currentEntity);

    if (item.entity === 'ticket') {
      pendingTicketCount += 1;
      if (amount !== null) pendingTicketNetFcfa += amount;
    }

    const createdMs = Date.parse(item.createdAt);
    if (Number.isFinite(createdMs) && createdMs < oldestMs) {
      oldestMs = createdMs;
      oldestCreatedAt = item.createdAt;
    }

    if (item.nextRetryAt && (item.status === 'error' || item.status === 'retry')) {
      const retryMs = Date.parse(item.nextRetryAt);
      if (Number.isFinite(retryMs) && retryMs < nextRetryMs) {
        nextRetryMs = retryMs;
        nextRetryAt = item.nextRetryAt;
      }
    }
  }

  const byEntity: SyncEntityBreakdown[] = Array.from(entityMap.entries())
    .map(([entity, stats]) => ({
      entity,
      label: SYNC_ENTITY_LABELS[entity] ?? entity,
      count: stats.count,
      amountFcfa: stats.hasAmount ? Math.round(stats.amountSum) : null,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'fr'));

  return {
    total: pendingItems.length,
    byStatus,
    byAction,
    byEntity,
    pendingTicketCount,
    pendingTicketNetFcfa: Math.round(pendingTicketNetFcfa),
    oldestCreatedAt,
    nextRetryAt,
    followUpCount,
    totalRetries,
    hasProblems: byStatus.retryableError > 0 || byStatus.conflict > 0 || byStatus.failed > 0,
  };
}
