-- Jobs pg_cron (fuseau PostgreSQL : UTC, cohérent avec Abidjan).
-- Les noms sont unscheduled puis recréés pour rendre ce script rejouable.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'p2_expire_free_trials') then
    perform cron.unschedule('p2_expire_free_trials');
  end if;
  if exists (select 1 from cron.job where jobname = 'p2_archive_washer_counters') then
    perform cron.unschedule('p2_archive_washer_counters');
  end if;
  if exists (select 1 from cron.job where jobname = 'p2_daily_opening_tasks') then
    perform cron.unschedule('p2_daily_opening_tasks');
  end if;
end;
$$;

select cron.schedule(
  'p2_expire_free_trials',
  '0 * * * *',
  'select public.expire_free_trials();'
);
select cron.schedule(
  'p2_archive_washer_counters',
  '30 0 * * *',
  'select public.archive_and_reset_washer_counters();'
);
select cron.schedule(
  'p2_daily_opening_tasks',
  '0 6 * * *',
  'select public.generate_daily_opening_tasks();'
);
