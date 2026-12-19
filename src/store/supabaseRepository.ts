import { supabase } from '../lib/supabase';
import { buildAuthCallbackUrl } from '../lib/authCallback';
import { passwordSchema } from '../lib/validation/schemas';
import { getEmailAvatarUrl } from '../utils/avatar';
import { fromSupabaseRow } from './entityMapper';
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
  WashTicket,
  Washer,
} from '../types';

/**
 * Couche d'accès Supabase PostgreSQL (RLS activé côté serveur).
 * Utilisée automatiquement dès que VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY
 * sont renseignées dans l'environnement.
 */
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
    supabase.from('wash_tickets').select('*').order('created_at', { ascending: false }),
    supabase.from('inventory_items').select('*').order('name', { ascending: true }),
    supabase.from('fleet_clients').select('*').order('last_visit', { ascending: false }),
    supabase.from('daily_tasks').select('*').order('created_at', { ascending: true }),
    supabase.from('subscription_requests').select('*').order('created_at', { ascending: false }),
    supabase.from('support_tickets').select('*').order('updated_at', { ascending: false }),
    supabase.from('support_messages').select('*').order('created_at', { ascending: true }),
    // P1 tables are optional during a rolling migration. A missing table must
    // not erase a valid offline snapshot.
    supabase.from('cash_sessions').select('*').order('opened_at', { ascending: false }),
    supabase.from('expenses').select('*').order('expense_date', { ascending: false }),
    supabase.from('payroll_entries').select('*').order('created_at', { ascending: false }),
    supabase.from('manager_invites').select('*').order('created_at', { ascending: false }),
    supabase.from('payment_intents').select('*').order('started_at', { ascending: false }),
    // P2 tables are optional during a rolling migration.
    supabase.from('fleet_accounts').select('*').order('created_at', { ascending: false }),
    supabase.from('fleet_invoices').select('*').order('created_at', { ascending: false }),
    supabase.from('audit_entries').select('*').order('created_at', { ascending: false }),
  ]);

  if (profilesRes.error) {
    throw new Error('Impossible de charger les données Supabase.');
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
    throw new Error(`Impossible de charger les données Supabase : ${failedQuery.error.message}`);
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

  const tickets: WashTicket[] = (ticketsRes.data ?? []).map((t) => ({
    id: t.id,
    ticketNumber: t.ticket_number,
    stationId: t.station_id,
    plateNumber: t.plate_number,
    clientName: t.client_name,
    clientPhone: t.client_phone,
    vehicleType: t.vehicle_type,
    formulaId: t.formula_id,
    formulaName: t.formula_name,
    price: t.price,
    paymentMethod: t.payment_method as PaymentMethod,
    paid: t.paid,
    status: t.status,
    bayId: t.bay_id ?? undefined,
    washerIds: t.washer_ids ?? [],
    notes: t.notes ?? undefined,
    createdAt: t.created_at,
    startedAt: t.started_at ?? undefined,
    completedAt: t.completed_at ?? undefined,
    estimatedMinutes: t.estimated_minutes,
    originalPrice: t.original_price ?? undefined,
    discountAmount: t.discount_amount ?? undefined,
    readyAt: t.ready_at ?? undefined,
    cancelledAt: t.cancelled_at ?? undefined,
    cancelReason: t.cancel_reason ?? undefined,
    updatedAt: t.updated_at ?? undefined,
  }));

  const inventory: InventoryItem[] = (inventoryRes.data ?? []).map((i) => ({
    id: i.id,
    stationId: i.station_id,
    name: i.name,
    category: i.category,
    quantity: Number(i.quantity),
    unit: i.unit,
    minThreshold: Number(i.min_threshold),
    unitCost: i.unit_cost,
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

  const subscriptionRequests: SubscriptionRequest[] = (subReqRes.data ?? []).map((r) => ({
    id: r.id,
    userId: r.user_id,
    ownerName: users.find((u) => u.id === r.user_id)?.fullName ?? 'Propriétaire',
    stationName: stations.find((s) => s.ownerId === r.user_id)?.name ?? 'Station',
    city: users.find((u) => u.id === r.user_id)?.city ?? 'Abidjan',
    phone: users.find((u) => u.id === r.user_id)?.phone ?? '',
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
  }));

  const messagesByTicket = new Map<string, SupportTicket['messages']>();
  for (const m of msgRes.data ?? []) {
    const sender = users.find((u) => u.id === m.sender_id);
    const list = messagesByTicket.get(m.ticket_id) ?? [];
    list.push({
      id: m.id,
      senderRole: sender?.role === 'super_admin' ? 'super_admin' : 'owner',
      senderName: sender?.fullName ?? 'Utilisateur',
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
    userId: t.user_id,
    ownerName: users.find((u) => u.id === t.user_id)?.fullName ?? 'Client',
    stationName: stations.find((s) => s.ownerId === t.user_id)?.name ?? 'Station',
    subject: t.subject,
    priority: t.priority,
    status: t.status as SupportStatus,
    messages: messagesByTicket.get(t.id) ?? [],
    createdAt: t.created_at,
    updatedAt: t.updated_at,
  }));

  const cashSessions = cashRes.error
    ? undefined
    : ((cashRes.data ?? []) as Record<string, unknown>[]).map(
        (row) => fromSupabaseRow('cashSession', row) as unknown as CashSession
      );
  const expenses = expenseRes.error
    ? undefined
    : ((expenseRes.data ?? []) as Record<string, unknown>[]).map(
        (row) => fromSupabaseRow('expense', row) as unknown as Expense
      );
  const payrollEntries = payrollRes.error
    ? undefined
    : ((payrollRes.data ?? []) as Record<string, unknown>[]).map(
        (row) => fromSupabaseRow('payroll', row) as unknown as PayrollEntry
      );
  const managerInvites = inviteRes.error
    ? undefined
    : ((inviteRes.data ?? []) as Record<string, unknown>[]).map(
        (row) => fromSupabaseRow('managerInvite', row) as unknown as ManagerInvite
      );
  const paymentIntents = intentRes.error
    ? undefined
    : ((intentRes.data ?? []) as Record<string, unknown>[]).map(
        (row) => fromSupabaseRow('paymentIntent', row) as unknown as PaymentIntent
      );
  const fleetAccounts = fleetAccountRes.error
    ? undefined
    : ((fleetAccountRes.data ?? []) as Record<string, unknown>[]).map(
        (row) => fromSupabaseRow('fleetAccount', row) as unknown as FleetAccount
      );
  const fleetInvoices = fleetInvoiceRes.error
    ? undefined
    : ((fleetInvoiceRes.data ?? []) as Record<string, unknown>[]).map(
        (row) => fromSupabaseRow('fleetInvoice', row) as unknown as FleetInvoice
      );
  const auditEntries = auditEntryRes.error
    ? undefined
    : ((auditEntryRes.data ?? []) as Record<string, unknown>[]).map(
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
  if (!supabase) return { error: 'Supabase non configuré.' };
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    return { error: error?.message ?? 'Identifiants invalides.' };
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
  if (!supabase) return { error: 'Supabase non configuré.' };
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
        requested_plan: payload.requestedPlan,
        ...(avatarUrl ? { avatar_url: avatarUrl } : {}),
      },
    },
  });
  if (error || !data.user) {
    return { error: error?.message ?? 'Impossible de créer le compte.' };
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
  if (!supabase) return { error: 'Supabase non configuré.' };
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: buildAuthCallbackUrl('#/reset-password', window.location.origin),
  });
  if (error) return { error: error.message };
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
  if (!supabase) return { error: 'Supabase non configuré.' };

  const { data: stationRow, error: stationErr } = await supabase
    .from('stations')
    .insert({
      owner_id: input.userId,
      name: input.station.name,
      city: input.station.city,
      commune: input.station.commune,
      phone: input.station.phone,
      opening_hours: input.station.openingHours,
      manager_name: input.station.managerName,
      manager_phone: input.station.managerPhone,
      commission_rate: input.station.commissionRate,
    })
    .select('id')
    .single();

  if (stationErr || !stationRow) {
    return { error: stationErr?.message ?? 'Impossible de créer la station sur Supabase.' };
  }

  const stationId = stationRow.id as string;

  let bayIds: string[] = [];
  if (input.bays.length > 0) {
    const { data: baysData, error: baysErr } = await supabase
      .from('bays')
      .insert(
        input.bays.map((b) => ({
          station_id: stationId,
          number: b.number,
          name: b.name,
          type: b.type,
          status: 'available',
          estimated_minutes: b.estimatedMinutes,
        }))
      )
      .select('id');
    if (baysErr) return { error: baysErr.message };
    bayIds = (baysData ?? []).map((b) => b.id as string);
  }

  let washerIds: string[] = [];
  if (input.washers.length > 0) {
    const { data: washersData, error: washersErr } = await supabase
      .from('washers')
      .insert(
        input.washers.map((w) => ({
          station_id: stationId,
          full_name: w.fullName,
          phone: w.phone,
          specialty: w.specialty,
          status: 'disponible',
          commission_percent: w.commissionPercent,
        }))
      )
      .select('id');
    if (washersErr) return { error: washersErr.message };
    washerIds = (washersData ?? []).map((w) => w.id as string);
  }

  let taskIds: string[] = [];
  if (input.tasks.length > 0) {
    const { data: tasksData, error: tasksErr } = await supabase
      .from('daily_tasks')
      .insert(
        input.tasks.map((t) => ({
          station_id: stationId,
          title: t.title,
          description: t.description,
          kind: t.kind,
          completed: false,
          icon: t.icon,
        }))
      )
      .select('id');
    if (tasksErr) return { error: tasksErr.message };
    taskIds = (tasksData ?? []).map((t) => t.id as string);
  }

  let subscriptionRequestId: string | undefined;
  if (input.subscriptionRequest) {
    const { data: requestRow, error: requestErr } = await supabase
      .from('subscription_requests')
      .insert({
        user_id: input.userId,
        current_plan: input.currentPlan,
        requested_plan: input.subscriptionRequest.requestedPlan,
        amount: input.subscriptionRequest.amount,
        payment_method: input.subscriptionRequest.paymentMethod,
        payment_reference: input.subscriptionRequest.paymentReference,
        status: 'pending',
      })
      .select('id')
      .single();
    if (requestErr || !requestRow) {
      return { error: requestErr?.message ?? 'Impossible de créer la demande d’abonnement.' };
    }
    subscriptionRequestId = requestRow.id as string;
  }

  const { error: profErr } = await supabase
    .from('profiles')
    .update({
      full_name: input.fullName,
      phone: input.phone,
      city: input.city,
      onboarding_completed: true,
    })
    .eq('id', input.userId);

  if (profErr) return { error: profErr.message };

  return { stationId, bayIds, washerIds, taskIds, subscriptionRequestId };
}

export async function updatePasswordSupabase(password: string): Promise<{ ok: true } | { error: string }> {
  if (!supabase) return { error: 'Supabase Auth n’est pas configuré.' };
  const validation = passwordSchema.safeParse(password);
  if (!validation.success) return { error: validation.error.issues[0]?.message ?? 'Mot de passe invalide.' };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: error.message };
  return { ok: true };
}

export async function resendVerificationSupabase(email: string): Promise<{ ok: true } | { error: string }> {
  if (!supabase) return { error: 'Supabase Auth n’est pas configuré.' };
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return { error: 'Adresse e-mail requise.' };
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: cleanEmail,
    options: { emailRedirectTo: buildAuthCallbackUrl('#/verify-email', window.location.origin) },
  });
  if (error) return { error: error.message };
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

export async function updateProfileSupabase(input: {
  userId: string;
  fullName: string;
  phone: string;
  city: string;
}): Promise<{ ok: true } | { error: string }> {
  if (!supabase) return { error: 'Supabase n’est pas configuré.' };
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
  if (!supabase) return { error: 'Supabase n’est pas configuré.' };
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

export async function signOutFromSupabase(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function updateProfileStatusSupabase(
  userId: string,
  status: AccountStatus
): Promise<void> {
  if (!supabase) return;
  await supabase.from('profiles').update({ status }).eq('id', userId);
}

export async function updateProfilePlanSupabase(userId: string, plan: PlanId): Promise<void> {
  if (!supabase) return;
  await supabase.from('profiles').update({ plan }).eq('id', userId);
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

function dateBoundary(value: string, end = false): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return `${value}T${end ? '23:59:59.999' : '00:00:00.000'}Z`;
  }
  return value;
}

/** Map one wash_tickets row without relying on the 200-row cache query. */
export function mapTicketRow(t: any): WashTicket {
  return {
    id: t.id,
    ticketNumber: t.ticket_number,
    stationId: t.station_id,
    plateNumber: t.plate_number,
    clientName: t.client_name,
    clientPhone: t.client_phone,
    vehicleType: t.vehicle_type,
    formulaId: t.formula_id,
    formulaName: t.formula_name,
    price: t.price,
    paymentMethod: t.payment_method as PaymentMethod,
    paid: t.paid,
    status: t.status,
    bayId: t.bay_id ?? undefined,
    washerIds: t.washer_ids ?? [],
    notes: t.notes ?? undefined,
    createdAt: t.created_at,
    startedAt: t.started_at ?? undefined,
    completedAt: t.completed_at ?? undefined,
    estimatedMinutes: t.estimated_minutes,
    originalPrice: t.original_price ?? undefined,
    discountAmount: t.discount_amount ?? undefined,
    readyAt: t.ready_at ?? undefined,
    cancelledAt: t.cancelled_at ?? undefined,
    cancelReason: t.cancel_reason ?? undefined,
    updatedAt: t.updated_at ?? undefined,
  };
}

/**
 * Server-side ticket search and pagination. Filters are applied by Postgres,
 * not by slicing the local IndexedDB snapshot, so large histories remain usable.
 */
export async function fetchSupabaseTicketPage(queryInput: TicketQuery): Promise<TicketPage> {
  if (!supabase) throw new Error('Supabase non configuré.');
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
