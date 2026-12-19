-- Tests transactionnels P1. Exécuter dans une transaction puis ROLLBACK.
begin;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('11111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'p1-owner@test.ci', '', now(), '{}',
   '{"full_name":"P1 Owner"}', now(), now()),
  ('22222222-2222-4222-8222-222222222222', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'p1-recipient@test.ci', '', now(), '{}',
   '{"full_name":"P1 Recipient"}', now(), now());

update public.profiles
set full_name = 'P1 Owner', role = 'owner', plan = 'pro', status = 'active', onboarding_completed = true
where id = '11111111-1111-4111-8111-111111111111';
update public.profiles
set full_name = 'P1 Recipient', role = 'owner', plan = 'free_trial', status = 'active', onboarding_completed = false
where id = '22222222-2222-4222-8222-222222222222';

insert into public.stations (id, owner_id, name, commune, city, phone, pricing) values (
  '33333333-3333-4333-8333-333333333333',
  '11111111-1111-4111-8111-111111111111',
  'P1 Station', 'Cocody', 'Abidjan', '0700000000',
  '{"formulas":[{"formulaId":"custom","name":"Custom","description":"Test","basePrice":1000,"estimatedMinutes":20,"enabled":true,"vehiclePrices":{"berline":1200,"suv":1500}}]}'::jsonb
);

insert into public.washers (id, station_id, full_name, phone, commission_percent) values (
  '44444444-4444-4444-8444-444444444444',
  '33333333-3333-4333-8333-333333333333', 'P1 Washer', '0700000001', 20
);

insert into public.wash_tickets (
  id, ticket_number, station_id, plate_number, client_name, vehicle_type,
  formula_id, formula_name, price, payment_method, paid, status, created_at
) values (
  '55555555-5555-4555-8555-555555555555', 'P1-T-1',
  '33333333-3333-4333-8333-333333333333', 'CI-1', 'Client Test', 'berline',
  'custom', 'Custom', 1000, 'cash', true, 'completed', now() - interval '1 hour'
);

insert into public.cash_sessions (
  id, station_id, opened_at, opening_float, actual_by_method, status
) values (
  '66666666-6666-4666-8666-666666666666',
  '33333333-3333-4333-8333-333333333333', now() - interval '2 hours', 5000,
  '{"cash":7000}'::jsonb, 'open'
);

insert into public.payroll_entries (
  id, station_id, washer_id, period_start, period_end, gross_commission,
  advance_amount, net_pay, status
) values (
  '77777777-7777-4777-8777-777777777777',
  '33333333-3333-4333-8333-333333333333',
  '44444444-4444-4444-8444-444444444444',
  now() - interval '1 month', now(), 1000, 200, 800, 'pending'
);

insert into public.fleet_accounts (id, station_id, owner_id, name) values (
  '88888888-8888-4888-8888-888888888888',
  '33333333-3333-4333-8333-333333333333',
  '11111111-1111-4111-8111-111111111111', 'P1 Fleet'
);
insert into public.fleet_invoices (
  id, fleet_account_id, station_id, invoice_number, period_start, period_end, due_date, amount
) values (
  '99999999-9999-4999-8999-999999999999',
  '88888888-8888-4888-8888-888888888888',
  '33333333-3333-4333-8333-333333333333', 'P1-INV-1',
  current_date, current_date + 30, current_date + 30, 1000
);

insert into public.payment_intents (
  id, user_id, station_id, reference, amount, plan, current_plan
) values (
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  '11111111-1111-4111-8111-111111111111',
  '33333333-3333-4333-8333-333333333333', 'P1-REF-1', 1000, 'starter', 'free_trial'
);

do $$
declare
  v_blocked boolean;
  v_result boolean;
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);

  if (select count(*) from public.service_formulas
      where station_id = '33333333-3333-4333-8333-333333333333'
        and formula_id = 'custom') <> 5 then
    raise exception 'TEST_FAILED: service_formulas doit exposer cinq types de véhicule';
  end if;
  if (select price from public.service_formulas
      where station_id = '33333333-3333-4333-8333-333333333333'
        and formula_id = 'custom' and vehicle_type = 'berline') <> 1200 then
    raise exception 'TEST_FAILED: prix véhicule incorrect';
  end if;

  update public.cash_sessions set status = 'closed', closed_at = now()
  where id = '66666666-6666-4666-8666-666666666666';
  if (select theoretical_total from public.cash_sessions
      where id = '66666666-6666-4666-8666-666666666666') <> 1000
    or (select expected_total from public.cash_sessions
      where id = '66666666-6666-4666-8666-666666666666') <> 6000
    or (select counted_total from public.cash_sessions
      where id = '66666666-6666-4666-8666-666666666666') <> 7000
    or (select difference from public.cash_sessions
      where id = '66666666-6666-4666-8666-666666666666') <> 1000
    or not (select locked from public.cash_sessions
      where id = '66666666-6666-4666-8666-666666666666') then
    raise exception 'TEST_FAILED: calcul ou verrouillage de clôture incorrect';
  end if;

  v_blocked := false;
  begin
    update public.cash_sessions set notes = 'modification interdite'
    where id = '66666666-6666-4666-8666-666666666666';
  exception when others then
    if sqlerrm like '%immuable%' then v_blocked := true; else raise; end if;
  end;
  if not v_blocked then raise exception 'TEST_FAILED: clôture verrouillée modifiable'; end if;

  perform set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
  insert into public.expenses (
    id, station_id, category, label, amount, payment_method, expense_date, receipt_url
  ) values (
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    '33333333-3333-4333-8333-333333333333', 'other', 'Dépense test', 500, 'cash',
    now(), 'https://example.test/justificatif.pdf'
  );
  if (select author_id from public.expenses
      where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')
      <> '11111111-1111-4111-8111-111111111111' then
    raise exception 'TEST_FAILED: auteur de dépense non renseigné';
  end if;
  v_blocked := false;
  begin
    update public.expenses set author_id = '22222222-2222-4222-8222-222222222222'
    where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  exception when others then
    if sqlerrm like '%immuable%' then v_blocked := true; else raise; end if;
  end;
  if not v_blocked then raise exception 'TEST_FAILED: auteur de dépense modifiable'; end if;
  perform set_config('request.jwt.claim.sub', '', true);

  update public.payroll_entries set status = 'paid', payment_method = 'cash'
  where id = '77777777-7777-4777-8777-777777777777';
  if (select paid_at from public.payroll_entries
      where id = '77777777-7777-4777-8777-777777777777') is null then
    raise exception 'TEST_FAILED: date de versement absente';
  end if;
  if (select amount from public.washer_payouts
      where id = '77777777-7777-4777-8777-777777777777') <> 800 then
    raise exception 'TEST_FAILED: vue washer_payouts incorrecte';
  end if;
  v_blocked := false;
  begin
    update public.payroll_entries set receipt_number = 'modification-interdite'
    where id = '77777777-7777-4777-8777-777777777777';
  exception when others then
    if sqlerrm like '%immuable%' then v_blocked := true; else raise; end if;
  end;
  if not v_blocked then raise exception 'TEST_FAILED: versement soldé modifiable'; end if;

  if (select count(*) from public.fleet_companies
      where id = '88888888-8888-4888-8888-888888888888') <> 1 then
    raise exception 'TEST_FAILED: vue fleet_companies incorrecte';
  end if;

  insert into public.audit_entries (
    id, station_id, actor_id, actor_name, action, label, old_value, new_value
  ) values (
    'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    '33333333-3333-4333-8333-333333333333',
    '11111111-1111-4111-8111-111111111111', 'P1 Owner', 'plan_changed', 'Plan',
    '{"plan":"free_trial"}'::jsonb, '{"plan":"pro"}'::jsonb
  );
  if (select entity_type from public.audit_logs
      where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') <> 'station' then
    raise exception 'TEST_FAILED: entité audit non normalisée';
  end if;
  v_blocked := false;
  begin
    update public.audit_entries set label = 'modification interdite'
    where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  exception when others then
    if sqlerrm like '%immuable%' then v_blocked := true; else raise; end if;
  end;
  if not v_blocked then raise exception 'TEST_FAILED: audit modifiable'; end if;

  update public.payment_intents
  set status = 'succeeded', transaction_id = 'P1-TX-1',
      webhook_payload = '{"id":"evt_p1"}'::jsonb
  where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  if (select status from public.payment_transactions
      where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') <> 'verified'
    or (select verified_at from public.payment_intents
      where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') is null then
    raise exception 'TEST_FAILED: paiement non vérifié';
  end if;
  v_blocked := false;
  begin
    update public.payment_intents set status = 'failed'
    where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  exception when others then
    if sqlerrm like '%changer de statut%' then v_blocked := true; else raise; end if;
  end;
  if not v_blocked then raise exception 'TEST_FAILED: paiement vérifié modifiable'; end if;

  insert into public.notifications (id, station_id, user_id, title, body) values (
    'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    '33333333-3333-4333-8333-333333333333',
    '11111111-1111-4111-8111-111111111111', 'Titre', 'Corps'
  );
  update public.notifications set read_at = now()
  where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  v_blocked := false;
  begin
    update public.notifications set title = 'autre titre'
    where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  exception when others then
    if sqlerrm like '%Seul le statut%' then v_blocked := true; else raise; end if;
  end;
  if not v_blocked then raise exception 'TEST_FAILED: contenu notification modifiable'; end if;

  insert into public.push_subscriptions (
    id, user_id, station_id, endpoint, p256dh, auth
  ) values (
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
    '11111111-1111-4111-8111-111111111111',
    '33333333-3333-4333-8333-333333333333',
    'https://push.example/p1-test', 'key', 'secret'
  );

  insert into public.manager_invites (
    id, station_id, owner_id, email, role, permissions, invite_token, status, expires_at
  ) values
    ('ffffffff-ffff-4fff-8fff-ffffffffffff',
     '33333333-3333-4333-8333-333333333333',
     '11111111-1111-4111-8111-111111111111', 'p1-recipient@test.ci',
     'manager', '{}'::jsonb, 'p1-expired', 'pending', now() - interval '1 minute'),
    ('abababab-abab-4bab-8bab-abababababab',
     '33333333-3333-4333-8333-333333333333',
     '11111111-1111-4111-8111-111111111111', 'p1-recipient@test.ci',
     'manager', '{}'::jsonb, 'p1-valid', 'pending', now() + interval '1 hour');

  if (select token_hash from public.manager_invites
      where id = 'abababab-abab-4bab-8bab-abababababab')
      <> encode(extensions.digest('p1-valid', 'sha256'), 'hex') then
    raise exception 'TEST_FAILED: empreinte invitation incorrecte';
  end if;

  perform set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
  v_blocked := false;
  begin
    perform public.accept_manager_invite('p1-expired');
  exception when others then
    if sqlerrm like '%expiré%' then v_blocked := true; else raise; end if;
  end;
  if not v_blocked then raise exception 'TEST_FAILED: invitation expirée acceptée'; end if;

  v_result := public.accept_manager_invite('p1-valid');
  if not v_result
    or (select owner_id from public.profiles
        where id = '22222222-2222-4222-8222-222222222222')
        <> '11111111-1111-4111-8111-111111111111'
    or (select status from public.manager_invites
        where id = 'abababab-abab-4bab-8bab-abababababab') <> 'accepted' then
    raise exception 'TEST_FAILED: acceptation invitation incorrecte';
  end if;
  perform set_config('request.jwt.claim.sub', '', true);

  -- La suppression de station doit conserver l'audit en station_id NULL.
  delete from public.stations where id = '33333333-3333-4333-8333-333333333333';
  if (select station_id from public.audit_entries
      where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') is not null
    or not exists (select 1 from public.audit_entries
      where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') then
    raise exception 'TEST_FAILED: audit perdu lors de la suppression de station';
  end if;
end;
$$;

rollback;
select 'P1 business runtime tests passed' as result;
