import type { SyncEntity } from './entityMapper';

export type SyncAction = 'create' | 'update' | 'delete';
export type SyncItemStatus =
  | 'pending'
  | 'syncing'
  | 'processing'
  | 'retry'
  | 'synced'
  | 'conflict'
  | 'failed'
  | 'error';

export interface SyncMutationInput {
  entity: SyncEntity;
  action: SyncAction;
  label: string;
  payload: Record<string, unknown>;
  entityId?: string;
  userId?: string;
  stationId?: string;
  idempotencyKey?: string;
  maxRetries?: number;
  clientUpdatedAt?: string;
  baseUpdatedAt?: string;
}

export interface SyncQueueItem extends SyncMutationInput {
  id: string;
  entityId: string;
  /** Original local ID, preserved across temporary-to-UUID mappings. */
  localId?: string;
  userId?: string;
  stationId?: string;
  idempotencyKey?: string;
  clientUpdatedAt: string;
  createdAt: string;
  retries: number;
  maxRetries?: number;
  nextRetryAt?: string;
  status: SyncItemStatus;
  lastError?: string;
  /** A newer local mutation received while this entry is being sent. */
  followUp?: SyncMutationInput;
}
