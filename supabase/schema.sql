-- =========================================================================
-- LavePro CI — Schéma PostgreSQL / Supabase complet avec sécurité RLS dense
-- Exécutez ce script une seule fois dans l'éditeur SQL de Supabase.
-- =========================================================================

create extension if not exists "pgcrypto";

-- 1. Profils & Rôles (liés à auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(full_name) between 2 and 120),
  email text unique not null,
  phone text not null default '',
  city text not null default 'Abidjan',
  role text not null default 'owner' check (role in ('super_admin', 'owner', 'manager')),
  plan text not null default 'free_trial' check (plan in ('free_trial', 'starter', 'pro')),
  status text not null default 'pending_approval' check (status in ('active', 'pending_approval', 'suspended', 'expired')),
  trial_starts_at timestamptz default now(),
  trial_ends_at timestamptz default (now() + interval '5 days'),
  owner_id uuid references public.profiles(id) on delete set null,
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists onboarding_completed boolean not null default false;

-- Création automatique du profil lors d'une inscription Supabase Auth
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, phone, city, role, plan, status, onboarding_completed)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    new.email,
    coalesce(new.raw_user_meta_data->>'phone', ''),
    coalesce(new.raw_user_meta_data->>'city', 'Abidjan'),
    'owner', -- Toujours 'owner' à l'inscription : seul le webmaster promeut un super_admin en SQL
    'free_trial',
    'active', -- Accès immédiat à l'essai 5 jours chronométré + onboarding guidé
    false
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- 2. Stations de lavage
create table if not exists public.stations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 100),
  commune text not null,
  city text not null default 'Abidjan',
  phone text not null,
  opening_hours text not null default '07:00 - 20:00',
  manager_name text not null default '',
  manager_phone text not null default '',
  commission_rate integer not null default 20 check (commission_rate between 0 and 60),
  branding jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 3. Baies de lavage
create table if not exists public.bays (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references public.stations(id) on delete cascade,
  number integer not null check (number > 0),
  name text not null,
  type text not null default 'standard' check (type in ('standard', 'haute_pression', 'finition', 'moteur')),
  status text not null default 'available' check (status in ('available', 'occupied', 'drying', 'maintenance')),
  current_ticket_id uuid,
  assigned_washer_ids uuid[] not null default '{}',
  estimated_minutes integer not null default 30 check (estimated_minutes between 5 and 240),
  started_at timestamptz,
  unique (station_id, number)
);

-- 4. Laveurs
create table if not exists public.washers (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references public.stations(id) on delete cascade,
  full_name text not null,
  phone text not null default '',
  specialty text not null default 'Lavage complet',
  status text not null default 'disponible' check (status in ('disponible', 'occupe', 'repos')),
  commission_percent integer not null default 20 check (commission_percent between 0 and 60),
  washes_today integer not null default 0 check (washes_today >= 0),
  earned_today integer not null default 0 check (earned_today >= 0),
  hired_at timestamptz not null default now()
);

-- 5. Tickets de lavage
create table if not exists public.wash_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number text not null,
  station_id uuid not null references public.stations(id) on delete cascade,
  bay_id uuid references public.bays(id) on delete set null,
  plate_number text not null,
  client_name text not null,
  client_phone text not null default '',
  vehicle_type text not null check (vehicle_type in ('berline', 'suv', 'pickup', 'moto', 'minibus')),
  formula_id text not null check (
    char_length(formula_id) between 1 and 120
    and formula_id ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]*$'
  ),
  formula_name text not null,
  price integer not null check (price >= 0),
  payment_method text not null check (payment_method in ('cash', 'wave', 'orange_money', 'mtn_momo', 'moov_money')),
  paid boolean not null default false,
  status text not null default 'waiting' check (status in ('waiting', 'washing', 'drying', 'ready', 'completed', 'cancelled')),
  washer_ids uuid[] not null default '{}',
  notes text,
  estimated_minutes integer not null default 30,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz
);

-- 6. Stocks produits (Plan Professionnel)
create table if not exists public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references public.stations(id) on delete cascade,
  name text not null,
  category text not null check (category in ('shampoing', 'cire', 'interieur', 'materiel')),
  quantity numeric(10, 2) not null default 0 check (quantity >= 0),
  unit text not null,
  min_threshold numeric(10, 2) not null default 5,
  unit_cost integer not null default 0,
  updated_at timestamptz not null default now()
);

-- 7. Clients fidèles & flottes VTC (fidélité par plaque, 10 visites = 1 gratuit)
create table if not exists public.fleet_clients (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references public.stations(id) on delete cascade,
  plate_number text not null,
  name text not null,
  phone text not null default '',
  company text,
  washes_count integer not null default 0 check (washes_count >= 0),
  free_washes_redeemed integer not null default 0 check (free_washes_redeemed >= 0),
  total_spent integer not null default 0 check (total_spent >= 0),
  free_wash_threshold integer not null default 10 check (free_wash_threshold > 0),
  last_visit timestamptz not null default now(),
  unique (station_id, plate_number)
);

-- 8. Tâches urgentes & habituelles
create table if not exists public.daily_tasks (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references public.stations(id) on delete cascade,
  title text not null,
  description text not null default '',
  kind text not null default 'routine' check (kind in ('urgent', 'routine')),
  completed boolean not null default false,
  completed_at timestamptz,
  icon text not null default 'sparkles',
  created_at timestamptz not null default now()
);

-- 9. Demandes de souscription / validation de plan
create table if not exists public.subscription_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  current_plan text not null,
  requested_plan text not null check (requested_plan in ('free_trial', 'starter', 'pro')),
  amount integer not null check (amount >= 0),
  payment_method text not null,
  payment_reference text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

-- 10. Support technique
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null,
  priority text not null default 'normal' check (priority in ('urgent', 'normal')),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

-- Index de performance
create index if not exists idx_stations_owner on public.stations(owner_id);
create index if not exists idx_bays_station on public.bays(station_id);
create index if not exists idx_washers_station on public.washers(station_id);
create index if not exists idx_tickets_station_status on public.wash_tickets(station_id, status);
create index if not exists idx_sub_requests_status on public.subscription_requests(status);
create index if not exists idx_support_tickets_user on public.support_tickets(user_id);

-- =========================================================================
-- SÉCURITÉ DENSE : ROW LEVEL SECURITY (RLS) + QUOTAS PAR PLAN
-- =========================================================================

alter table public.profiles enable row level security;
alter table public.stations enable row level security;
alter table public.bays enable row level security;
alter table public.washers enable row level security;
alter table public.wash_tickets enable row level security;
alter table public.inventory_items enable row level security;
alter table public.fleet_clients enable row level security;
alter table public.daily_tasks enable row level security;
alter table public.subscription_requests enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;

-- Helper : vérifie si l'utilisateur connecté est le webmaster (super_admin)
create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'super_admin'
  );
$$;

-- Helper : contrôle strict de la limite de stations selon le plan
create or replace function public.enforce_station_quota()
returns trigger
language plpgsql
as $$
declare
  owner_plan text;
  station_count integer;
begin
  select plan into owner_plan from public.profiles where id = new.owner_id;
  select count(*) into station_count from public.stations where owner_id = new.owner_id;
  if owner_plan in ('free_trial', 'starter') and station_count >= 1 then
    raise exception 'Limite atteinte : votre plan autorise 1 seule station de lavage.';
  end if;
  if owner_plan = 'pro' and station_count >= 5 then
    raise exception 'Limite atteinte : le plan Professionnel autorise 5 stations maximum.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_station_quota on public.stations;
create trigger trg_enforce_station_quota
  before insert on public.stations
  for each row execute function public.enforce_station_quota();

-- Helper : contrôle strict du nombre de laveurs (Starter = 5 max, Essai = 3 max)
create or replace function public.enforce_washer_quota()
returns trigger
language plpgsql
as $$
declare
  owner_plan text;
  washer_count integer;
begin
  select p.plan into owner_plan
  from public.stations s
  join public.profiles p on p.id = s.owner_id
  where s.id = new.station_id;

  select count(*) into washer_count from public.washers where station_id = new.station_id;
  if owner_plan = 'starter' and washer_count >= 5 then
    raise exception 'Le plan Starter limite votre station à 5 laveurs.';
  end if;
  if owner_plan = 'free_trial' and washer_count >= 3 then
    raise exception 'Le plan Essai Gratuit limite votre station à 3 laveurs.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_washer_quota on public.washers;
create trigger trg_enforce_washer_quota
  before insert on public.washers
  for each row execute function public.enforce_washer_quota();

-- Politiques RLS : aucun client ne peut modifier son rôle, son plan ou son statut
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin" on public.profiles
  for select using (id = auth.uid() or owner_id = auth.uid() or public.is_super_admin());

drop policy if exists "profiles_update_strict" on public.profiles;
create policy "profiles_update_strict" on public.profiles
  for update using (id = auth.uid() or public.is_super_admin())
  with check (
    public.is_super_admin()
    or (
      id = auth.uid()
      and role = (select p.role from public.profiles p where p.id = auth.uid())
      and plan = (select p.plan from public.profiles p where p.id = auth.uid())
      and status = (select p.status from public.profiles p where p.id = auth.uid())
    )
  );

drop policy if exists "stations_access_owner_or_admin" on public.stations;
create policy "stations_access_owner_or_admin" on public.stations
  for all using (
    owner_id = auth.uid()
    or exists (select 1 from public.profiles p where p.id = auth.uid() and p.owner_id = stations.owner_id)
    or public.is_super_admin()
  );

drop policy if exists "bays_access_station" on public.bays;
create policy "bays_access_station" on public.bays
  for all using (
    exists (
      select 1 from public.stations s
      where s.id = bays.station_id
      and (s.owner_id = auth.uid() or public.is_super_admin())
    )
  );

drop policy if exists "washers_access_station" on public.washers;
create policy "washers_access_station" on public.washers
  for all using (
    exists (
      select 1 from public.stations s
      where s.id = washers.station_id
      and (s.owner_id = auth.uid() or public.is_super_admin())
    )
  );

drop policy if exists "tickets_access_station" on public.wash_tickets;
create policy "tickets_access_station" on public.wash_tickets
  for all using (
    exists (
      select 1 from public.stations s
      where s.id = wash_tickets.station_id
      and (s.owner_id = auth.uid() or public.is_super_admin())
    )
  );

drop policy if exists "inventory_access_station" on public.inventory_items;
create policy "inventory_access_station" on public.inventory_items
  for all using (
    exists (
      select 1 from public.stations s
      where s.id = inventory_items.station_id
      and (s.owner_id = auth.uid() or public.is_super_admin())
    )
  );

drop policy if exists "fleet_clients_access_station" on public.fleet_clients;
create policy "fleet_clients_access_station" on public.fleet_clients
  for all using (
    exists (
      select 1 from public.stations s
      where s.id = fleet_clients.station_id
      and (s.owner_id = auth.uid() or public.is_super_admin())
    )
  );

drop policy if exists "daily_tasks_access_station" on public.daily_tasks;
create policy "daily_tasks_access_station" on public.daily_tasks
  for all using (
    exists (
      select 1 from public.stations s
      where s.id = daily_tasks.station_id
      and (s.owner_id = auth.uid() or public.is_super_admin())
    )
  );

drop policy if exists "sub_requests_owner_or_admin" on public.subscription_requests;
create policy "sub_requests_owner_or_admin" on public.subscription_requests
  for select using (user_id = auth.uid() or public.is_super_admin());

drop policy if exists "sub_requests_insert_owner" on public.subscription_requests;
create policy "sub_requests_insert_owner" on public.subscription_requests
  for insert with check (user_id = auth.uid() and status = 'pending');

drop policy if exists "sub_requests_update_admin" on public.subscription_requests;
create policy "sub_requests_update_admin" on public.subscription_requests
  for update using (public.is_super_admin());

-- Support is shared by an owner and the manager/cashier profiles attached to
-- that owner. This security-definer helper avoids recursive RLS subqueries.
create or replace function public.can_access_support_ticket(ticket_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles current_profile
    where current_profile.id = auth.uid()
      and (
        current_profile.role = 'super_admin'
        or current_profile.id = ticket_user_id
        or current_profile.owner_id = ticket_user_id
        or (
          current_profile.owner_id is not null
          and exists (
            select 1 from public.profiles ticket_profile
            where ticket_profile.id = ticket_user_id
              and ticket_profile.owner_id = current_profile.owner_id
          )
        )
        or exists (
          select 1 from public.profiles ticket_profile
          where ticket_profile.id = ticket_user_id
            and ticket_profile.owner_id = current_profile.id
        )
      )
  );
$$;

drop policy if exists "support_tickets_access" on public.support_tickets;
create policy "support_tickets_access" on public.support_tickets
  for all
  using (public.can_access_support_ticket(user_id))
  with check (public.can_access_support_ticket(user_id));

drop policy if exists "support_messages_access" on public.support_messages;
create policy "support_messages_access" on public.support_messages
  for all
  using (
    exists (
      select 1 from public.support_tickets t
      where t.id = support_messages.ticket_id
        and public.can_access_support_ticket(t.user_id)
    )
  )
  with check (
    exists (
      select 1 from public.support_tickets t
      where t.id = support_messages.ticket_id
        and public.can_access_support_ticket(t.user_id)
    )
  );

-- =========================================================================
-- MIGRATION PRODUCTION : CRUD hors ligne, LWW et temps réel
-- Exécuter ce bloc après le schéma initial (il est idempotent).
-- =========================================================================

-- local_id conserve l'identifiant temporaire de l'appareil pour rendre les
-- creations idempotentes. id reste toujours l'UUID PostgreSQL/Supabase.
alter table public.stations add column if not exists local_id text;
alter table public.bays add column if not exists local_id text;
alter table public.washers add column if not exists local_id text;
alter table public.wash_tickets add column if not exists local_id text;
alter table public.inventory_items add column if not exists local_id text;
alter table public.fleet_clients add column if not exists local_id text;
alter table public.daily_tasks add column if not exists local_id text;
alter table public.subscription_requests add column if not exists local_id text;
alter table public.support_tickets add column if not exists local_id text;
alter table public.support_messages add column if not exists local_id text;

alter table public.stations add column if not exists updated_at timestamptz not null default now();
alter table public.bays add column if not exists updated_at timestamptz not null default now();
alter table public.washers add column if not exists updated_at timestamptz not null default now();
alter table public.wash_tickets add column if not exists updated_at timestamptz not null default now();
alter table public.inventory_items add column if not exists updated_at timestamptz not null default now();
alter table public.fleet_clients add column if not exists updated_at timestamptz not null default now();
alter table public.daily_tasks add column if not exists updated_at timestamptz not null default now();
alter table public.subscription_requests add column if not exists updated_at timestamptz not null default now();
alter table public.support_tickets add column if not exists updated_at timestamptz not null default now();
alter table public.support_messages add column if not exists updated_at timestamptz not null default now();

create unique index if not exists idx_stations_local_id on public.stations(local_id);
create unique index if not exists idx_bays_local_id on public.bays(local_id);
create unique index if not exists idx_washers_local_id on public.washers(local_id);
create unique index if not exists idx_tickets_local_id on public.wash_tickets(local_id);
create unique index if not exists idx_inventory_local_id on public.inventory_items(local_id);
create unique index if not exists idx_clients_local_id on public.fleet_clients(local_id);
create unique index if not exists idx_tasks_local_id on public.daily_tasks(local_id);
create unique index if not exists idx_subscriptions_local_id on public.subscription_requests(local_id);
create unique index if not exists idx_support_tickets_local_id on public.support_tickets(local_id);
create unique index if not exists idx_support_messages_local_id on public.support_messages(local_id);

-- Le timestamp de conflit est toujours écrit par PostgreSQL, jamais par le
-- navigateur. Le client compare ce timestamp au sien pour le last-write-wins.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'stations', 'bays', 'washers', 'wash_tickets', 'inventory_items',
    'fleet_clients', 'daily_tasks', 'subscription_requests',
    'support_tickets', 'support_messages'
  ] loop
    execute format('drop trigger if exists trg_touch_updated_at on public.%I', table_name);
    execute format(
      'create trigger trg_touch_updated_at before update on public.%I for each row execute function public.touch_updated_at()',
      table_name
    );
  end loop;
end;
$$;

-- Index utilisés par la pagination/filtrage serveur des tickets.
create index if not exists idx_tickets_station_created on public.wash_tickets(station_id, created_at desc);
create index if not exists idx_tickets_plate on public.wash_tickets(plate_number);
create index if not exists idx_tickets_payment on public.wash_tickets(payment_method);
create index if not exists idx_tickets_created on public.wash_tickets(created_at desc);

-- Caissier est un rôle opérationnel rattaché au propriétaire, comme le gérant.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('super_admin', 'owner', 'manager', 'cashier'));

-- Les policies ci-dessous incluent owner, manager et cashier rattachés au même
-- owner_id. is_super_admin() reste security definer pour éviter la récursion RLS.
drop policy if exists "bays_access_station" on public.bays;
create policy "bays_access_station" on public.bays
  for all using (
    exists (
      select 1 from public.stations s
      where s.id = bays.station_id
        and (s.owner_id = auth.uid() or public.is_super_admin()
          or exists (
            select 1 from public.profiles p
            where p.id = auth.uid() and p.owner_id = s.owner_id
          ))
    )
  );

drop policy if exists "washers_access_station" on public.washers;
create policy "washers_access_station" on public.washers
  for all using (
    exists (
      select 1 from public.stations s
      where s.id = washers.station_id
        and (s.owner_id = auth.uid() or public.is_super_admin()
          or exists (
            select 1 from public.profiles p
            where p.id = auth.uid() and p.owner_id = s.owner_id
          ))
    )
  );

drop policy if exists "tickets_access_station" on public.wash_tickets;
create policy "tickets_access_station" on public.wash_tickets
  for all using (
    exists (
      select 1 from public.stations s
      where s.id = wash_tickets.station_id
        and (s.owner_id = auth.uid() or public.is_super_admin()
          or exists (
            select 1 from public.profiles p
            where p.id = auth.uid() and p.owner_id = s.owner_id
          ))
    )
  );

drop policy if exists "inventory_access_station" on public.inventory_items;
create policy "inventory_access_station" on public.inventory_items
  for all using (
    exists (
      select 1 from public.stations s
      where s.id = inventory_items.station_id
        and (s.owner_id = auth.uid() or public.is_super_admin()
          or exists (
            select 1 from public.profiles p
            where p.id = auth.uid() and p.owner_id = s.owner_id
          ))
    )
  );

drop policy if exists "fleet_clients_access_station" on public.fleet_clients;
create policy "fleet_clients_access_station" on public.fleet_clients
  for all using (
    exists (
      select 1 from public.stations s
      where s.id = fleet_clients.station_id
        and (s.owner_id = auth.uid() or public.is_super_admin()
          or exists (
            select 1 from public.profiles p
            where p.id = auth.uid() and p.owner_id = s.owner_id
          ))
    )
  );

drop policy if exists "daily_tasks_access_station" on public.daily_tasks;
create policy "daily_tasks_access_station" on public.daily_tasks
  for all using (
    exists (
      select 1 from public.stations s
      where s.id = daily_tasks.station_id
        and (s.owner_id = auth.uid() or public.is_super_admin()
          or exists (
            select 1 from public.profiles p
            where p.id = auth.uid() and p.owner_id = s.owner_id
          ))
    )
  );

-- stations_access_owner_or_admin est également élargi aux équipes rattachées.
drop policy if exists "stations_access_owner_or_admin" on public.stations;
create policy "stations_access_owner_or_admin" on public.stations
  for all using (
    owner_id = auth.uid()
    or public.is_super_admin()
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.owner_id = stations.owner_id
    )
  );

-- Publication Realtime (idempotent, sans dupliquer les tables si le script est
-- rejoué). Les événements sont filtrés par les policies RLS ci-dessus.
do $$
declare
  table_name text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise notice 'Publication supabase_realtime absente : Realtime sera activé par Supabase.';
    return;
  end if;
  foreach table_name in array array['bays', 'wash_tickets', 'daily_tasks', 'support_messages'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = table_name
    ) then
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    end if;
  end loop;
end;
$$;

-- Les propriétaires peuvent annuler leur propre demande hors ligne ; seul un
-- super_admin peut encore modifier son statut de validation.
drop policy if exists "sub_requests_delete_owner_or_admin" on public.subscription_requests;
create policy "sub_requests_delete_owner_or_admin" on public.subscription_requests
  for delete using (user_id = auth.uid() or public.is_super_admin());

-- =========================================================================
-- P1 : caisse, dépenses, paie, invitations et paiement Wave
-- =========================================================================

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
