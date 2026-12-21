import type { ERPDatabase, SupportMessage } from '../types';
import { fromSupabaseRow, replaceIdReferences, type SyncEntity } from './entityMapper';
import type { SyncQueueItem } from './syncTypes';

export type RealtimeTable =
  | 'stations'
  | 'bays'
  | 'washers'
  | 'wash_tickets'
  | 'inventory_items'
  | 'fleet_clients'
  | 'daily_tasks'
  | 'subscription_requests'
  | 'support_tickets'
  | 'support_messages'
  | 'cash_sessions'
  | 'expenses'
  | 'payroll_entries'
  | 'manager_invites'
  | 'payment_intents'
  | 'fleet_accounts'
  | 'fleet_invoices'
  | 'audit_entries';

export interface RealtimeChange {
  table: RealtimeTable;
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  row: Record<string, unknown>;
  oldRow?: Record<string, unknown>;
}

type ErpCollectionKey =
  | 'stations'
  | 'bays'
  | 'washers'
  | 'tickets'
  | 'inventory'
  | 'clients'
  | 'tasks'
  | 'subscriptionRequests'
  | 'supportTickets'
  | 'cashSessions'
  | 'expenses'
  | 'payrollEntries'
  | 'managerInvites'
  | 'paymentIntents'
  | 'fleetAccounts'
  | 'fleetInvoices'
  | 'auditEntries';

const TABLE_CONFIG: Record<
  Exclude<RealtimeTable, 'support_messages'>,
  { key: ErpCollectionKey; entity: SyncEntity }
> = {
  stations: { key: 'stations', entity: 'station' },
  bays: { key: 'bays', entity: 'bay' },
  washers: { key: 'washers', entity: 'washer' },
  wash_tickets: { key: 'tickets', entity: 'ticket' },
  inventory_items: { key: 'inventory', entity: 'inventory' },
  fleet_clients: { key: 'clients', entity: 'loyalty' },
  daily_tasks: { key: 'tasks', entity: 'task' },
  subscription_requests: { key: 'subscriptionRequests', entity: 'subscription' },
  support_tickets: { key: 'supportTickets', entity: 'support' },
  cash_sessions: { key: 'cashSessions', entity: 'cashSession' },
  expenses: { key: 'expenses', entity: 'expense' },
  payroll_entries: { key: 'payrollEntries', entity: 'payroll' },
  manager_invites: { key: 'managerInvites', entity: 'managerInvite' },
  payment_intents: { key: 'paymentIntents', entity: 'paymentIntent' },
  fleet_accounts: { key: 'fleetAccounts', entity: 'fleetAccount' },
  fleet_invoices: { key: 'fleetInvoices', entity: 'fleetInvoice' },
  audit_entries: { key: 'auditEntries', entity: 'auditEntry' },
};

function time(value: unknown): number {
  return typeof value === 'string' ? Date.parse(value) : NaN;
}

function realtimeRow(change: RealtimeChange): Record<string, unknown> | null {
  const row = change.eventType === 'DELETE'
    ? (change.oldRow && Object.keys(change.oldRow).length > 0 ? change.oldRow : change.row)
    : change.row;
  return row && typeof row === 'object' ? row : null;
}

/** Postgres payloads can be partial; undefined must not erase a local field. */
function definedFields(row: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined));
}

function isPendingNewer(
  pending: SyncQueueItem[],
  entity: SyncEntity,
  remoteId: string,
  localId: string | undefined,
  mappings: Record<string, string>,
  remoteUpdatedAt: unknown
): boolean {
  const remoteTime = time(remoteUpdatedAt);
  return pending.some((item) => {
    if (item.entity !== entity) return false;
    const mappedItemId = mappings[item.entityId] ?? item.entityId;
    const payloadLocalId =
      typeof item.payload.localId === 'string'
        ? item.payload.localId
        : typeof item.payload.id === 'string'
          ? item.payload.id
          : undefined;
    const matches =
      mappedItemId === remoteId ||
      item.entityId === remoteId ||
      (localId !== undefined && (item.entityId === localId || payloadLocalId === localId));
    if (!matches) return false;
    const localTime = time(item.clientUpdatedAt);
    return !Number.isFinite(remoteTime) || !Number.isFinite(localTime) || localTime >= remoteTime;
  });
}

function isStaleRemoteUpdate(
  existingUpdatedAt: unknown,
  remoteUpdatedAt: unknown
): boolean {
  const existingTime = time(existingUpdatedAt);
  const remoteTime = time(remoteUpdatedAt);
  return Number.isFinite(existingTime) && Number.isFinite(remoteTime) && remoteTime < existingTime;
}

function isTerminalRegression(
  entity: SyncEntity,
  current: Record<string, unknown> | null,
  mapped: Record<string, unknown>
): boolean {
  if (!current) return false;
  if (entity === 'ticket') {
    const hasNewTimestamp = Number.isFinite(time(mapped.updatedAt));
    const currentTerminal =
      current.status === 'completed' || current.status === 'cancelled';
    if (!hasNewTimestamp && current.paid === true && mapped.paid === false) return true;
    if (
      !hasNewTimestamp &&
      currentTerminal &&
      typeof mapped.status === 'string' &&
      mapped.status !== current.status
    ) {
      return true;
    }
  }
  if (entity === 'cashSession') {
    const hasNewTimestamp = Number.isFinite(time(mapped.updatedAt));
    if (!hasNewTimestamp && current.status === 'closed' && mapped.status === 'open') {
      return true;
    }
  }
  return false;
}

function findRowIndex(
  rows: Array<Record<string, unknown> & { id: string }>,
  remoteId: string,
  localId: string | undefined,
  mappings: Record<string, string>
): number {
  return rows.findIndex(
    (row) =>
      row.id === remoteId ||
      (localId !== undefined && (row.id === localId || row.localId === localId)) ||
      mappings[row.id] === remoteId
  );
}

function applySupportMessage(
  db: ERPDatabase,
  change: RealtimeChange,
  pending: SyncQueueItem[],
  mappings: Record<string, string>
): ERPDatabase {
  const row = realtimeRow(change);
  if (!row) return db;
  const remoteId = String(row.id ?? '');
  if (!remoteId) return db;
  const localId = typeof row.local_id === 'string' ? row.local_id : undefined;
  if (isPendingNewer(pending, 'supportMessage', remoteId, localId, mappings, row.updated_at)) return db;

  const matchesMessage = (message: SupportMessage): boolean =>
    message.id === remoteId ||
    (localId !== undefined && (message.id === localId || message.localId === localId)) ||
    mappings[message.id] === remoteId ||
    (message.localId !== undefined && mappings[message.localId] === remoteId);
  const rawTicketId = row.ticket_id ?? change.oldRow?.ticket_id;
  let ticketId = typeof rawTicketId === 'string' ? replaceIdReferences(rawTicketId, mappings) : '';
  let ticketIndex = ticketId
    ? db.supportTickets.findIndex(
        (ticket) =>
          ticket.id === ticketId ||
          ticket.localId === ticketId ||
          mappings[ticket.id] === ticketId ||
          (ticket.localId !== undefined && mappings[ticket.localId] === ticketId)
      )
    : -1;
  // A partial UPDATE may contain only the message ID and body.
  if (ticketIndex < 0) {
    ticketIndex = db.supportTickets.findIndex((ticket) => ticket.messages.some(matchesMessage));
    if (ticketIndex >= 0) ticketId = db.supportTickets[ticketIndex]!.id;
  }
  if (ticketIndex < 0) return db;
  const ticket = db.supportTickets[ticketIndex]!;
  // Keep the local ticket ID in the nested view model. The mapping converts
  // temporary references during replay; it must not create a second identity.
  ticketId = ticket.id;
  const messages = [...ticket.messages];
  const messageIndex = messages.findIndex(matchesMessage);

  if (change.eventType === 'DELETE') {
    if (messageIndex < 0) return db;
    messages.splice(messageIndex, 1);
  } else {
    const existing = messageIndex >= 0 ? messages[messageIndex] : null;
    if (existing && isStaleRemoteUpdate(existing.updatedAt, row.updated_at)) return db;
    const senderId = String(row.sender_id ?? existing?.senderId ?? '');
    const sender = senderId ? db.users.find((user) => user.id === senderId) : undefined;
    const inferredAdmin = Boolean(ticket.subscriptionRequestId)
      && Boolean(senderId) && senderId !== ticket.userId;
    const mapped = definedFields(fromSupabaseRow('supportMessage', row)) as unknown as Partial<SupportMessage>;
    const message = {
      ...existing,
      ...mapped,
      id: remoteId,
      localId: mapped.localId ?? existing?.localId,
      senderRole: sender?.role === 'super_admin' || inferredAdmin
        ? 'super_admin'
        : sender
          ? 'owner'
          : existing?.senderRole ?? 'owner',
      senderName: sender?.fullName ?? (inferredAdmin ? 'Super admin' : existing?.senderName ?? 'Utilisateur'),
      body: String(row.body ?? existing?.body ?? ''),
      createdAt: String(row.created_at ?? existing?.createdAt ?? new Date().toISOString()),
      updatedAt: typeof row.updated_at === 'string' ? row.updated_at : existing?.updatedAt,
      ticketId,
      senderId: senderId || existing?.senderId,
    } as SupportMessage;
    if (messageIndex >= 0) messages[messageIndex] = message;
    else messages.push(message);
  }

  const supportTickets = [...db.supportTickets];
  supportTickets[ticketIndex] = { ...ticket, messages, updatedAt: ticket.updatedAt };
  return { ...db, supportTickets };
}

/** Apply one Postgres change without triggering a new offline mutation. */
export function applyRealtimeChange(
  db: ERPDatabase,
  change: RealtimeChange,
  pending: SyncQueueItem[],
  mappings: Record<string, string>
): ERPDatabase {
  if (change.table === 'support_messages') {
    return applySupportMessage(db, change, pending, mappings);
  }

  const config = TABLE_CONFIG[change.table];
  const row = realtimeRow(change);
  if (!row) return db;
  const remoteId = String(row.id ?? '');
  const localId = typeof row.local_id === 'string' ? row.local_id : undefined;
  if (!remoteId) return db;
  if (isPendingNewer(pending, config.entity, remoteId, localId, mappings, row.updated_at)) return db;

  const rows = [...((db[config.key] ?? []) as unknown as Array<Record<string, unknown> & { id: string }>)];
  let index = findRowIndex(rows, remoteId, localId, mappings);
  const existing = index >= 0 ? rows[index] : null;

  if (change.eventType === 'DELETE') {
    if (index < 0) return db;
    rows.splice(index, 1);
    return { ...db, [config.key]: rows } as ERPDatabase;
  }

  let working = db;
  if (existing && existing.id !== remoteId) {
    const idMappings = { ...mappings, [existing.id]: remoteId };
    working = replaceIdReferences(working, idMappings);
    index = findRowIndex(
      [...((working[config.key] ?? []) as unknown as Array<Record<string, unknown> & { id: string }>)],
      remoteId,
      localId,
      idMappings
    );
  }

  const currentRows = [...((working[config.key] ?? []) as unknown as Array<Record<string, unknown> & { id: string }>)];
  const current = index >= 0 ? currentRows[index]! : null;
  if (current && isStaleRemoteUpdate(current.updatedAt, row.updated_at)) return db;
  const mapped = definedFields(fromSupabaseRow(config.entity, row));
  if (isTerminalRegression(config.entity, current, mapped)) return db;
  const merged: Record<string, unknown> & { id: string } = {
    ...(current ?? {}),
    ...mapped,
    id: remoteId,
  };
  if (config.entity === 'support') {
    merged.messages = current?.messages ?? [];
    merged.ownerName = current?.ownerName ?? 'Client';
    merged.stationName = current?.stationName ?? 'Station';
  }
  if (index >= 0) currentRows[index] = merged;
  else currentRows.push(merged);
  return { ...working, [config.key]: currentRows } as ERPDatabase;
}
