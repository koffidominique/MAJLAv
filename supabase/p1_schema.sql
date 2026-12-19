-- LavePro CI · P1 station operations, payroll, manager permissions and Wave intents.
-- Idempotent migration; run after the initial schema.

alter table public.profiles add column if not exists permissions jsonb;
alter table public.stations add column if not exists pricing jsonb;
alter table public.washers add column if not exists payroll_rule text default 'commission';
alter table public.washers add column if not exists fixed_monthly_salary integer;
alter table public.subscription_requests add column if not exists checkout_session_id text;
alter table public.subscription_requests add column if not exists wave_launch_url text;
alter table public.subscription_requests add column if not exists provider text default 'manual';

create table if not exists public.cash_sessions (
  id uuid primary key default gen_random_uuid(),
  local_id text unique,
  station_id uuid not null references public.stations(id) on delete cascade,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  opening_float integer not null default 0 check (opening_float >= 0),
  actual_by_method jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open', 'closed')),
  closed_by text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  local_id text unique,
  station_id uuid not null references public.stations(id) on delete cascade,
  category text not null check (category in ('water', 'electricity_cie', 'electricity_sodeci', 'products', 'repairs', 'washer_advance', 'other')),
  label text not null,
  amount integer not null check (amount >= 0),
  payment_method text not null check (payment_method in ('cash', 'wave', 'orange_money', 'mtn_momo', 'moov_money')),
  expense_date timestamptz not null default now(),
  washer_id uuid references public.washers(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payroll_entries (
  id uuid primary key default gen_random_uuid(),
  local_id text unique,
  station_id uuid not null references public.stations(id) on delete cascade,
  washer_id uuid not null references public.washers(id) on delete cascade,
  period_start timestamptz not null,
  period_end timestamptz not null,
  gross_commission integer not null default 0 check (gross_commission >= 0),
  advance_amount integer not null default 0 check (advance_amount >= 0),
  net_pay integer not null default 0 check (net_pay >= 0),
  status text not null default 'pending' check (status in ('pending', 'paid')),
  paid_at timestamptz,
  payment_method text check (payment_method in ('cash', 'wave', 'orange_money', 'mtn_momo', 'moov_money')),
  receipt_number text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.manager_invites (
  id uuid primary key default gen_random_uuid(),
  local_id text unique,
  station_id uuid not null references public.stations(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  email text not null,
  role text not null check (role in ('manager', 'cashier')),
  permissions jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  invite_token text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payment_intents (
  id uuid primary key default gen_random_uuid(),
  local_id text unique,
  user_id uuid not null references public.profiles(id) on delete cascade,
  station_id uuid references public.stations(id) on delete set null,
  reference text not null unique,
  checkout_session_id text,
  transaction_id text,
  amount integer not null check (amount >= 0),
  currency text not null default 'XOF' check (currency = 'XOF'),
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'failed', 'expired')),
  plan text not null check (plan in ('starter', 'pro')),
  current_plan text not null,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.wave_webhook_events (
  event_id text primary key,
  event_type text,
  processing_status text not null default 'processing' check (processing_status in ('processing','processed','failed')),
  processed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.wave_webhook_events add column if not exists event_type text;
alter table public.wave_webhook_events add column if not exists processing_status text not null default 'processing';
alter table public.wave_webhook_events add column if not exists created_at timestamptz not null default now();
alter table public.wave_webhook_events alter column processed_at drop not null;

create index if not exists idx_cash_sessions_station on public.cash_sessions(station_id, opened_at desc);
create index if not exists idx_expenses_station_date on public.expenses(station_id, expense_date desc);
create index if not exists idx_payroll_station_period on public.payroll_entries(station_id, period_start, period_end);
create index if not exists idx_invites_station on public.manager_invites(station_id);
create index if not exists idx_payment_intents_user on public.payment_intents(user_id, started_at desc);
create index if not exists idx_payment_intents_reference on public.payment_intents(reference);

create or replace function public.p1_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare table_name text;
begin
  foreach table_name in array array['cash_sessions', 'expenses', 'payroll_entries', 'manager_invites', 'payment_intents'] loop
    execute format('drop trigger if exists trg_p1_touch on public.%I', table_name);
    execute format('create trigger trg_p1_touch before update on public.%I for each row execute function public.p1_touch_updated_at()', table_name);
  end loop;
end;
$$;

-- Station access helpers are security definer to avoid recursive RLS queries.
create or replace function public.can_access_station(p_station_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.stations s
    where s.id = p_station_id and (
      s.owner_id = auth.uid() or public.is_super_admin() or exists (
        select 1 from public.profiles p where p.id = auth.uid() and p.owner_id = s.owner_id
      )
    )
  );
$$;

create or replace function public.is_station_owner(p_station_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.stations s
    where s.id = p_station_id and (s.owner_id = auth.uid() or public.is_super_admin())
  );
$$;

create or replace function public.station_permission(p_station_id uuid, p_permission text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select (p.permissions ->> p_permission)::boolean
    from public.profiles p
    join public.stations s on s.owner_id = p.owner_id
    where p.id = auth.uid() and s.id = p_station_id
  ), false) or public.is_station_owner(p_station_id);
$$;

-- A manager can only delete tickets when explicitly granted.
drop policy if exists "tickets_access_station" on public.wash_tickets;
drop policy if exists "tickets_select_station" on public.wash_tickets;
create policy "tickets_select_station" on public.wash_tickets for select using (public.can_access_station(station_id));
drop policy if exists "tickets_insert_station" on public.wash_tickets;
create policy "tickets_insert_station" on public.wash_tickets for insert with check (public.can_access_station(station_id));
drop policy if exists "tickets_update_station" on public.wash_tickets;
create policy "tickets_update_station" on public.wash_tickets for update using (public.can_access_station(station_id)) with check (public.can_access_station(station_id));
drop policy if exists "tickets_delete_station" on public.wash_tickets;
create policy "tickets_delete_station" on public.wash_tickets for delete using (
  public.is_station_owner(station_id) or public.station_permission(station_id, 'canDeleteTickets')
);

-- Station pricing is a separate permission from operational access.
drop policy if exists "stations_access_owner_or_admin" on public.stations;
drop policy if exists "stations_select_team" on public.stations;
create policy "stations_select_team" on public.stations for select using (
  owner_id = auth.uid() or public.can_access_station(id)
);
drop policy if exists "stations_insert_owner" on public.stations;
create policy "stations_insert_owner" on public.stations for insert with check (owner_id = auth.uid() or public.is_super_admin());
drop policy if exists "stations_update_pricing" on public.stations;
create policy "stations_update_pricing" on public.stations for update using (
  public.is_station_owner(id) or public.station_permission(id, 'canManagePricing')
) with check (
  public.is_station_owner(id) or public.station_permission(id, 'canManagePricing')
);
drop policy if exists "stations_delete_owner" on public.stations;
create policy "stations_delete_owner" on public.stations for delete using (public.is_station_owner(id));

-- Team and payroll permissions.
drop policy if exists "washers_access_station" on public.washers;
drop policy if exists "washers_select_team" on public.washers;
create policy "washers_select_team" on public.washers for select using (public.can_access_station(station_id));
drop policy if exists "washers_insert_team" on public.washers;
create policy "washers_insert_team" on public.washers for insert with check (
  public.is_station_owner(station_id) or public.station_permission(station_id, 'canManageTeam')
);
drop policy if exists "washers_update_team" on public.washers;
create policy "washers_update_team" on public.washers for update using (
  public.is_station_owner(station_id) or public.station_permission(station_id, 'canManageTeam')
) with check (
  public.is_station_owner(station_id) or public.station_permission(station_id, 'canManageTeam')
);
drop policy if exists "washers_delete_team" on public.washers;
create policy "washers_delete_team" on public.washers for delete using (
  public.is_station_owner(station_id) or public.station_permission(station_id, 'canManageTeam')
);

alter table public.cash_sessions enable row level security;
drop policy if exists "cash_select_team" on public.cash_sessions;
create policy "cash_select_team" on public.cash_sessions for select using (public.can_access_station(station_id));
drop policy if exists "cash_insert_close_role" on public.cash_sessions;
create policy "cash_insert_close_role" on public.cash_sessions for insert with check (
  public.is_station_owner(station_id) or public.station_permission(station_id, 'canCloseCash')
);
drop policy if exists "cash_update_close_role" on public.cash_sessions;
create policy "cash_update_close_role" on public.cash_sessions for update using (
  public.is_station_owner(station_id) or public.station_permission(station_id, 'canCloseCash')
) with check (
  public.is_station_owner(station_id) or public.station_permission(station_id, 'canCloseCash')
);
drop policy if exists "cash_delete_owner" on public.cash_sessions;
create policy "cash_delete_owner" on public.cash_sessions for delete using (public.is_station_owner(station_id));

alter table public.expenses enable row level security;
drop policy if exists "expenses_select_profit" on public.expenses;
create policy "expenses_select_profit" on public.expenses for select using (
  public.is_station_owner(station_id) or public.station_permission(station_id, 'canViewProfit')
);
drop policy if exists "expenses_insert_operation" on public.expenses;
create policy "expenses_insert_operation" on public.expenses for insert with check (
  public.is_station_owner(station_id) or public.station_permission(station_id, 'canViewProfit') or public.station_permission(station_id, 'canCloseCash')
);
drop policy if exists "expenses_update_profit" on public.expenses;
create policy "expenses_update_profit" on public.expenses for update using (
  public.is_station_owner(station_id) or public.station_permission(station_id, 'canViewProfit')
) with check (
  public.is_station_owner(station_id) or public.station_permission(station_id, 'canViewProfit')
);
drop policy if exists "expenses_delete_profit" on public.expenses;
create policy "expenses_delete_profit" on public.expenses for delete using (
  public.is_station_owner(station_id) or public.station_permission(station_id, 'canViewProfit')
);

alter table public.payroll_entries enable row level security;
drop policy if exists "payroll_select_team" on public.payroll_entries;
create policy "payroll_select_team" on public.payroll_entries for select using (
  public.is_station_owner(station_id) or public.station_permission(station_id, 'canManageTeam') or public.station_permission(station_id, 'canViewProfit')
);
drop policy if exists "payroll_insert_team" on public.payroll_entries;
create policy "payroll_insert_team" on public.payroll_entries for insert with check (
  public.is_station_owner(station_id) or public.station_permission(station_id, 'canManageTeam')
);
drop policy if exists "payroll_update_team" on public.payroll_entries;
create policy "payroll_update_team" on public.payroll_entries for update using (
  public.is_station_owner(station_id) or public.station_permission(station_id, 'canManageTeam')
) with check (
  public.is_station_owner(station_id) or public.station_permission(station_id, 'canManageTeam')
);
drop policy if exists "payroll_delete_owner" on public.payroll_entries;
create policy "payroll_delete_owner" on public.payroll_entries for delete using (public.is_station_owner(station_id));

alter table public.manager_invites enable row level security;
drop policy if exists "invites_select_owner_or_recipient" on public.manager_invites;
create policy "invites_select_owner_or_recipient" on public.manager_invites for select using (
  public.is_station_owner(station_id) or (auth.uid() is not null and lower(email) = lower((select email from public.profiles where id = auth.uid())))
);
drop policy if exists "invites_insert_owner" on public.manager_invites;
create policy "invites_insert_owner" on public.manager_invites for insert with check (public.is_station_owner(station_id));
drop policy if exists "invites_update_owner" on public.manager_invites;
create policy "invites_update_owner" on public.manager_invites for update using (public.is_station_owner(station_id)) with check (public.is_station_owner(station_id));
drop policy if exists "invites_delete_owner" on public.manager_invites;
create policy "invites_delete_owner" on public.manager_invites for delete using (public.is_station_owner(station_id));

alter table public.payment_intents enable row level security;
drop policy if exists "intents_select_own_or_station" on public.payment_intents;
create policy "intents_select_own_or_station" on public.payment_intents for select using (
  user_id = auth.uid() or public.is_super_admin() or (station_id is not null and public.is_station_owner(station_id))
);
drop policy if exists "intents_insert_own_pending" on public.payment_intents;
create policy "intents_insert_own_pending" on public.payment_intents for insert with check (user_id = auth.uid() and status = 'pending');
drop policy if exists "intents_update_own" on public.payment_intents;
create policy "intents_update_own" on public.payment_intents for update using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "intents_delete_own_pending" on public.payment_intents;
create policy "intents_delete_own_pending" on public.payment_intents for delete using (user_id = auth.uid() and status = 'pending');

alter table public.wave_webhook_events enable row level security;

-- Clients may attach a checkout to their pending intent, but may never mark it
-- paid or change its amount/plan. The service-role webhook is the only actor
-- allowed to make that transition.
create or replace function public.protect_payment_intent()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    if new.user_id is distinct from old.user_id or new.station_id is distinct from old.station_id
       or new.reference is distinct from old.reference or new.amount is distinct from old.amount
       or new.currency is distinct from old.currency or new.plan is distinct from old.plan
       or new.current_plan is distinct from old.current_plan or new.started_at is distinct from old.started_at
       or new.status is distinct from old.status or new.transaction_id is distinct from old.transaction_id then
      raise exception 'Seul le webhook Wave peut modifier les champs sensibles de ce paiement.';
    end if;
    if new.checkout_session_id is distinct from old.checkout_session_id
       and (old.status <> 'pending' or new.checkout_session_id is null) then
      raise exception 'Seul un Checkout en attente peut être rattaché à ce paiement.';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_protect_payment_intent on public.payment_intents;
create trigger trg_protect_payment_intent before update on public.payment_intents for each row execute function public.protect_payment_intent();

-- Permission fields on a profile can only be changed by the invitation RPC.
create or replace function public.protect_profile_security_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null
     and current_setting('lavepro.accept_invite', true) is distinct from 'on'
     and not public.is_super_admin()
     and (new.role is distinct from old.role or new.owner_id is distinct from old.owner_id
       or new.permissions is distinct from old.permissions or new.plan is distinct from old.plan
       or new.status is distinct from old.status) then
    raise exception 'Les rôles, plans et permissions sont gérés par une invitation valide.';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_protect_profile_security on public.profiles;
create trigger trg_protect_profile_security before update on public.profiles for each row execute function public.protect_profile_security_fields();

create or replace function public.accept_manager_invite(p_token text)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  invitation public.manager_invites%rowtype;
  recipient_email text;
begin
  if auth.uid() is null then raise exception 'Connexion requise.'; end if;
  select * into invitation from public.manager_invites where invite_token = p_token and status = 'pending';
  if not found then raise exception 'Invitation invalide ou déjà utilisée.'; end if;
  select email into recipient_email from public.profiles where id = auth.uid();
  if recipient_email is null or lower(recipient_email) <> lower(invitation.email) then
    raise exception 'Cette invitation est réservée à une autre adresse email.';
  end if;
  perform set_config('lavepro.accept_invite', 'on', true);
  update public.profiles
    set role = invitation.role, owner_id = invitation.owner_id,
        permissions = invitation.permissions, status = 'active', onboarding_completed = true
    where id = auth.uid();
  update public.manager_invites set status = 'accepted', updated_at = now() where id = invitation.id;
  perform set_config('lavepro.accept_invite', 'off', true);
  return true;
end;
$$;

-- Closed Z sessions cannot be reopened by a client.
create or replace function public.protect_closed_cash_session()
returns trigger language plpgsql as $$
begin
  if old.status = 'closed' and new.status <> 'closed' then
    raise exception 'Une clôture Z validée ne peut pas être rouverte.';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_protect_closed_cash on public.cash_sessions;
create trigger trg_protect_closed_cash before update on public.cash_sessions for each row execute function public.protect_closed_cash_session();

-- Realtime is opt-in per table and remains filtered by RLS.
do $$
declare table_name text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach table_name in array array['cash_sessions', 'expenses', 'payroll_entries', 'manager_invites', 'payment_intents'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = table_name) then
        execute format('alter publication supabase_realtime add table public.%I', table_name);
      end if;
    end loop;
  end if;
end;
$$;

-- Atomic webhook claim: only service_role may call this function.
create or replace function public.claim_wave_webhook_event(p_event_id text, p_event_type text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  insert into public.wave_webhook_events (event_id, event_type, processing_status)
  values (p_event_id, p_event_type, 'processing')
  on conflict (event_id) do update
    set event_type = excluded.event_type,
        processing_status = 'processing',
        processed_at = null,
        created_at = now()
    where public.wave_webhook_events.processing_status = 'failed';
  return found;
end;
$$;
revoke all on function public.claim_wave_webhook_event(text, text) from public, anon, authenticated;
grant execute on function public.claim_wave_webhook_event(text, text) to service_role;


-- Pricing permission does not include ownership transfer or primary-key changes.
create or replace function public.protect_station_security_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null
     and (new.id is distinct from old.id or new.owner_id is distinct from old.owner_id)
     and old.owner_id <> auth.uid() and not public.is_super_admin() then
    raise exception 'Seul le propriétaire peut modifier l’identité de la station.';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_protect_station_security on public.stations;
create trigger trg_protect_station_security before update on public.stations
for each row execute function public.protect_station_security_fields();
