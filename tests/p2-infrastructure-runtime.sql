begin;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('11111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'p2-owner@test.ci', '', now(), '{}',
   '{"full_name":"P2 Owner"}', now(), now()),
  ('22222222-2222-4222-8222-222222222222', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'p2-other@test.ci', '', now(), '{}',
   '{"full_name":"P2 Other"}', now(), now());

update public.profiles
set full_name = 'P2 Owner', role = 'owner', plan = 'free_trial', status = 'active',
    trial_ends_at = now() - interval '1 day', owner_id = null, onboarding_completed = true
where id = '11111111-1111-4111-8111-111111111111';
update public.profiles
set full_name = 'P2 Other', role = 'owner', plan = 'free_trial', status = 'active',
    trial_ends_at = now() + interval '1 day', owner_id = null, onboarding_completed = true
where id = '22222222-2222-4222-8222-222222222222';

insert into public.stations (id, owner_id, name, commune, city, phone) values (
  '33333333-3333-4333-8333-333333333333',
  '11111111-1111-4111-8111-111111111111', 'P2 Station', 'Cocody', 'Abidjan', '0700000000'
);
insert into public.washers (id, station_id, full_name, phone, washes_today, earned_today) values (
  '44444444-4444-4444-8444-444444444444',
  '33333333-3333-4333-8333-333333333333', 'P2 Washer', '0700000001', 7, 1400
);
insert into public.notifications (id, station_id, user_id, title, body) values (
  '55555555-5555-4555-8555-555555555555',
  '33333333-3333-4333-8333-333333333333',
  '11111111-1111-4111-8111-111111111111', 'P2 notification', 'Test'
);
insert into public.notification_deliveries (notification_id, channel, provider, status) values (
  '55555555-5555-4555-8555-555555555555', 'push', 'test', 'sent'
);

select public.expire_free_trials();
select public.archive_and_reset_washer_counters();
select public.generate_daily_opening_tasks();

do $$
begin
  if (select status from public.profiles where id = '11111111-1111-4111-8111-111111111111') <> 'expired' then
    raise exception 'TEST_FAILED: essai gratuit non expiré';
  end if;
  if (select status from public.profiles where id = '22222222-2222-4222-8222-222222222222') <> 'active' then
    raise exception 'TEST_FAILED: essai futur expiré';
  end if;
  if (select washes_today from public.washers where id = '44444444-4444-4444-8444-444444444444') <> 0
    or (select earned_today from public.washers where id = '44444444-4444-4444-8444-444444444444') <> 0 then
    raise exception 'TEST_FAILED: compteurs non réinitialisés';
  end if;
  if (select washes from public.washer_daily_stats
      where washer_id = '44444444-4444-4444-8444-444444444444'
        and stat_date = current_date - 1) <> 7
    or (select earned from public.washer_daily_stats
      where washer_id = '44444444-4444-4444-8444-444444444444'
        and stat_date = current_date - 1) <> 1400 then
    raise exception 'TEST_FAILED: archive laveur incorrecte';
  end if;

  -- Un second passage ne doit pas écraser l'archive avec des compteurs à zéro.
  perform public.archive_and_reset_washer_counters();
  if (select washes from public.washer_daily_stats
      where washer_id = '44444444-4444-4444-8444-444444444444'
        and stat_date = current_date - 1) <> 7 then
    raise exception 'TEST_FAILED: archive écrasée au retry';
  end if;

  -- Si de nouvelles activités arrivent avant un retry dans la même journée,
  -- l'archive existante ne doit pas les effacer.
  update public.washers
  set washes_today = 3, earned_today = 600
  where id = '44444444-4444-4444-8444-444444444444';
  perform public.archive_and_reset_washer_counters();
  if (select washes_today from public.washers
      where id = '44444444-4444-4444-8444-444444444444') <> 3
    or (select earned_today from public.washers
      where id = '44444444-4444-4444-8444-444444444444') <> 600 then
    raise exception 'TEST_FAILED: nouvelle activité effacée par un retry';
  end if;
  if (select washes from public.washer_daily_stats
      where washer_id = '44444444-4444-4444-8444-444444444444'
        and stat_date = current_date - 1) <> 7 then
    raise exception 'TEST_FAILED: archive existante modifiée';
  end if;

  if (select count(*) from public.daily_tasks
      where station_id = '33333333-3333-4333-8333-333333333333'
        and local_id = 'opening:33333333-3333-4333-8333-333333333333:' || current_date::text) <> 1 then
    raise exception 'TEST_FAILED: tâche quotidienne dupliquée ou absente';
  end if;
  perform public.generate_daily_opening_tasks();
  if (select count(*) from public.daily_tasks
      where station_id = '33333333-3333-4333-8333-333333333333'
        and local_id = 'opening:33333333-3333-4333-8333-333333333333:' || current_date::text) <> 1 then
    raise exception 'TEST_FAILED: tâche quotidienne non idempotente';
  end if;

  if (select count(*) from cron.job
      where jobname in ('p2_expire_free_trials', 'p2_archive_washer_counters', 'p2_daily_opening_tasks')) <> 3 then
    raise exception 'TEST_FAILED: jobs pg_cron absents';
  end if;
  if (select count(*) from storage.buckets
      where id in ('station-logos', 'subscription-proofs', 'expense-receipts', 'exports')
        and public = false) <> 4 then
    raise exception 'TEST_FAILED: bucket public ou absent';
  end if;
  if (select count(distinct tablename) from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public'
        and tablename in ('profiles', 'stations', 'washers', 'inventory_items', 'fleet_clients',
          'subscription_requests', 'support_tickets', 'washer_daily_stats', 'notification_deliveries')) <> 9 then
    raise exception 'TEST_FAILED: publication Realtime incomplète';
  end if;
end;
$$;

-- RLS : un autre utilisateur ne voit pas les livraisons de cette station.
set local role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
do $$
begin
  if (select count(*) from public.notification_deliveries
      where notification_id = '55555555-5555-4555-8555-555555555555') <> 0 then
    raise exception 'TEST_FAILED: livraison visible par un autre utilisateur';
  end if;
end;
$$;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $$
begin
  if (select count(*) from public.notification_deliveries
      where notification_id = '55555555-5555-4555-8555-555555555555') <> 1 then
    raise exception 'TEST_FAILED: livraison invisible pour le destinataire';
  end if;
end;
$$;

rollback;
select 'P2 infrastructure runtime tests passed' as result;
