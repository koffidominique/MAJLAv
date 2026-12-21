-- Seasonal Experience Engine: campaigns, SuperAdmin-only writes and a public-safe runtime RPC.
-- Campaign seeds are insert-only so repeated migration/bootstrap runs never overwrite edits.

create table if not exists public.seasonal_experience_settings (
  singleton boolean primary key default true check (singleton),
  global_enabled boolean not null default true,
  suspended_until timestamptz,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.seasonal_campaigns (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,79}$'),
  name text not null check (length(btrim(name)) between 2 and 100),
  event_type text not null check (event_type in ('christmas', 'new_year', 'custom')),
  description text,
  enabled boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'published', 'suspended', 'archived')),
  start_at timestamptz not null,
  end_at timestamptz,
  timezone text not null default 'Africa/Abidjan',
  priority integer not null default 0 check (priority between -1000 and 1000),
  animation_preset text not null check (animation_preset in ('christmas-premium', 'new-year-2027-premium', 'generic-premium')),
  intensity text not null default 'balanced' check (intensity in ('subtle', 'balanced', 'spectacular')),
  target_surfaces jsonb not null default '["client", "professional"]'::jsonb check (jsonb_typeof(target_surfaces) = 'array'),
  device_targets jsonb not null default '["desktop", "tablet", "mobile"]'::jsonb check (jsonb_typeof(device_targets) = 'array'),
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint seasonal_campaign_dates_valid check (end_at is null or end_at > start_at)
);

create index if not exists idx_seasonal_campaigns_runtime
  on public.seasonal_campaigns (enabled, status, start_at, end_at, priority desc);

create or replace function public.touch_seasonal_campaign_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  if auth.uid() is not null then
    new.updated_by = auth.uid();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_seasonal_campaigns_updated_at on public.seasonal_campaigns;
create trigger trg_seasonal_campaigns_updated_at
  before update on public.seasonal_campaigns
  for each row execute function public.touch_seasonal_campaign_updated_at();

drop trigger if exists trg_seasonal_settings_updated_at on public.seasonal_experience_settings;
create trigger trg_seasonal_settings_updated_at
  before update on public.seasonal_experience_settings
  for each row execute function public.touch_seasonal_campaign_updated_at();

alter table public.seasonal_campaigns enable row level security;
alter table public.seasonal_experience_settings enable row level security;

revoke all on public.seasonal_campaigns from public, anon, authenticated;
revoke all on public.seasonal_experience_settings from public, anon, authenticated;
grant select, insert, update, delete on public.seasonal_campaigns to authenticated;
grant select, insert, update, delete on public.seasonal_experience_settings to authenticated;

drop policy if exists seasonal_campaigns_super_admin_all on public.seasonal_campaigns;
create policy seasonal_campaigns_super_admin_all
  on public.seasonal_campaigns for all to authenticated
  using (
    public.is_super_admin()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'active')
  )
  with check (
    public.is_super_admin()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'active')
  );

drop policy if exists seasonal_settings_super_admin_all on public.seasonal_experience_settings;
create policy seasonal_settings_super_admin_all
  on public.seasonal_experience_settings for all to authenticated
  using (
    public.is_super_admin()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'active')
  )
  with check (
    public.is_super_admin()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'active')
  );

insert into public.seasonal_experience_settings (singleton, global_enabled)
values (true, true)
on conflict (singleton) do nothing;

insert into public.seasonal_campaigns (
  slug, name, event_type, description, enabled, status, start_at, end_at, timezone, priority,
  animation_preset, intensity, target_surfaces, device_targets, settings
)
values
  (
    'christmas-2026', 'Noël 2026', 'christmas', 'Ambiance de Noël premium, discrète et accessible.', true, 'scheduled',
    '2026-12-21T00:00:00+00:00'::timestamptz, '2026-12-28T00:00:00+00:00'::timestamptz, 'Africa/Abidjan', 100,
    'christmas-premium', 'balanced', '["client", "professional"]'::jsonb, '["desktop", "tablet", "mobile"]'::jsonb,
    '{"welcomeMessage":"Joyeux Noël ! Que cette période soit remplie de joie et de réussite.","welcomeDurationSeconds":9,"snowEnabled":true,"lightsEnabled":true,"fireworksEnabled":false,"confettiEnabled":false,"particleCount":28,"fallSpeed":1,"newYearSequence":{"enabled":false,"startAt":"2027-01-01T00:00:00.000Z","durationSeconds":12,"oncePerSession":true}}'::jsonb
  ),
  (
    'new-year-2027', 'Nouvel An 2027', 'new_year', 'Célébration dorée du passage à 2027.', true, 'scheduled',
    '2026-12-28T00:00:00+00:00'::timestamptz, null, 'Africa/Abidjan', 90,
    'new-year-2027-premium', 'balanced', '["client", "professional"]'::jsonb, '["desktop", "tablet", "mobile"]'::jsonb,
    '{"welcomeMessage":"Bienvenue en 2027 ! Nous vous souhaitons une année pleine de succès, de croissance et de nouvelles opportunités.","welcomeDurationSeconds":10,"snowEnabled":false,"lightsEnabled":true,"fireworksEnabled":true,"confettiEnabled":true,"particleCount":24,"fallSpeed":0.8,"newYearSequence":{"enabled":true,"startAt":"2027-01-01T00:00:00.000Z","durationSeconds":18,"oncePerSession":true}}'::jsonb
  )
on conflict (slug) do nothing;

-- Exposes only one time-valid, published campaign with visual settings. The
-- administrative tables remain invisible to ordinary authenticated users.
create or replace function public.get_seasonal_campaign()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with global_config as (
    select global_enabled, suspended_until
    from public.seasonal_experience_settings
    where singleton = true
    limit 1
  ), candidates as (
    select c.*,
      (c.start_at <= now() and (c.end_at is null or now() < c.end_at)) as is_active
    from public.seasonal_campaigns c
    cross join global_config g
    where g.global_enabled
      and (g.suspended_until is null or now() >= g.suspended_until)
      and c.enabled
      and c.status in ('scheduled', 'published')
      and ((c.start_at <= now() and (c.end_at is null or now() < c.end_at)) or c.start_at > now())
  )
  select jsonb_build_object(
    'id', c.id,
    'slug', c.slug,
    'name', c.name,
    'event_type', c.event_type,
    'description', c.description,
    'enabled', c.enabled,
    'status', c.status,
    'start_at', c.start_at,
    'end_at', c.end_at,
    'timezone', c.timezone,
    'priority', c.priority,
    'animation_preset', c.animation_preset,
    'intensity', c.intensity,
    'target_surfaces', c.target_surfaces,
    'device_targets', c.device_targets,
    'settings', c.settings
  )
  from candidates c
  order by c.is_active desc,
    case when c.is_active then c.priority end desc nulls last,
    case when c.is_active then c.start_at end desc nulls last,
    case when not c.is_active then c.start_at end asc nulls last,
    c.id
  limit 1;
$$;

revoke all on function public.get_seasonal_campaign() from public, anon;
grant execute on function public.get_seasonal_campaign() to authenticated;
