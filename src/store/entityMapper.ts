import type {
  Bay,
  DailyTask,
  FleetClient,
  InventoryItem,
  Station,
  SubscriptionRequest,
  SupportMessage,
  SupportTicket,
  WashTicket,
  Washer,
} from '../types';

/** Entities which can be replayed by the offline queue. */
export type SyncEntity =
  | 'ticket'
  | 'bay'
  | 'loyalty'
  | 'task'
  | 'washer'
  | 'inventory'
  | 'station'
  | 'subscription'
  | 'support'
  | 'supportMessage'
  | 'cashSession'
  | 'expense'
  | 'payroll'
  | 'managerInvite'
  | 'paymentIntent'
  | 'fleetAccount'
  | 'fleetInvoice'
  | 'auditEntry';

export const ENTITY_TABLES: Record<SyncEntity, string> = {
  ticket: 'wash_tickets',
  bay: 'bays',
  loyalty: 'fleet_clients',
  task: 'daily_tasks',
  washer: 'washers',
  inventory: 'inventory_items',
  station: 'stations',
  subscription: 'subscription_requests',
  support: 'support_tickets',
  supportMessage: 'support_messages',
  cashSession: 'cash_sessions',
  expense: 'expenses',
  payroll: 'payroll_entries',
  managerInvite: 'manager_invites',
  paymentIntent: 'payment_intents',
  fleetAccount: 'fleet_accounts',
  fleetInvoice: 'fleet_invoices',
  auditEntry: 'audit_entries',
};

/**
 * Explicit allow-lists are important here: local view models contain derived
 * labels (ownerName, stationName, ...) which must never be sent to Postgres.
 */
const FIELD_MAP: Record<SyncEntity, Record<string, string>> = {
  station: {
    ownerId: 'owner_id',
    name: 'name',
    commune: 'commune',
    city: 'city',
    phone: 'phone',
    openingHours: 'opening_hours',
    managerName: 'manager_name',
    managerPhone: 'manager_phone',
    commissionRate: 'commission_rate',
    pricing: 'pricing',
    branding: 'branding',
    createdAt: 'created_at',
  },
  bay: {
    stationId: 'station_id',
    number: 'number',
    name: 'name',
    type: 'type',
    status: 'status',
    currentTicketId: 'current_ticket_id',
    assignedWasherIds: 'assigned_washer_ids',
    startedAt: 'started_at',
    estimatedMinutes: 'estimated_minutes',
  },
  washer: {
    stationId: 'station_id',
    fullName: 'full_name',
    phone: 'phone',
    specialty: 'specialty',
    status: 'status',
    commissionPercent: 'commission_percent',
    payrollRule: 'payroll_rule',
    fixedMonthlySalary: 'fixed_monthly_salary',
    washesToday: 'washes_today',
    earnedToday: 'earned_today',
    hiredAt: 'hired_at',
  },
  ticket: {
    ticketNumber: 'ticket_number',
    stationId: 'station_id',
    bayId: 'bay_id',
    plateNumber: 'plate_number',
    clientName: 'client_name',
    clientPhone: 'client_phone',
    vehicleType: 'vehicle_type',
    formulaId: 'formula_id',
    formulaName: 'formula_name',
    price: 'price',
    paymentMethod: 'payment_method',
    paid: 'paid',
    status: 'status',
    washerIds: 'washer_ids',
    notes: 'notes',
    estimatedMinutes: 'estimated_minutes',
    createdAt: 'created_at',
    startedAt: 'started_at',
    completedAt: 'completed_at',
    originalPrice: 'original_price',
    discountAmount: 'discount_amount',
    readyAt: 'ready_at',
    cancelledAt: 'cancelled_at',
    cancelReason: 'cancel_reason',
    vehicleMeta: 'vehicle_meta',
    packageId: 'package_id',
    packageTier: 'package_tier',
    packageName: 'package_name',
    amountPaid: 'amount_paid',
    serviceItems: 'service_items',
    supplements: 'supplements',
    pricingCatalogVersion: 'pricing_catalog_version',
  },
  inventory: {
    stationId: 'station_id',
    name: 'name',
    category: 'category',
    quantity: 'quantity',
    unit: 'unit',
    minThreshold: 'min_threshold',
    unitCost: 'unit_cost',
    supplierName: 'supplier_name',
    supplierPhone: 'supplier_phone',
    supplierEmail: 'supplier_email',
    supplierAddress: 'supplier_address',
    reorderQuantity: 'reorder_quantity',
    lastOrderedAt: 'last_ordered_at',
  },
  loyalty: {
    stationId: 'station_id',
    plateNumber: 'plate_number',
    name: 'name',
    phone: 'phone',
    company: 'company',
    washesCount: 'washes_count',
    freeWashesRedeemed: 'free_washes_redeemed',
    totalSpent: 'total_spent',
    freeWashThreshold: 'free_wash_threshold',
    lastVisit: 'last_visit',
  },
  task: {
    stationId: 'station_id',
    title: 'title',
    description: 'description',
    kind: 'kind',
    completed: 'completed',
    completedAt: 'completed_at',
    icon: 'icon',
    createdAt: 'created_at',
  },
  subscription: {
    userId: 'user_id',
    currentPlan: 'current_plan',
    requestedPlan: 'requested_plan',
    amount: 'amount',
    paymentMethod: 'payment_method',
    paymentReference: 'payment_reference',
    checkoutSessionId: 'checkout_session_id',
    waveLaunchUrl: 'wave_launch_url',
    provider: 'provider',
    status: 'status',
    adminNote: 'admin_note',
    createdAt: 'created_at',
    reviewedAt: 'reviewed_at',
  },
  support: {
    userId: 'user_id',
    subscriptionRequestId: 'subscription_request_id',
    subject: 'subject',
    priority: 'priority',
    status: 'status',
    createdAt: 'created_at',
  },
  supportMessage: {
    ticketId: 'ticket_id',
    senderId: 'sender_id',
    body: 'body',
    createdAt: 'created_at',
  },
  cashSession: {
    stationId: 'station_id',
    openedAt: 'opened_at',
    closedAt: 'closed_at',
    openingFloat: 'opening_float',
    actualByMethod: 'actual_by_method',
    status: 'status',
    closedBy: 'closed_by',
    notes: 'notes',
    createdAt: 'created_at',
  },
  expense: {
    stationId: 'station_id',
    category: 'category',
    label: 'label',
    amount: 'amount',
    paymentMethod: 'payment_method',
    expenseDate: 'expense_date',
    washerId: 'washer_id',
    receiptUrl: 'receipt_url',
    createdAt: 'created_at',
  },
  payroll: {
    stationId: 'station_id',
    washerId: 'washer_id',
    periodStart: 'period_start',
    periodEnd: 'period_end',
    grossCommission: 'gross_commission',
    advanceAmount: 'advance_amount',
    netPay: 'net_pay',
    status: 'status',
    paidAt: 'paid_at',
    paymentMethod: 'payment_method',
    receiptNumber: 'receipt_number',
    createdAt: 'created_at',
  },
  managerInvite: {
    stationId: 'station_id',
    ownerId: 'owner_id',
    email: 'email',
    role: 'role',
    permissions: 'permissions',
    status: 'status',
    inviteToken: 'invite_token',
    createdAt: 'created_at',
  },
  paymentIntent: {
    userId: 'user_id',
    stationId: 'station_id',
    reference: 'reference',
    checkoutSessionId: 'checkout_session_id',
    transactionId: 'transaction_id',
    amount: 'amount',
    currency: 'currency',
    status: 'status',
    plan: 'plan',
    currentPlan: 'current_plan',
    startedAt: 'started_at',
  },
  fleetAccount: {
    stationId: 'station_id',
    ownerId: 'owner_id',
    name: 'name',
    contactName: 'contact_name',
    phone: 'phone',
    email: 'email',
    plateNumbers: 'plate_numbers',
    monthlyAmount: 'monthly_amount',
    billingDay: 'billing_day',
    status: 'status',
    createdAt: 'created_at',
  },
  fleetInvoice: {
    fleetAccountId: 'fleet_account_id',
    stationId: 'station_id',
    invoiceNumber: 'invoice_number',
    periodStart: 'period_start',
    periodEnd: 'period_end',
    dueDate: 'due_date',
    amount: 'amount',
    status: 'status',
    ticketIds: 'ticket_ids',
    issuedAt: 'issued_at',
    paidAt: 'paid_at',
    paymentMethod: 'payment_method',
    receiptNumber: 'receipt_number',
    createdAt: 'created_at',
  },
  auditEntry: {
    stationId: 'station_id',
    ticketId: 'ticket_id',
    actorId: 'actor_id',
    actorName: 'actor_name',
    action: 'action',
    label: 'label',
    field: 'field',
    oldValue: 'old_value',
    newValue: 'new_value',
    reason: 'reason',
    amount: 'amount',
    createdAt: 'created_at',
  },
};

/** Server-computed P1 fields are readable but never accepted from the offline queue. */
const READ_ONLY_FIELD_MAP: Partial<Record<SyncEntity, Record<string, string>>> = {
  cashSession: {
    closureDate: 'closure_date',
    theoreticalByMethod: 'theoretical_by_method',
    expectedByMethod: 'expected_by_method',
    theoreticalTotal: 'theoretical_total',
    expectedTotal: 'expected_total',
    countedTotal: 'counted_total',
    difference: 'difference',
    locked: 'locked',
    lockedBy: 'locked_by',
    lockedAt: 'locked_at',
  },
  expense: {
    authorId: 'author_id',
  },
  managerInvite: {
    expiresAt: 'expires_at',
    acceptedAt: 'accepted_at',
    acceptedBy: 'accepted_by',
  },
  paymentIntent: {
    provider: 'provider',
    paymentMethod: 'payment_method',
    webhookPayload: 'webhook_payload',
    verifiedAt: 'verified_at',
    ticketId: 'ticket_id',
    subscriptionRequestId: 'subscription_request_id',
  },
  auditEntry: {
    entityType: 'entity_type',
    entityId: 'entity_id',
    metadata: 'metadata',
  },
};

export function toSupabaseRow(
  entity: SyncEntity,
  payload: Record<string, unknown>
): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  const fields = FIELD_MAP[entity];
  for (const [localKey, databaseKey] of Object.entries(fields)) {
    const value = payload[localKey];
    if (value !== undefined) row[databaseKey] = value;
  }
  return row;
}

/** Convert a Postgres row back to the camelCase shape used by the ERP store. */
export function fromSupabaseRow(
  entity: SyncEntity,
  row: Record<string, unknown>
): Record<string, unknown> {
  const result: Record<string, unknown> = {
    id: row.id,
    updatedAt: row.updated_at ?? undefined,
  };
  const fields = {
    ...FIELD_MAP[entity],
    ...READ_ONLY_FIELD_MAP[entity],
  };
  for (const [localKey, databaseKey] of Object.entries(fields)) {
    const value = row[databaseKey];
    // Audit values are JSONB remotely but strings in the existing local view model.
    result[localKey] = entity === 'auditEntry' && (localKey === 'oldValue' || localKey === 'newValue')
      && value !== null && typeof value === 'object'
      ? JSON.stringify(value)
      : value ?? undefined;
  }
  // local_id is useful while reconciling a create replayed by another device.
  if (row.local_id) result.localId = row.local_id;
  return result;
}

export function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}

/**
 * Replace every occurrence of a temporary local ID, including IDs nested in
 * washerIds/assignedWasherIds and support ticket references.
 */
export function replaceIdReferences<T>(value: T, mappings: Record<string, string>): T {
  if (Object.keys(mappings).length === 0) return value;
  if (typeof value === 'string') return (mappings[value] ?? value) as T;
  if (Array.isArray(value)) {
    return value.map((entry) => replaceIdReferences(entry, mappings)) as T;
  }
  if (value && typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      output[key] = replaceIdReferences(entry, mappings);
    }
    return output as T;
  }
  return value;
}

export type EntityRow =
  | Station
  | Bay
  | Washer
  | WashTicket
  | InventoryItem
  | FleetClient
  | DailyTask
  | SubscriptionRequest
  | SupportTicket
  | SupportMessage;
