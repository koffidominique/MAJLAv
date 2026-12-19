begin;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '66666666-6666-4666-8666-666666666666', '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'p2-mobile@test.ci', '', now(), '{}', '{}', now(), now()
);
update public.profiles
set full_name = 'P2 Mobile', role = 'owner', plan = 'free_trial', status = 'active',
    owner_id = null, onboarding_completed = true
where id = '66666666-6666-4666-8666-666666666666';

insert into public.stations (id, owner_id, name, commune, city, phone) values (
  '77777777-7777-4777-8777-777777777777',
  '66666666-6666-4666-8666-666666666666', 'P2 Mobile Station', 'Cocody', 'Abidjan', '0700000002'
);

-- Paiement Wave valide.
insert into public.subscription_requests (
  id, user_id, current_plan, requested_plan, amount, payment_method,
  payment_reference, status, provider, checkout_session_id
) values (
  '88888888-8888-4888-8888-888888888888', '66666666-6666-4666-8666-666666666666',
  'free_trial', 'pro', 25000, 'wave', 'p2-wave-valid', 'pending', 'wave', 'cs_p2_valid'
);
insert into public.payment_intents (
  id, user_id, station_id, reference, checkout_session_id, amount, currency,
  status, plan, current_plan, provider, subscription_request_id
) values (
  '99999999-9999-4999-8999-999999999999', '66666666-6666-4666-8666-666666666666',
  '77777777-7777-4777-8777-777777777777', 'p2-wave-valid', 'cs_p2_valid', 25000, 'XOF',
  'pending', 'pro', 'free_trial', 'wave', '88888888-8888-4888-8888-888888888888'
);

-- Paiement avec un montant incorrect : il ne doit jamais être activé.
insert into public.subscription_requests (
  id, user_id, current_plan, requested_plan, amount, payment_method,
  payment_reference, status, provider, checkout_session_id
) values (
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '66666666-6666-4666-8666-666666666666',
  'free_trial', 'starter', 10000, 'wave', 'p2-wave-bad', 'pending', 'wave', 'cs_p2_bad'
);
insert into public.payment_intents (
  id, user_id, reference, checkout_session_id, amount, currency, status,
  plan, current_plan, provider, subscription_request_id
) values (
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '66666666-6666-4666-8666-666666666666',
  'p2-wave-bad', 'cs_p2_bad', 10000, 'XOF', 'pending', 'starter', 'free_trial',
  'wave', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
);

do $$
declare
  v_result jsonb;
begin
  v_result := public.process_mobile_money_webhook(
    'p2-wave-valid-event', 'wave', 'checkout.session.completed',
    '{"id":"p2-wave-valid-event","type":"checkout.session.completed","data":{"id":"cs_p2_valid","client_reference":"p2-wave-valid","amount":"25000","currency":"XOF","status":"complete"}}'::jsonb
  );
  if v_result->>'result' <> 'activated' then
    raise exception 'TEST_FAILED: activation Wave refusée : %', v_result;
  end if;
  if (select plan from public.profiles where id = '66666666-6666-4666-8666-666666666666') <> 'pro'
    or (select status from public.profiles where id = '66666666-6666-4666-8666-666666666666') <> 'active' then
    raise exception 'TEST_FAILED: profil non activé';
  end if;
  if (select status from public.payment_intents where reference = 'p2-wave-valid') <> 'succeeded'
    or (select status from public.subscription_requests where id = '88888888-8888-4888-8888-888888888888') <> 'approved'
    or (select subscription_request_id from public.payment_intents where reference = 'p2-wave-valid') <> '88888888-8888-4888-8888-888888888888' then
    raise exception 'TEST_FAILED: paiement/demande non cohérents';
  end if;

  v_result := public.process_mobile_money_webhook(
    'p2-wave-valid-event', 'wave', 'checkout.session.completed',
    '{"id":"p2-wave-valid-event","type":"checkout.session.completed","data":{"id":"cs_p2_valid","client_reference":"p2-wave-valid","amount":"25000","currency":"XOF","status":"complete"}}'::jsonb
  );
  if not coalesce((v_result->>'duplicate')::boolean, false) then
    raise exception 'TEST_FAILED: doublon non détecté';
  end if;

  v_result := public.process_mobile_money_webhook(
    'p2-wave-bad-event', 'wave', 'checkout.session.completed',
    '{"id":"p2-wave-bad-event","type":"checkout.session.completed","data":{"id":"cs_p2_bad","client_reference":"p2-wave-bad","amount":"9999","currency":"XOF","status":"complete"}}'::jsonb
  );
  if v_result->>'ignored' <> 'verification_failed'
    or (select status from public.payment_intents where reference = 'p2-wave-bad') <> 'pending'
    or (select status from public.subscription_requests where payment_reference = 'p2-wave-bad') <> 'pending' then
    raise exception 'TEST_FAILED: montant incorrect activé ou intention modifiée';
  end if;

  -- Une référence absente renvoie retry ; après création de l'intention, le
  -- même événement doit pouvoir être rejoué et aboutir.
  v_result := public.process_mobile_money_webhook(
    'p2-wave-late-event', 'wave', 'checkout.session.completed',
    '{"id":"p2-wave-late-event","type":"checkout.session.completed","data":{"id":"cs_p2_late","client_reference":"p2-wave-late","amount":"10000","currency":"XOF","status":"complete"}}'::jsonb
  );
  if v_result->>'reason' <> 'unknown_reference' then
    raise exception 'TEST_FAILED: référence inconnue non retryable';
  end if;
end;
$$;

insert into public.subscription_requests (
  id, user_id, current_plan, requested_plan, amount, payment_method,
  payment_reference, status, provider, checkout_session_id
) values (
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc', '66666666-6666-4666-8666-666666666666',
  'free_trial', 'starter', 10000, 'wave', 'p2-wave-late', 'pending', 'wave', 'cs_p2_late'
);
insert into public.payment_intents (
  id, user_id, reference, checkout_session_id, amount, currency, status,
  plan, current_plan, provider, subscription_request_id
) values (
  'dddddddd-dddd-4ddd-8ddd-dddddddddddd', '66666666-6666-4666-8666-666666666666',
  'p2-wave-late', 'cs_p2_late', 10000, 'XOF', 'pending', 'starter', 'free_trial',
  'wave', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
);

do $$
declare
  v_result jsonb;
begin
  v_result := public.process_mobile_money_webhook(
    'p2-wave-late-event', 'wave', 'checkout.session.completed',
    '{"id":"p2-wave-late-event","type":"checkout.session.completed","data":{"id":"cs_p2_late","client_reference":"p2-wave-late","amount":"10000","currency":"XOF","status":"complete"}}'::jsonb
  );
  if v_result->>'result' <> 'activated' then
    raise exception 'TEST_FAILED: retry de référence tardive échoué : %', v_result;
  end if;

  -- Un événement d'échec ultérieur ne peut pas rétrograder un paiement réussi.
  v_result := public.process_mobile_money_webhook(
    'p2-wave-late-failed-event', 'wave', 'checkout.session.payment_failed',
    '{"id":"p2-wave-late-failed-event","type":"checkout.session.payment_failed","data":{"id":"cs_p2_late","client_reference":"p2-wave-late","status":"failed"}}'::jsonb
  );
  if (select status from public.payment_intents where reference = 'p2-wave-late') <> 'succeeded' then
    raise exception 'TEST_FAILED: paiement vérifié rétrogradé';
  end if;

  if has_function_privilege('authenticated', 'public.process_mobile_money_webhook(text,text,text,jsonb)', 'execute')
    or not has_function_privilege('service_role', 'public.process_mobile_money_webhook(text,text,text,jsonb)', 'execute') then
    raise exception 'TEST_FAILED: permissions de la RPC incorrectes';
  end if;
end;
$$;

rollback;
select 'P2 Mobile Money runtime tests passed' as result;
