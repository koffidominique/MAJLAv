begin;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('21111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'p2-rls-owner@test.ci', '', now(), '{}', '{}', now(), now()),
  ('22222222-2222-4222-8222-222222222222', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'p2-rls-other@test.ci', '', now(), '{}', '{}', now(), now());
update public.profiles
set role = 'owner', plan = 'pro', status = 'active', owner_id = null, onboarding_completed = true
where id in ('21111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222');

insert into public.stations (id, owner_id, name, commune, city, phone) values (
  '23333333-3333-4333-8333-333333333333',
  '21111111-1111-4111-8111-111111111111', 'P2 RLS Station', 'Cocody', 'Abidjan', '0700000005'
);
insert into public.washers (id, station_id, full_name, phone) values (
  '24444444-4444-4444-8444-444444444444',
  '23333333-3333-4333-8333-333333333333', 'P2 RLS Washer', '0700000006'
);
insert into public.washer_daily_stats (washer_id, station_id, stat_date, washes, earned) values (
  '24444444-4444-4444-8444-444444444444',
  '23333333-3333-4333-8333-333333333333', current_date - 1, 4, 800
);
insert into public.notifications (id, station_id, user_id, title, body) values (
  '25555555-5555-4555-8555-555555555555',
  '23333333-3333-4333-8333-333333333333',
  '21111111-1111-4111-8111-111111111111', 'P2 RLS', 'Test'
);
insert into public.notification_deliveries (notification_id, channel, provider, status) values (
  '25555555-5555-4555-8555-555555555555', 'push', 'test', 'sent'
);

do $$
begin
  if has_table_privilege('authenticated', 'public.notification_deliveries', 'insert')
    or has_table_privilege('authenticated', 'public.washer_daily_stats', 'insert') then
    raise exception 'TEST_FAILED: insertion publique sur les nouvelles tables';
  end if;
  if not has_table_privilege('service_role', 'public.notification_deliveries', 'insert')
    or not has_table_privilege('service_role', 'public.washer_daily_stats', 'insert') then
    raise exception 'TEST_FAILED: service_role ne peut pas écrire les livraisons/archives';
  end if;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
do $$
begin
  if (select count(*) from public.washer_daily_stats
      where station_id = '23333333-3333-4333-8333-333333333333') <> 0 then
    raise exception 'TEST_FAILED: archive visible par une autre station';
  end if;
  if (select count(*) from public.notification_deliveries
      where notification_id = '25555555-5555-4555-8555-555555555555') <> 0 then
    raise exception 'TEST_FAILED: livraison visible par un autre utilisateur';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', '21111111-1111-4111-8111-111111111111', true);

-- PostgREST insert(...).select('id') utilise RETURNING. Le propriétaire doit
-- pouvoir lire la nouvelle ligne pendant cette opération, pas seulement après.
do $$
declare
  v_station_id uuid;
begin
  insert into public.stations (owner_id, name, commune, city, phone) values (
    '21111111-1111-4111-8111-111111111111',
    'P2 RLS RETURNING Station', 'Cocody', 'Abidjan', '0700000007'
  ) returning id into v_station_id;
  if v_station_id is null then
    raise exception 'TEST_FAILED: INSERT RETURNING sans identifiant';
  end if;
end;
$$;

do $$
begin
  if (select count(*) from public.washer_daily_stats
      where station_id = '23333333-3333-4333-8333-333333333333') <> 1 then
    raise exception 'TEST_FAILED: archive invisible pour le propriétaire';
  end if;
  if (select count(*) from public.notification_deliveries
      where notification_id = '25555555-5555-4555-8555-555555555555') <> 1 then
    raise exception 'TEST_FAILED: livraison invisible pour le destinataire';
  end if;
end;
$$;

rollback;
select 'P2 RLS runtime tests passed' as result;
