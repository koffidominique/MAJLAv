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
  formula_id text not null check (formula_id in ('exterieur', 'complet', 'interieur', 'premium', 'moteur')),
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

drop policy if exists "support_tickets_access" on public.support_tickets;
create policy "support_tickets_access" on public.support_tickets
  for all using (user_id = auth.uid() or public.is_super_admin());

drop policy if exists "support_messages_access" on public.support_messages;
create policy "support_messages_access" on public.support_messages
  for all using (
    public.is_super_admin()
    or exists (
      select 1 from public.support_tickets t
      where t.id = support_messages.ticket_id and t.user_id = auth.uid()
    )
  );
