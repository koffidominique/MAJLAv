-- P2 infrastructure : archive, notifications et Realtime.
-- Storage privé est dans la migration suivante ; aucun job pg_cron n'est créé ici.

-- Les événements Wave historiques sont réutilisés pour tous les Mobile Money.
alter table public.wave_webhook_events add column if not exists provider text;
alter table public.wave_webhook_events add column if not exists payload jsonb not null default '{}'::jsonb;

-- ---------------------------------------------------------------------------
-- Archive quotidienne des compteurs laveurs
-- ---------------------------------------------------------------------------
create table if not exists public.washer_daily_stats (
  id bigint generated always as identity primary key,
  washer_id uuid not null references public.washers(id) on delete cascade,
  station_id uuid not null references public.stations(id) on delete cascade,
  stat_date date not null,
  washes integer not null default 0 check (washes >= 0),
  earned integer not null default 0 check (earned >= 0),
  archived_at timestamptz not null default now(),
  unique (washer_id, stat_date)
);
create index if not exists idx_washer_daily_stats_station_date
  on public.washer_daily_stats(station_id, stat_date desc);

alter table public.washer_daily_stats enable row level security;
revoke all on public.washer_daily_stats from anon, authenticated;
grant select on public.washer_daily_stats to authenticated;
grant all on public.washer_daily_stats to service_role;
drop policy if exists washer_daily_stats_select_station on public.washer_daily_stats;
create policy washer_daily_stats_select_station on public.washer_daily_stats
  for select to authenticated using (
    public.is_super_admin() or public.can_access_station(station_id)
  );

-- ---------------------------------------------------------------------------
-- Journal de livraison des notifications (les contents de notifications restent immuables)
-- ---------------------------------------------------------------------------
create table if not exists public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications(id) on delete cascade,
  channel text not null check (channel in ('sms', 'whatsapp', 'push')),
  provider text not null default 'configurable',
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_notification_deliveries_notification
  on public.notification_deliveries(notification_id, created_at);

create or replace function public.p2_touch_updated_at()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
drop trigger if exists trg_p2_notification_delivery_touch on public.notification_deliveries;
create trigger trg_p2_notification_delivery_touch before update on public.notification_deliveries
  for each row execute function public.p2_touch_updated_at();

alter table public.notification_deliveries enable row level security;
revoke all on public.notification_deliveries from anon, authenticated;
grant select on public.notification_deliveries to authenticated;
grant all on public.notification_deliveries to service_role;
drop policy if exists notification_deliveries_select_recipient on public.notification_deliveries;
create policy notification_deliveries_select_recipient on public.notification_deliveries
  for select to authenticated using (
    public.is_super_admin() or exists (
      select 1 from public.notifications n
      where n.id = notification_id
        and (n.user_id = auth.uid()
          or (n.station_id is not null and public.can_access_station(n.station_id)))
    )
  );

-- ---------------------------------------------------------------------------
-- Fonctions réservées au service_role / pg_cron
-- ---------------------------------------------------------------------------
create or replace function public.expire_free_trials()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_count integer;
begin
  update public.profiles
  set status = 'expired'
  where plan = 'free_trial'
    and trial_ends_at is not null
    and trial_ends_at < now()
    and status <> 'expired';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.archive_and_reset_washer_counters()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_archived integer := 0;
  v_washer record;
begin
  -- Le job est planifié après minuit : current_date - 1 est la journée archivée.
  -- Verrouiller chaque laveur et ne réinitialiser que l'INSERT réellement créé
  -- évite de perdre une nouvelle activité si l'archive existe déjà au retry.
  for v_washer in
    select id, station_id, washes_today, earned_today
    from public.washers
    where washes_today > 0 or earned_today > 0
    order by id
    for update
  loop
    insert into public.washer_daily_stats (
      washer_id, station_id, stat_date, washes, earned
    ) values (
      v_washer.id, v_washer.station_id, current_date - 1,
      v_washer.washes_today, v_washer.earned_today
    ) on conflict (washer_id, stat_date) do nothing;

    if found then
      update public.washers
      set washes_today = 0, earned_today = 0, updated_at = now()
      where id = v_washer.id;
      v_archived := v_archived + 1;
    end if;
  end loop;
  return v_archived;
end;
$$;

create or replace function public.generate_daily_opening_tasks()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_count integer;
begin
  insert into public.daily_tasks (
    station_id, title, description, kind, completed, icon, local_id
  )
  select
    s.id,
    'Tâches d’ouverture',
    'Vérifier la caisse, les baies, les laveurs et le stock de ' || s.name || '.',
    'routine', false, 'sparkles',
    'opening:' || s.id::text || ':' || current_date::text
  from public.stations s
  on conflict (local_id) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Le local_id déterministe utilise l'index unique idx_tasks_local_id existant.

revoke all on function public.expire_free_trials() from public, anon, authenticated;
revoke all on function public.archive_and_reset_washer_counters() from public, anon, authenticated;
revoke all on function public.generate_daily_opening_tasks() from public, anon, authenticated;
grant execute on function public.expire_free_trials() to service_role;
grant execute on function public.archive_and_reset_washer_counters() to service_role;
grant execute on function public.generate_daily_opening_tasks() to service_role;

-- ---------------------------------------------------------------------------
-- Realtime : ajouter les tables opérationnelles sans dupliquer les existentes.
-- ---------------------------------------------------------------------------
do $$
declare
  table_name text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach table_name in array array[
      'profiles', 'stations', 'washers', 'inventory_items', 'fleet_clients',
      'subscription_requests', 'support_tickets', 'washer_daily_stats',
      'notification_deliveries'
    ] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public' and tablename = table_name
      ) then
        execute format('alter publication supabase_realtime add table public.%I', table_name);
      end if;
    end loop;
  end if;
end;
$$;
