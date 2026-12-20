import { replaceIdReferences } from './entityMapper';
import type { SyncQueueItem } from './syncTypes';

export function resolveQueuedItem(
  item: SyncQueueItem,
  mappings: Record<string, string>
): SyncQueueItem {
  return {
    ...item,
    entityId: mappings[item.entityId] ?? item.entityId,
    payload: replaceIdReferences(item.payload, mappings),
  };
}
