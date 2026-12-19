import type { SyncEntity } from './entityMapper';

export type SyncAction = 'create' | 'update' | 'delete';
export type SyncItemStatus = 'pending' | 'syncing' | 'synced' | 'error';

export interface SyncMutationInput {
  entity: SyncEntity;
  action: SyncAction;
  label: string;
  payload: Record<string, unknown>;
  entityId?: string;
  clientUpdatedAt?: string;
  baseUpdatedAt?: string;
}

export interface SyncQueueItem extends SyncMutationInput {
  id: string;
  entityId: string;
  /** Original local ID, preserved across temporary-to-UUID mappings. */
  localId?: string;
  clientUpdatedAt: string;
  createdAt: string;
  retries: number;
  status: SyncItemStatus;
  lastError?: string;
  /** A newer local mutation received while this entry is being sent. */
  followUp?: SyncMutationInput;
}
