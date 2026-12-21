-- The client-facing storefront is public. Expose only the already-sanitized
-- active/upcoming campaign selected for the requested surface; campaign
-- administration tables remain protected by RLS and are never granted here.
-- Remove the original zero-argument overload; otherwise PostgreSQL considers
-- it ambiguous with this defaulted surface argument when callers pass no args.
drop function if exists public.get_seasonal_campaign();

create function public.get_seasonal_campaign(p_surface text default 'professional')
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
      and c.target_surfaces ? p_surface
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

revoke all on function public.get_seasonal_campaign(text) from public;
grant execute on function public.get_seasonal_campaign(text) to anon, authenticated;
