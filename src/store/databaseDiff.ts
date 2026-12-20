import type { ERPDatabase, SupportMessage, SupportTicket } from '../types';
import { containsCashReferenceCode } from '../lib/cashSubscriptionUtils';
import { isUuid, type SyncEntity } from './entityMapper';
import type { SyncAction, SyncMutationInput } from './syncTypes';

interface CollectionConfig {
  key: Exclude<keyof ERPDatabase, 'users'>;
  entity: SyncEntity;
  singular: string;
}

const COLLECTIONS: CollectionConfig[] = [
  { key: 'stations', entity: 'station', singular: 'station' },
  { key: 'bays', entity: 'bay', singular: 'baie' },
  { key: 'washers', entity: 'washer', singular: 'laveur' },
  { key: 'tickets', entity: 'ticket', singular: 'ticket' },
  { key: 'inventory', entity: 'inventory', singular: 'stock' },
  { key: 'clients', entity: 'loyalty', singular: 'fidélité' },
  { key: 'tasks', entity: 'task', singular: 'tâche' },
  { key: 'subscriptionRequests', entity: 'subscription', singular: 'demande d’abonnement' },
  { key: 'supportTickets', entity: 'support', singular: 'demande support' },
  { key: 'cashSessions', entity: 'cashSession', singular: 'session de caisse' },
  { key: 'expenses', entity: 'expense', singular: 'dépense' },
  { key: 'payrollEntries', entity: 'payroll', singular: 'versement de paie' },
  { key: 'managerInvites', entity: 'managerInvite', singular: 'invitation' },
  { key: 'paymentIntents', entity: 'paymentIntent', singular: 'paiement' },
  { key: 'fleetAccounts', entity: 'fleetAccount', singular: 'société flotte' },
  { key: 'fleetInvoices', entity: 'fleetInvoice', singular: 'relevé flotte' },
  { key: 'auditEntries', entity: 'auditEntry', singular: 'entrée d’audit' },
];

const ENTITY_ORDER: Record<SyncEntity, number> = {
  station: 0,
  bay: 1,
  washer: 2,
  ticket: 3,
  inventory: 4,
  loyalty: 5,
  task: 6,
  subscription: 7,
  support: 8,
  supportMessage: 9,
  cashSession: 10,
  expense: 11,
  payroll: 12,
  managerInvite: 13,
  paymentIntent: 14,
  fleetAccount: 15,
  fleetInvoice: 16,
  auditEntry: 17,
};

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function withoutMessages(ticket: SupportTicket): Record<string, unknown> {
  const { messages: _messages, ...rest } = ticket;
  return rest as Record<string, unknown>;
}

function supportPayload(ticket: SupportTicket, action: SyncAction): Record<string, unknown> {
  const payload = withoutMessages(ticket);
  // These are display-only fields reconstructed from profiles/stations.
  delete payload.ownerName;
  delete payload.stationName;
  if (action === 'delete' && containsCashReferenceCode(String(payload.subject ?? ''))) {
    payload.subject = '[sujet masqué]';
  }
  return payload;
}

function hasUnsafeSupportSubject(ticket: SupportTicket): boolean {
  return containsCashReferenceCode(ticket.subject);
}

/** Cash chat metadata is server-owned for its owner; only appends are allowed. */
function isOwnerCashTicket(ticket: SupportTicket, currentUserId: string | null): boolean {
  return Boolean(ticket.subscriptionRequestId) && ticket.userId === currentUserId;
}

function messagePayload(
  message: SupportMessage,
  ticketId: string,
  currentUserId: string | null,
  nowIso: string,
  action: SyncAction
): Record<string, unknown> {
  const { senderName: _senderName, ...messageData } = message;
  return {
    ...messageData,
    // A delete only needs identifiers and concurrency metadata. Never retain
    // a sensitive body in the offline queue just because it is being removed.
    body: action === 'delete' ? '[message supprimé]' : message.body,
    id: message.id,
    localId: message.localId ?? message.id,
    ticketId: message.ticketId ?? ticketId,
    senderId: message.senderId ?? currentUserId ?? undefined,
    updatedAt: action === 'create' ? message.updatedAt ?? message.createdAt ?? nowIso : nowIso,
  } as Record<string, unknown>;
}

/**
 * Compare two snapshots and produce a complete, ordered CRUD journal.
 * Full payloads are intentional: replaying an update never loses fields which
 * were edited on another device while the device was offline.
 */
export function diffDatabases(
  previous: ERPDatabase,
  next: ERPDatabase,
  currentUserId: string | null
): SyncMutationInput[] {
  const forward: SyncMutationInput[] = [];
  const backward: SyncMutationInput[] = [];
  const nowIso = new Date().toISOString();
  const blockedSupportTicketIds = new Set(
    next.supportTickets.filter(hasUnsafeSupportSubject).map((ticket) => ticket.id),
  );

  for (const config of COLLECTIONS) {
    const beforeRows = (previous[config.key] ?? []) as unknown as Array<Record<string, unknown> & { id: string }>;
    const afterRows = (next[config.key] ?? []) as unknown as Array<Record<string, unknown> & { id: string }>;
    const beforeById = new Map(beforeRows.map((row) => [row.id, row]));
    const afterById = new Map(afterRows.map((row) => [row.id, row]));

    for (const row of afterRows) {
      const before = beforeById.get(row.id);
      if (config.entity === 'support' && blockedSupportTicketIds.has(row.id)) continue;
      if (!before) {
        const stationId = typeof row.stationId === 'string' ? row.stationId : undefined;
        forward.push({
          entity: config.entity,
          action: 'create',
          entityId: row.id,
          userId: currentUserId ?? undefined,
          stationId,
          idempotencyKey: `${config.entity}:create:${row.id}`,
          label: config.entity === 'support'
            ? `Création ${config.singular} · ${row.id}`
            : `Création ${config.singular} · ${String(row.name ?? row.title ?? row.subject ?? row.ticketNumber ?? row.id)}`,
          payload: config.entity === 'support'
            ? { ...supportPayload(row as unknown as SupportTicket, 'create'), updatedAt: row.updatedAt ?? nowIso }
            : { ...row, updatedAt: row.updatedAt ?? nowIso } as Record<string, unknown>,
          clientUpdatedAt: nowIso,
          baseUpdatedAt: undefined,
        });
      } else if (
        !sameValue(
          config.entity === 'support' ? withoutMessages(before as unknown as SupportTicket) : before,
          config.entity === 'support' ? withoutMessages(row as unknown as SupportTicket) : row
        )
      ) {
        if (config.entity === 'support'
          && isOwnerCashTicket(row as unknown as SupportTicket, currentUserId)) continue;
        const stationId = typeof row.stationId === 'string' ? row.stationId : undefined;
        forward.push({
          entity: config.entity,
          action: 'update',
          entityId: row.id,
          userId: currentUserId ?? undefined,
          stationId,
          idempotencyKey: `${config.entity}:update:${row.id}:${nowIso}`,
          label: config.entity === 'support'
            ? `Modification ${config.singular} · ${row.id}`
            : `Modification ${config.singular} · ${String(row.name ?? row.title ?? row.subject ?? row.ticketNumber ?? row.id)}`,
          payload: config.entity === 'support'
            ? { ...supportPayload(row as unknown as SupportTicket, 'update'), updatedAt: nowIso }
            : { ...row, updatedAt: nowIso } as Record<string, unknown>,
          clientUpdatedAt: nowIso,
          baseUpdatedAt: typeof before.updatedAt === 'string' ? before.updatedAt : undefined,
        });
      }
    }

    for (const row of beforeRows) {
      if (afterById.has(row.id)) continue;
      if (config.entity === 'support'
        && isOwnerCashTicket(row as unknown as SupportTicket, currentUserId)) continue;
      backward.push({
        entity: config.entity,
        action: 'delete',
        entityId: row.id,
        userId: currentUserId ?? undefined,
        stationId: typeof row.stationId === 'string' ? row.stationId : undefined,
        idempotencyKey: `${config.entity}:delete:${row.id}:${nowIso}`,
        label: config.entity === 'support'
          ? `Suppression ${config.singular} · ${row.id}`
          : `Suppression ${config.singular} · ${String(row.name ?? row.title ?? row.subject ?? row.ticketNumber ?? row.id)}`,
        payload: config.entity === 'support'
          ? { ...supportPayload(row as unknown as SupportTicket, 'delete'), updatedAt: nowIso }
          : { ...row, updatedAt: nowIso } as Record<string, unknown>,
        clientUpdatedAt: nowIso,
        baseUpdatedAt: typeof row.updatedAt === 'string' ? row.updatedAt : undefined,
      });
    }
  }

  // Support messages live inside SupportTicket in the local view model, but
  // have their own Postgres table and therefore their own queue entries.
  const beforeTickets = new Map(previous.supportTickets.map((ticket) => [ticket.id, ticket]));
  const afterTickets = new Map(next.supportTickets.map((ticket) => [ticket.id, ticket]));
  for (const ticket of next.supportTickets) {
    if (blockedSupportTicketIds.has(ticket.id)) continue;
    const before = beforeTickets.get(ticket.id);
    const isCashTicket = Boolean(ticket.subscriptionRequestId);
    if (!before) {
      // The support ticket create was already queued above. Its messages are
      // queued here so the temporary ticket ID can be resolved before insert.
      for (const message of ticket.messages) {
        if (containsCashReferenceCode(message.body)) continue;
        forward.push({
          entity: 'supportMessage',
          action: 'create',
          entityId: message.id,
          label: `Message support · ${message.id}`,
          payload: messagePayload(message, ticket.id, currentUserId, nowIso, 'create'),
          clientUpdatedAt: nowIso,
        });
      }
      continue;
    }
    const beforeMessages = new Map(before.messages.map((message) => [message.id, message]));
    const afterMessages = new Map(ticket.messages.map((message) => [message.id, message]));
    for (const message of ticket.messages) {
      const oldMessage = beforeMessages.get(message.id);
      if (!oldMessage) {
        if (containsCashReferenceCode(message.body)) continue;
        forward.push({
          entity: 'supportMessage',
          action: 'create',
          entityId: message.id,
          label: `Message support · ${message.id}`,
          payload: messagePayload(message, ticket.id, currentUserId, nowIso, 'create'),
          clientUpdatedAt: nowIso,
        });
      } else if (!sameValue(oldMessage, message)) {
        // Cash conversations are append-only for both participants.
        if (isCashTicket || containsCashReferenceCode(message.body)) continue;
        forward.push({
          entity: 'supportMessage',
          action: 'update',
          entityId: message.id,
          label: `Message support modifié · ${message.id}`,
          payload: messagePayload(message, ticket.id, currentUserId, nowIso, 'update'),
          clientUpdatedAt: nowIso,
          baseUpdatedAt: oldMessage.updatedAt,
        });
      }
    }
    for (const message of before.messages) {
      if (afterMessages.has(message.id) || isCashTicket) continue;
      backward.push({
        entity: 'supportMessage',
        action: 'delete',
        entityId: message.id,
        label: `Message support supprimé · ${message.id}`,
        payload: messagePayload(message, ticket.id, currentUserId, nowIso, 'delete'),
        clientUpdatedAt: nowIso,
        baseUpdatedAt: message.updatedAt,
      });
    }
  }

  // If a whole support conversation was removed, its ticket delete cascades
  // to messages remotely; avoid redundant child deletes.
  const filteredBackward = backward.filter((item) => {
    if (item.entity !== 'supportMessage') return true;
    const ticketId = String(item.payload.ticketId ?? '');
    return afterTickets.has(ticketId);
  });

  const withOrder = (item: SyncMutationInput) => ({
    item,
    order: ENTITY_ORDER[item.entity],
  });
  const sortedForward = forward
    .map(withOrder)
    .sort((a, b) => a.order - b.order)
    .map(({ item }) => item);
  const sortedBackward = filteredBackward
    .map(withOrder)
    .sort((a, b) => b.order - a.order)
    .map(({ item }) => item);

  // Wave checkout rows are created by service_role with local_id replay keys.
  // Cash creates may be replayed through request_cash_subscription; every other
  // cash mutation is server-owned so an old offline queue cannot approve a plan.
  const isServerOwned = (item: SyncMutationInput): boolean => {
    if (item.entity === 'paymentIntent') return true;
    if (item.entity !== 'subscription') return false;
    const method = String(item.payload.paymentMethod ?? '').toLowerCase();
    const provider = String(item.payload.provider ?? '').toLowerCase();
    const isCash = method === 'cash' || provider === 'cash';
    if (isCash) {
      if (item.action !== 'create') return true;
      const id = String(item.entityId ?? item.payload.id ?? '');
      return isUuid(id);
    }
    return provider === 'wave' || (method.length > 0 && method !== 'cash');
  };

  return [...sortedForward, ...sortedBackward].filter((item) => !isServerOwned(item));
}
