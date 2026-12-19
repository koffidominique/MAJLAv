-- Correction P2 : ne pas effacer de nouvelles activités si l'archive existe.
create or replace function public.archive_and_reset_washer_counters()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_archived integer := 0;
  v_washer record;
begin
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
