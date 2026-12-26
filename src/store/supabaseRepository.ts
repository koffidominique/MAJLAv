import { supabase } from '../lib/supabase';
import { buildAuthCallbackUrl } from '../lib/authCallback';
import { mapSupabaseAuthError } from '../lib/authErrors';
import { emailSchema, passwordSchema } from '../lib/validation/schemas';
import { getEmailAvatarUrl } from '../utils/avatar';
import { captureMessage } from '../lib/monitoring';
import { fromSupabaseRow } from './entityMapper';
import { fetchStationDashboardMetricsRpc } from '../lib/financialRpc';
import type {
  AccountStatus,
  Bay,
  CashSession,
  Expense,
  DailyTask,
  ERPDatabase,
  FleetClient,
  InventoryItem,
  ManagerInvite,
  ManagerPermissions,
  PaymentIntent,
  PaymentMethod,
  FleetAccount,
  FleetInvoice,
  AuditEntry,
  PayrollEntry,
  PlanId,
  Station,
  SubscriptionRequest,
  SupportStatus,
  SupportTicket,
  TicketStatus,
  UserAccount,
  VehicleType,
  WashFormulaId,
  WashTicket,
  Washer,
} from '../types';

/**
 * Couche d'accès Supabase PostgreSQL (RLS activé côté serveur).
 * Utilisée automatiquement dès que VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY
 * sont renseignées dans l'environnement.
 */
export const fetchStationDashboardMetrics = fetchStationDashboardMetricsRpc;

function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const message = (error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    message.includes('does not exist') ||
    message.includes('could not find the table')
  );
}

function handleOptionalTableResult<T>(
  table: string,
  result: { data: unknown[] | null; error: { code?: string; message?: string } | null },
  mapper: (row: Record<string, unknown>) => T
): T[] | undefined {
  if (result.error) {
    if (isMissingTableError(result.error)) {
      return undefined;
    }
    captureMessage(`Échec de lecture de ${table} : ${result.error.message ?? result.error.code}`, {
      errorType: 'supabase_read',
      entity: table,
      severity: 'medium',
    });
    return undefined;
  }
  return ((result.data ?? []) as Record<string, unknown>[]).map(mapper);
}

const SNAPSHOT_LIMITS = {
  tickets: 300,
  supportMessages: 500,
  cashSessions: 120,
  expenses: 500,
  payrollEntries: 500,
  paymentIntents: 200,
  auditEntries: 300,
} as const;

export async function fetchSupabaseDatabase(): Promise<Partial<ERPDatabase> | null> {
  if (!supabase) return null;

  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) return null;

  const [
    profilesRes,
    stationsRes,
    baysRes,
    washersRes,
    ticketsRes,
    inventoryRes,
    clientsRes,
    tasksRes,
    subReqRes,
    supRes,
    msgRes,
    cashRes,
    expenseRes,
    payrollRes,
    inviteRes,
    intentRes,
    fleetAccountRes,
    fleetInvoiceRes,
    auditEntryRes,
  ] = await Promise.all([
    supabase.from('profiles').select('*').order('created_at', { ascending: true }),
    supabase.from('stations').select('*').order('created_at', { ascending: true }),
    supabase.from('bays').select('*').order('number', { ascending: true }),
    supabase.from('washers').select('*').order('hired_at', { ascending: true }),
    // Fenêtre bornée pour le cache local ; l'historique complet passe par fetchSupabaseTicketPage().
    supabase.from('wash_tickets').select('*').order('created_at', { ascending: false }).limit(SNAPSHOT_LIMITS.tickets),
    supabase.from('inventory_items').select('*').order('name', { ascending: true }),
    supabase.from('fleet_clients').select('*').order('last_visit', { ascending: false }),
    supabase.from('daily_tasks').select('*').order('created_at', { ascending: true }),
    supabase.from('subscription_requests').select('*').order('created_at', { ascending: false }),
    supabase.from('support_tickets').select('*').order('updated_at', { ascending: false }),
    supabase.from('support_messages').select('*').order('created_at', { ascending: true }).limit(SNAPSHOT_LIMITS.supportMessages),
    // P1 tables are optional during a rolling migration. A missing table must
    // not erase a valid offline snapshot.
    supabase.from('cash_sessions').select('*').order('opened_at', { ascending: false }).limit(SNAPSHOT_LIMITS.cashSessions),
    supabase.from('expenses').select('*').order('expense_date', { ascending: false }).limit(SNAPSHOT_LIMITS.expenses),
    supabase.from('payroll_entries').select('*').order('created_at', { ascending: false }).limit(SNAPSHOT_LIMITS.payrollEntries),
    supabase.from('manager_invites').select('*').order('created_at', { ascending: false }),
    supabase.from('payment_intents').select('*').order('started_at', { ascending: false }).limit(SNAPSHOT_LIMITS.paymentIntents),
    // P2 tables are optional during a rolling migration.
    supabase.from('fleet_accounts').select('*').order('created_at', { ascending: false }),
    supabase.from('fleet_invoices').select('*').order('created_at', { ascending: false }),
    supabase.from('audit_entries').select('*').order('created_at', { ascending: false }).limit(SNAPSHOT_LIMITS.auditEntries),
  ]);

  if (profilesRes.error) {
    throw new Error('Impossible de charger les données.');
  }
  const failedQuery = [
    stationsRes,
    baysRes,
    washersRes,
    ticketsRes,
    inventoryRes,
    clientsRes,
    tasksRes,
    subReqRes,
    supRes,
    msgRes,
  ].find((result) => result.error);
  if (failedQuery?.error) {
    throw new Error(`Impossible de charger les données : ${failedQuery.error.message}`);
  }

  const users: UserAccount[] = (profilesRes.data ?? []).map((p) => ({
    id: p.id,
    fullName: p.full_name,
    email: p.email,
    phone: p.phone,
    role: p.role,
    plan: p.plan,
    status: p.status,
    trialStartsAt: p.trial_starts_at ?? undefined,
    trialEndsAt: p.trial_ends_at ?? undefined,
    createdAt: p.created_at,
    city: p.city,
    ownerId: p.owner_id ?? undefined,
    onboardingCompleted: Boolean(p.onboarding_completed),
    permissions: p.permissions ?? undefined,
  }));

  const stations: Station[] = (stationsRes.data ?? []).map((s) => ({
    id: s.id,
    ownerId: s.owner_id,
    name: s.name,
    commune: s.commune,
    city: s.city,
    phone: s.phone,
    openingHours: s.opening_hours,
    managerName: s.manager_name,
    managerPhone: s.manager_phone,
    commissionRate: s.commission_rate,
    pricing: s.pricing ?? undefined,
    createdAt: s.created_at,
    updatedAt: s.updated_at ?? undefined,
  }));

  const bays: Bay[] = (baysRes.data ?? []).map((b) => ({
    id: b.id,
    stationId: b.station_id,
    number: b.number,
    name: b.name,
    type: b.type,
    status: b.status,
    currentTicketId: b.current_ticket_id ?? undefined,
    assignedWasherIds: b.assigned_washer_ids ?? [],
    startedAt: b.started_at ?? undefined,
    estimatedMinutes: b.estimated_minutes,
    updatedAt: b.updated_at ?? undefined,
  }));

  const washers: Washer[] = (washersRes.data ?? []).map((w) => ({
    id: w.id,
    stationId: w.station_id,
    fullName: w.full_name,
    phone: w.phone,
    specialty: w.specialty,
    status: w.status,
    commissionPercent: w.commission_percent,
    payrollRule: w.payroll_rule ?? undefined,
    fixedMonthlySalary: w.fixed_monthly_salary ?? undefined,
    washesToday: w.washes_today ?? 0,
    earnedToday: w.earned_today ?? 0,
    hiredAt: w.hired_at,
    updatedAt: w.updated_at ?? undefined,
  }));

  const tickets: WashTicket[] = (ticketsRes.data ?? []).map((t) => mapTicketRow(t));

  const inventory: InventoryItem[] = (inventoryRes.data ?? []).map((i) => ({
    id: i.id,
    stationId: i.station_id,
    name: i.name,
    category: i.category,
    quantity: Number(i.quantity),
    unit: i.unit,
    minThreshold: Number(i.min_threshold),
    unitCost: i.unit_cost,
    supplierName: i.supplier_name ?? undefined,
    supplierPhone: i.supplier_phone ?? undefined,
    supplierEmail: i.supplier_email ?? undefined,
    supplierAddress: i.supplier_address ?? undefined,
    reorderQuantity: i.reorder_quantity === null || i.reorder_quantity === undefined ? undefined : Number(i.reorder_quantity),
    lastOrderedAt: i.last_ordered_at ?? undefined,
    updatedAt: i.updated_at,
  }));

  const clients: FleetClient[] = (clientsRes.data ?? []).map((c) => ({
    id: c.id,
    stationId: c.station_id,
    plateNumber: c.plate_number ?? '',
    name: c.name,
    phone: c.phone,
    company: c.company ?? undefined,
    washesCount: c.washes_count,
    freeWashesRedeemed: c.free_washes_redeemed ?? 0,
    totalSpent: c.total_spent,
    freeWashThreshold: c.free_wash_threshold,
    lastVisit: c.last_visit,
    updatedAt: c.updated_at ?? undefined,
  }));

  const tasks: DailyTask[] = (tasksRes.data ?? []).map((t) => ({
    id: t.id,
    stationId: t.station_id,
    title: t.title,
    description: t.description,
    kind: t.kind,
    completed: t.completed,
    completedAt: t.completed_at ?? undefined,
    icon: t.icon,
    createdAt: t.created_at ?? undefined,
    updatedAt: t.updated_at ?? undefined,
  }));

  // Indexation O(1) pour éviter les boucles O(n²) sur les stations multi-sites.
  const usersById = new Map<string, UserAccount>(users.map((user) => [user.id, user]));
  const stationsByOwnerId = new Map<string, Station>();
  for (const station of stations) {
    if (!stationsByOwnerId.has(station.ownerId)) {
      stationsByOwnerId.set(station.ownerId, station);
    }
  }
  const supportRowsById = new Map<string, Record<string, unknown>>(
    ((supRes.data ?? []) as Record<string, unknown>[]).map((row) => [String(row.id), row])
  );

  const subscriptionRequests: SubscriptionRequest[] = (subReqRes.data ?? []).map((r) => {
    const owner = usersById.get(r.user_id);
    const ownerStation = stationsByOwnerId.get(r.user_id);
    return {
      id: r.id,
      localId: r.local_id ?? undefined,
      userId: r.user_id,
      ownerName: owner?.fullName ?? 'Propriétaire',
      stationName: ownerStation?.name ?? 'Station',
      city: owner?.city ?? 'Abidjan',
      phone: owner?.phone ?? '',
      currentPlan: r.current_plan as PlanId,
      requestedPlan: r.requested_plan as PlanId,
      amount: r.amount,
      paymentMethod: r.payment_method as PaymentMethod,
      paymentReference: r.payment_reference,
      checkoutSessionId: r.checkout_session_id ?? undefined,
      waveLaunchUrl: r.wave_launch_url ?? undefined,
      provider: r.provider ?? undefined,
      status: r.status,
      adminNote: r.admin_note ?? undefined,
      createdAt: r.created_at,
      reviewedAt: r.reviewed_at ?? undefined,
      updatedAt: r.updated_at ?? undefined,
    };
  });

  const messagesByTicket = new Map<string, SupportTicket['messages']>();
  for (const m of msgRes.data ?? []) {
    const sender = usersById.get(m.sender_id);
    const ticket = supportRowsById.get(String(m.ticket_id));
    // Cash threads have exactly two roles. An owner may not be allowed to read
    // the super admin profile, so infer the other participant without exposing
    // that profile's private contact fields.
    const inferredAdmin = Boolean(ticket?.subscription_request_id) && m.sender_id !== ticket?.user_id;
    const list = messagesByTicket.get(m.ticket_id) ?? [];
    list.push({
      id: m.id,
      localId: m.local_id ?? undefined,
      senderRole: sender?.role === 'super_admin' || inferredAdmin ? 'super_admin' : 'owner',
      senderName: sender?.fullName ?? (inferredAdmin ? 'Super admin' : 'Utilisateur'),
      body: m.body,
      createdAt: m.created_at,
      updatedAt: m.updated_at ?? undefined,
      ticketId: m.ticket_id,
      senderId: m.sender_id,
    });
    messagesByTicket.set(m.ticket_id, list);
  }

  const supportTickets: SupportTicket[] = (supRes.data ?? []).map((t) => ({
    id: t.id,
    localId: t.local_id ?? undefined,
    userId: t.user_id,
    subscriptionRequestId: t.subscription_request_id ?? undefined,
    ownerName: usersById.get(t.user_id)?.fullName ?? 'Client',
    stationName: stationsByOwnerId.get(t.user_id)?.name ?? 'Station',
    subject: t.subject,
    priority: t.priority,
    status: t.status as SupportStatus,
    messages: messagesByTicket.get(t.id) ?? [],
    createdAt: t.created_at,
    updatedAt: t.updated_at,
  }));

  const cashSessions = handleOptionalTableResult(
    'cash_sessions',
    cashRes,
    (row) => fromSupabaseRow('cashSession', row) as unknown as CashSession
  );
  const expenses = handleOptionalTableResult(
    'expenses',
    expenseRes,
    (row) => fromSupabaseRow('expense', row) as unknown as Expense
  );
  const payrollEntries = handleOptionalTableResult(
    'payroll_entries',
    payrollRes,
    (row) => fromSupabaseRow('payroll', row) as unknown as PayrollEntry
  );
  const managerInvites = handleOptionalTableResult(
    'manager_invites',
    inviteRes,
    (row) => fromSupabaseRow('managerInvite', row) as unknown as ManagerInvite
  );
  const paymentIntents = handleOptionalTableResult(
    'payment_intents',
    intentRes,
    (row) => fromSupabaseRow('paymentIntent', row) as unknown as PaymentIntent
  );
  const fleetAccounts = handleOptionalTableResult(
    'fleet_accounts',
    fleetAccountRes,
    (row) => fromSupabaseRow('fleetAccount', row) as unknown as FleetAccount
  );
  const fleetInvoices = handleOptionalTableResult(
    'fleet_invoices',
    fleetInvoiceRes,
    (row) => fromSupabaseRow('fleetInvoice', row) as unknown as FleetInvoice
  );
  const auditEntries = handleOptionalTableResult(
    'audit_entries',
    auditEntryRes,
    (row) => fromSupabaseRow('auditEntry', row) as unknown as AuditEntry
  );

  return {
    users,
    stations,
    bays,
    washers,
    tickets,
    inventory,
    clients,
    tasks,
    subscriptionRequests,
    supportTickets,
    cashSessions,
    expenses,
    payrollEntries,
    managerInvites,
    paymentIntents,
    fleetAccounts,
    fleetInvoices,
    auditEntries,
  };
}

export async function signInWithSupabase(
  email: string,
  password: string
): Promise<{ userId: string } | { error: string }> {
  if (!supabase) return { error: 'Service serveur non configuré.' };
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    return { error: error ? mapSupabaseAuthError(error.message) : 'Identifiants invalides.' };
  }
  return { userId: data.user.id };
}

export async function signUpWithSupabase(payload: {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  city: string;
  stationName?: string;
  commune?: string;
  requestedPlan: PlanId;
}): Promise<
  { userId: string; needsEmailConfirmation: boolean } | { error: string }
> {
  if (!supabase) return { error: 'Service serveur non configuré.' };
  const avatarUrl = await getEmailAvatarUrl(payload.email);
  const { data, error } = await supabase.auth.signUp({
    email: payload.email.trim().toLowerCase(),
    password: payload.password,
    options: {
      emailRedirectTo: buildAuthCallbackUrl('#/login', window.location.origin),
      data: {
        full_name: payload.fullName.trim(),
        phone: payload.phone.trim(),
        city: payload.city,
        station_name: payload.stationName?.trim() ?? '',
        commune: payload.commune ?? '',
        // New owners always start on the free trial. Paid plans are selected
        // later from Subscription, never through a registration deep link.
        requested_plan: 'free_trial',
        ...(avatarUrl ? { avatar_url: avatarUrl } : {}),
      },
    },
  });
  if (error || !data.user) {
    return { error: error ? mapSupabaseAuthError(error.message) : 'Impossible de créer le compte.' };
  }
  return {
    userId: data.user.id,
    needsEmailConfirmation: !data.session,
  };
}

export async function getSupabaseSessionUserId(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user?.id ?? null;
}

export async function requestPasswordResetSupabase(
  email: string
): Promise<{ ok: true } | { error: string }> {
  if (!supabase) return { error: 'Service serveur non configuré.' };
  const parsed = emailSchema.safeParse(email);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Adresse e-mail invalide.' };
  }
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: buildAuthCallbackUrl('#/reset-password', window.location.origin),
  });
  if (error) return { error: mapSupabaseAuthError(error.message) };
  return { ok: true };
}

export interface SupabaseOnboardingInput {
  userId: string;
  currentPlan: PlanId;
  fullName: string;
  phone: string;
  city: string;
  station: {
    name: string;
    city: string;
    commune: string;
    phone: string;
    openingHours: string;
    managerName: string;
    managerPhone: string;
    commissionRate: number;
  };
  bays: Array<{
    number: number;
    name: string;
    type: Bay['type'];
    estimatedMinutes: number;
  }>;
  washers: Array<{
    fullName: string;
    phone: string;
    specialty: string;
    commissionPercent: number;
  }>;
  tasks: Array<{
    title: string;
    description: string;
    kind: DailyTask['kind'];
    icon: DailyTask['icon'];
  }>;
  subscriptionRequest?: {
    requestedPlan: PlanId;
    amount: number;
    paymentMethod: PaymentMethod;
    paymentReference: string;
  };
}

export async function saveOnboardingToSupabase(
  input: SupabaseOnboardingInput
): Promise<
  | { stationId: string; bayIds: string[]; washerIds: string[]; taskIds: string[]; subscriptionRequestId?: string }
  | { error: string }
> {
  if (!supabase) return { error: 'Service serveur non configuré.' };

  const subscription = input.subscriptionRequest;
  // The profile lock in complete_onboarding makes a retry idempotent. This
  // stable key also lets the client recover the request after a lost response.
  const onboardingLocalId = `onboarding-${input.userId}`;
  const payload = {
    user_id: input.userId,
    station: {
      ...input.station,
      local_id: `onboarding-station-${input.userId}`,
    },
    bays: input.bays,
    washers: input.washers,
    tasks: input.tasks,
    profile: {
      full_name: input.fullName,
      phone: input.phone,
      city: input.city,
    },
    ...(subscription ? {
      subscription_request: {
        current_plan: input.currentPlan,
        requested_plan: subscription.requestedPlan,
        amount: subscription.amount,
        payment_method: subscription.paymentMethod,
        payment_reference: subscription.paymentReference,
        local_id: onboardingLocalId,
        provider: subscription.paymentMethod.toLowerCase(),
      },
    } : {}),
  };

  let data: unknown = null;
  let rpcErrorMessage: string | null = null;
  try {
    const response = await supabase.rpc('complete_onboarding', { p_payload: payload });
    data = response.data;
    rpcErrorMessage = response.error?.message ?? null;
  } catch (caught) {
    return {
      error: caught instanceof Error
        ? caught.message
        : 'La finalisation du onboarding a échoué. Réessayez sans recréer les éléments.',
    };
  }
  if (rpcErrorMessage) return { error: rpcErrorMessage };

  let result: {
    stationId?: unknown;
    bayIds?: unknown;
    washerIds?: unknown;
    taskIds?: unknown;
    subscriptionRequestId?: unknown;
  } | null;
  try {
    result = (typeof data === 'string' ? JSON.parse(data) : data) as typeof result;
  } catch {
    return { error: 'La réponse de finalisation du onboarding est illisible.' };
  }
  if (!result || typeof result.stationId !== 'string'
    || !Array.isArray(result.bayIds) || !Array.isArray(result.washerIds) || !Array.isArray(result.taskIds)) {
    return { error: 'La réponse de finalisation du onboarding est incomplète.' };
  }

  let subscriptionRequestId = typeof result.subscriptionRequestId === 'string'
    ? result.subscriptionRequestId
    : undefined;
  if (subscription && !subscriptionRequestId) {
    // A committed RPC response can be lost before the client receives it. Find
    // the same request without inserting another one.
    try {
      const { data: existing, error: existingError } = await supabase
        .from('subscription_requests')
        .select('id')
        .eq('user_id', input.userId)
        .eq('local_id', onboardingLocalId)
        .eq('payment_reference', subscription.paymentReference)
        .maybeSingle();
      if (existingError) return { error: existingError.message };
      subscriptionRequestId = existing?.id as string | undefined;
    } catch (caught) {
      return {
        error: caught instanceof Error
          ? caught.message
          : 'La demande a été finalisée mais sa récupération a échoué. Réessayez.',
      };
    }
  }
  if (subscription && !subscriptionRequestId) {
    return { error: 'La demande d’abonnement a été finalisée mais n’a pas pu être retrouvée.' };
  }

  return {
    stationId: result.stationId,
    bayIds: result.bayIds.map(String),
    washerIds: result.washerIds.map(String),
    taskIds: result.taskIds.map(String),
    subscriptionRequestId,
  };
}

export async function updatePasswordSupabase(password: string): Promise<{ ok: true } | { error: string }> {
  if (!supabase) return { error: 'Le service de connexion n’est pas configuré.' };
  const validation = passwordSchema.safeParse(password);
  if (!validation.success) return { error: validation.error.issues[0]?.message ?? 'Mot de passe invalide.' };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: mapSupabaseAuthError(error.message) };
  return { ok: true };
}

export async function resendVerificationSupabase(email: string): Promise<{ ok: true } | { error: string }> {
  if (!supabase) return { error: 'Le service de connexion n’est pas configuré.' };
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return { error: 'Adresse e-mail requise.' };
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: cleanEmail,
    options: { emailRedirectTo: buildAuthCallbackUrl('#/verify-email', window.location.origin) },
  });
  if (error) return { error: mapSupabaseAuthError(error.message) };
  return { ok: true };
}

export async function getSupabaseAuthUser(): Promise<{
  id: string;
  email?: string;
  confirmed: boolean;
} | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return {
    id: data.user.id,
    email: data.user.email,
    confirmed: Boolean(data.user.email_confirmed_at || data.user.confirmed_at),
  };
}

export async function updateTeamMemberPermissionsSupabase(input: {
  stationId: string;
  memberId: string;
  permissions: ManagerPermissions;
}): Promise<{ ok: true } | { error: string }> {
  if (!supabase) return { error: 'Service serveur non configuré.' };
  const { error } = await supabase.rpc('update_team_member_permissions', {
    p_station_id: input.stationId,
    p_member_id: input.memberId,
    p_permissions: input.permissions,
  });
  if (error) return { error: error.message };
  return { ok: true };
}

export async function updateProfileSupabase(input: {
  userId: string;
  fullName: string;
  phone: string;
  city: string;
}): Promise<{ ok: true } | { error: string }> {
  if (!supabase) return { error: 'Service serveur non configuré.' };
  const { error } = await supabase.from('profiles').update({
    full_name: input.fullName.trim(),
    phone: input.phone.trim(),
    city: input.city.trim(),
  }).eq('id', input.userId);
  if (error) return { error: error.message };
  return { ok: true };
}

export async function updateStationSupabase(
  stationId: string,
  input: {
    name: string;
    city: string;
    commune: string;
    phone: string;
    openingHours: string;
    managerName: string;
    managerPhone: string;
    commissionRate: number;
  }
): Promise<{ ok: true } | { error: string }> {
  if (!supabase) return { error: 'Service serveur non configuré.' };
  const { error } = await supabase.from('stations').update({
    name: input.name.trim(),
    city: input.city.trim(),
    commune: input.commune.trim(),
    phone: input.phone.trim(),
    opening_hours: input.openingHours.trim(),
    manager_name: input.managerName.trim(),
    manager_phone: input.managerPhone.trim(),
    commission_rate: Math.round(input.commissionRate),
  }).eq('id', stationId);
  if (error) return { error: error.message };
  return { ok: true };
}

/** Persist the station branding JSONB column (session app identity). */
export async function updateStationBrandingSupabase(
  stationId: string,
  branding: Record<string, unknown>
): Promise<{ ok: true } | { error: string }> {
  if (!supabase) return { error: 'Service serveur non configuré.' };
  const { error } = await supabase
    .from('stations')
    .update({ branding, updated_at: new Date().toISOString() })
    .eq('id', stationId);
  if (error) return { error: error.message };
  return { ok: true };
}

export async function signOutFromSupabase(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function updateProfileStatusSupabase(
  userId: string,
  status: AccountStatus
): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('profiles').update({ status }).eq('id', userId);
  if (error) {
    throw new Error(`Impossible de mettre à jour le statut du compte : ${error.message}`);
  }
}

/**
 * @deprecated La modification directe du plan côté client est bloquée.
 * Utiliser les workflows serveur (RPC d'abonnement / Edge Functions super_admin).
 */
export async function updateProfilePlanSupabase(_userId: string, _plan: PlanId): Promise<void> {
  throw new Error('Modification directe du plan interdite côté client. Utilisez une RPC serveur autorisée.');
}

export interface TicketQuery {
  stationId?: string;
  fromDate?: string;
  toDate?: string;
  plate?: string;
  search?: string;
  status?: TicketStatus | 'all';
  paymentMethod?: PaymentMethod | 'all';
  page?: number;
  pageSize?: number;
}

export interface TicketPage {
  tickets: WashTicket[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

function cleanFilter(value: string): string {
  return value.trim().replace(/[%_,().\\*]/g, '').replace(/\s+/g, ' ').slice(0, 80);
}

function readString(value: unknown, fallback = ''): string {
  return value === null || value === undefined ? fallback : String(value);
}

function readOptionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function readNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function readOptionalNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function dateBoundary(value: string, end = false): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return `${value}T${end ? '23:59:59.999' : '00:00:00.000'}Z`;
  }
  return value;
}

/** Map one wash_tickets row without relying on the 200-row cache query. */
export function mapTicketRow(t: Record<string, unknown>): WashTicket {
  return {
    id: readString(t.id),
    ticketNumber: readString(t.ticket_number),
    stationId: readString(t.station_id),
    plateNumber: readString(t.plate_number),
    clientName: readString(t.client_name),
    clientPhone: readString(t.client_phone),
    vehicleType: String(t.vehicle_type ?? '') as VehicleType,
    formulaId: String(t.formula_id ?? '') as WashFormulaId,
    formulaName: readString(t.formula_name),
    price: readNumber(t.price),
    paymentMethod: String(t.payment_method ?? 'cash') as PaymentMethod,
    paid: Boolean(t.paid),
    status: String(t.status ?? '') as TicketStatus,
    bayId: readOptionalString(t.bay_id),
    washerIds: Array.isArray(t.washer_ids)
      ? t.washer_ids.filter((id): id is string => typeof id === 'string')
      : [],
    notes: readOptionalString(t.notes),
    createdAt: readString(t.created_at),
    startedAt: readOptionalString(t.started_at),
    completedAt: readOptionalString(t.completed_at),
    estimatedMinutes: readNumber(t.estimated_minutes),
    originalPrice: readOptionalNumber(t.original_price),
    discountAmount: readOptionalNumber(t.discount_amount),
    readyAt: readOptionalString(t.ready_at),
    cancelledAt: readOptionalString(t.cancelled_at),
    cancelReason: readOptionalString(t.cancel_reason),
    updatedAt: readOptionalString(t.updated_at),
    ...(t.vehicle_meta && typeof t.vehicle_meta === 'object' ? { vehicleMeta: t.vehicle_meta as WashTicket['vehicleMeta'] } : {}),
    ...(readOptionalString(t.package_id) ? { packageId: readOptionalString(t.package_id) } : {}),
    ...(readOptionalString(t.package_tier) ? { packageTier: readOptionalString(t.package_tier) as WashTicket['packageTier'] } : {}),
    ...(readOptionalString(t.package_name) ? { packageName: readOptionalString(t.package_name) } : {}),
    ...(readOptionalNumber(t.amount_paid) !== undefined ? { amountPaid: readOptionalNumber(t.amount_paid) } : {}),
    ...(Array.isArray(t.service_items) ? { serviceItems: t.service_items as WashTicket['serviceItems'] } : {}),
    ...(Array.isArray(t.supplements) ? { supplements: t.supplements as WashTicket['supplements'] } : {}),
    ...(readOptionalNumber(t.pricing_catalog_version) !== undefined ? { pricingCatalogVersion: readOptionalNumber(t.pricing_catalog_version) } : {}),
  };
}

/**
 * Server-side ticket search and pagination. Filters are applied by Postgres,
 * not by slicing the local IndexedDB snapshot, so large histories remain usable.
 */
export async function fetchSupabaseTicketPage(queryInput: TicketQuery): Promise<TicketPage> {
  if (!supabase) throw new Error('Service serveur non configuré.');
  const page = Math.max(1, Math.floor(queryInput.page ?? 1));
  const pageSize = Math.min(100, Math.max(10, Math.floor(queryInput.pageSize ?? 50)));
  let query = supabase
    .from('wash_tickets')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false });

  if (queryInput.stationId) query = query.eq('station_id', queryInput.stationId);
  if (queryInput.status && queryInput.status !== 'all') query = query.eq('status', queryInput.status);
  if (queryInput.paymentMethod && queryInput.paymentMethod !== 'all') {
    query = query.eq('payment_method', queryInput.paymentMethod);
  }
  if (queryInput.fromDate) query = query.gte('created_at', dateBoundary(queryInput.fromDate));
  if (queryInput.toDate) query = query.lte('created_at', dateBoundary(queryInput.toDate, true));

  const plate = cleanFilter(queryInput.plate ?? '');
  const search = cleanFilter(queryInput.search ?? '');
  if (plate) query = query.ilike('plate_number', `%${plate}%`);
  if (search) {
    query = query.or(
      `plate_number.ilike.%${search}%,ticket_number.ilike.%${search}%,client_name.ilike.%${search}%,client_phone.ilike.%${search}%`
    );
  }

  const from = (page - 1) * pageSize;
  const { data, error, count } = await query.range(from, from + pageSize - 1);
  if (error) throw new Error(error.message);
  const tickets = (data ?? []).map((row) => mapTicketRow(row));
  const total = count ?? tickets.length;
  return {
    tickets,
    total,
    page,
    pageSize,
    hasMore: from + tickets.length < total,
  };
}
