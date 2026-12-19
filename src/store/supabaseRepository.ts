import { supabase } from '../lib/supabase';
import type {
  AccountStatus,
  Bay,
  DailyTask,
  ERPDatabase,
  FleetClient,
  InventoryItem,
  PaymentMethod,
  PlanId,
  Station,
  SubscriptionRequest,
  SupportStatus,
  SupportTicket,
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
  ] = await Promise.all([
    supabase.from('profiles').select('*').order('created_at', { ascending: true }),
    supabase.from('stations').select('*').order('created_at', { ascending: true }),
    supabase.from('bays').select('*').order('number', { ascending: true }),
    supabase.from('washers').select('*').order('hired_at', { ascending: true }),
    supabase.from('wash_tickets').select('*').order('created_at', { ascending: false }).limit(200),
    supabase.from('inventory_items').select('*').order('name', { ascending: true }),
    supabase.from('fleet_clients').select('*').order('last_visit', { ascending: false }),
    supabase.from('daily_tasks').select('*').order('created_at', { ascending: true }),
    supabase.from('subscription_requests').select('*').order('created_at', { ascending: false }),
    supabase.from('support_tickets').select('*').order('updated_at', { ascending: false }),
    supabase.from('support_messages').select('*').order('created_at', { ascending: true }),
  ]);

  if (profilesRes.error) {
    throw new Error('Impossible de charger les données Supabase.');
  }

  const users: UserAccount[] = (profilesRes.data ?? []).map((p) => ({
    id: p.id,
    fullName: p.full_name,
    email: p.email,
    phone: p.phone,
    passwordHash: '',
    role: p.role,
    plan: p.plan,
    status: p.status,
    trialStartsAt: p.trial_starts_at ?? undefined,
    trialEndsAt: p.trial_ends_at ?? undefined,
    createdAt: p.created_at,
    city: p.city,
    ownerId: p.owner_id ?? undefined,
    onboardingCompleted: Boolean(p.onboarding_completed),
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
    createdAt: s.created_at,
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
  }));

  const washers: Washer[] = (washersRes.data ?? []).map((w) => ({
    id: w.id,
    stationId: w.station_id,
    fullName: w.full_name,
    phone: w.phone,
    specialty: w.specialty,
    status: w.status,
    commissionPercent: w.commission_percent,
    washesToday: w.washes_today ?? 0,
    earnedToday: w.earned_today ?? 0,
    hiredAt: w.hired_at,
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
    status: r.status,
    adminNote: r.admin_note ?? undefined,
    createdAt: r.created_at,
    reviewedAt: r.reviewed_at ?? undefined,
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
  const { data, error } = await supabase.auth.signUp({
    email: payload.email.trim().toLowerCase(),
    password: payload.password,
    options: {
      data: {
        full_name: payload.fullName.trim(),
        phone: payload.phone.trim(),
        city: payload.city,
        station_name: payload.stationName?.trim() ?? '',
        commune: payload.commune ?? '',
        requested_plan: payload.requestedPlan,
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
    redirectTo: `${window.location.origin}/#/login`,
  });
  if (error) return { error: error.message };
  return { ok: true };
}

export interface SupabaseOnboardingInput {
  userId: string;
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
  | { stationId: string; bayIds: string[]; washerIds: string[]; taskIds: string[] }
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

  if (input.subscriptionRequest) {
    await supabase.from('subscription_requests').insert({
      user_id: input.userId,
      current_plan: 'free_trial',
      requested_plan: input.subscriptionRequest.requestedPlan,
      amount: input.subscriptionRequest.amount,
      payment_method: input.subscriptionRequest.paymentMethod,
      payment_reference: input.subscriptionRequest.paymentReference,
      status: 'pending',
    });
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

  return { stationId, bayIds, washerIds, taskIds };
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
