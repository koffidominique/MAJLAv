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

/**
 * Offline payments must be replayed through the pay_wash_ticket RPC (ledger
 * payment + cash movement + audit + idempotency). SQL rejects any direct
 * `paid` transition, and the payment method is owned by the RPC (cash only),
 * so both fields are stripped from the queued row and the payment intent is
 * returned separately for the caller to replay.
 */
export function prepareQueuedTicketRow(
  entity: SyncQueueItem['entity'],
  payload: Record<string, unknown>,
  row: Record<string, unknown>
): { row: Record<string, unknown>; wantsPayment: boolean } {
  if (entity !== 'ticket' || payload.paid !== true) {
    return { row, wantsPayment: false };
  }
  const cleaned: Record<string, unknown> = { ...row };
  delete cleaned.paid;
  delete cleaned.payment_method;
  delete cleaned.amount_paid;
  return { row: cleaned, wantsPayment: true };
}
