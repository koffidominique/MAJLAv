-- Cash subscription requests must never be activated by a signed Wave/Mobile Money webhook.
-- This is a separate migration because 20261219184856 is already applied on erplavauto.

-- A browser owner may create and update its own pending intent, but must never
-- be able to forge the proof required by the non-cash activation guard. The
-- existing service_role bypasses RLS and remains the only verified-payment writer.
alter table public.payment_intents enable row level security;
drop policy if exists intents_insert_own_pending on public.payment_intents;
create policy intents_insert_own_pending on public.payment_intents
  for insert to authenticated with check (
    user_id = auth.uid() and status = 'pending' and verified_at is null
  );
drop policy if exists intents_update_own on public.payment_intents;
create policy intents_update_own on public.payment_intents
  for update to authenticated using (
    user_id = auth.uid() and status <> 'succeeded' and verified_at is null
  ) with check (
    user_id = auth.uid() and status <> 'succeeded' and verified_at is null
  );

create or replace function public.process_mobile_money_webhook(
  p_event_id text,
  p_provider text,
  p_event_type text,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp, extensions, pg_catalog
as $$
declare
  v_event_id text;
  v_event public.wave_webhook_events%rowtype;
  v_intent public.payment_intents%rowtype;
  v_request public.subscription_requests%rowtype;
  v_data jsonb;
  v_reference text;
  v_status text;
  v_outcome text;
  v_amount_text text;
  v_currency text;
  v_session_id text;
  v_transaction_id text;
  v_amount numeric;
  v_already_succeeded boolean := false;
  v_verification_failed boolean := false;
  v_cash_request boolean;
begin
  if p_event_id is null or length(trim(p_event_id)) = 0 or length(p_event_id) > 200 then
    raise exception 'Identifiant de événement invalide.';
  end if;
  if p_provider not in ('wave', 'orange_money', 'mtn_momo', 'moov_money') then
    raise exception 'Provider Mobile Money invalide.';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Payload webhook invalide.';
  end if;

  -- Wave conserve ses identifiants historiques ; les autres providers sont
  -- préfixés pour éviter les collisions entre event IDs.
  v_event_id := case when p_provider = 'wave' then p_event_id
                     else p_provider || ':' || p_event_id end;
  perform pg_advisory_xact_lock(hashtext(v_event_id));

  select * into v_event
  from public.wave_webhook_events
  where event_id = v_event_id
  for update;

  if found then
    if v_event.processing_status = 'processed' then
      return jsonb_build_object('received', true, 'duplicate', true);
    end if;
    -- Une ancienne claim peut rester processing après une interruption. Une
    -- claim récente est traitée comme un doublon ; une claim ancienne est retryable.
    if v_event.processing_status = 'processing'
      and v_event.created_at > now() - interval '5 minutes' then
      return jsonb_build_object('received', true, 'duplicate', true);
    end if;
    update public.wave_webhook_events
    set event_type = p_event_type, processing_status = 'processing',
        processed_at = null, provider = p_provider, payload = p_payload,
        created_at = now()
    where event_id = v_event_id;
  else
    insert into public.wave_webhook_events (
      event_id, event_type, processing_status, processed_at, provider, payload
    ) values (
      v_event_id, p_event_type, 'processing', null, p_provider, p_payload
    );
  end if;

  v_data := case when jsonb_typeof(p_payload->'data') = 'object'
                 then p_payload->'data' else p_payload end;
  v_reference := coalesce(
    nullif(v_data->>'client_reference', ''),
    nullif(v_data->>'reference', ''),
    nullif(v_data->>'payment_reference', ''),
    nullif(v_data->>'external_id', ''),
    nullif(p_payload->>'client_reference', ''),
    nullif(p_payload->>'reference', ''),
    ''
  );
  v_status := lower(coalesce(
    nullif(v_data->>'payment_status', ''),
    nullif(v_data->>'status', ''),
    p_event_type,
    ''
  ));

  if v_status ~ '(failed|failure|cancelled|canceled|expired)'
    or p_event_type ~ '(failed|failure|cancelled|canceled|expired)' then
    v_outcome := 'failed';
  elsif v_status in ('succeeded', 'complete', 'completed', 'paid', 'success')
    or p_event_type ~ '(completed|success|succeeded|paid)' then
    v_outcome := 'succeeded';
  else
    update public.wave_webhook_events
    set processing_status = 'processed', processed_at = now()
    where event_id = v_event_id;
    return jsonb_build_object('received', true, 'ignored', 'unsupported_event');
  end if;

  if v_reference = '' then
    update public.wave_webhook_events
    set processing_status = 'failed', processed_at = null
    where event_id = v_event_id;
    return jsonb_build_object('received', true, 'retry', true, 'reason', 'no_reference');
  end if;

  select * into v_intent
  from public.payment_intents
  where reference = v_reference
  for update;

  if not found then
    -- La référence peut devenir visible juste après le webhook. La claim est
    -- failed et la transaction est validée : le provider peut retry le même event.
    update public.wave_webhook_events
    set processing_status = 'failed', processed_at = null
    where event_id = v_event_id;
    return jsonb_build_object('received', true, 'retry', true, 'reason', 'unknown_reference');
  end if;

  if v_intent.provider <> p_provider then
    update public.wave_webhook_events
    set processing_status = 'processed', processed_at = now()
    where event_id = v_event_id;
    return jsonb_build_object('received', true, 'ignored', 'provider_mismatch');
  end if;

  -- Cash has no signed Mobile Money activation path. Check both the explicit
  -- request link and the legacy reference lookup before *any* payment or request
  -- write, including the failed-payment branch below.
  select exists (
    select 1 from public.subscription_requests sr
    where (
      lower(btrim(coalesce(sr.payment_method, ''))) = 'cash'
      or lower(btrim(coalesce(sr.provider, ''))) = 'cash'
    ) and (
      (v_intent.subscription_request_id is not null and sr.id = v_intent.subscription_request_id)
      or (sr.user_id = v_intent.user_id and sr.payment_reference = v_reference)
    )
  ) into v_cash_request;
  if v_cash_request then
    update public.wave_webhook_events
    set processing_status = 'processed', processed_at = now()
    where event_id = v_event_id;
    return jsonb_build_object('received', true, 'ignored', 'cash_subscription');
  end if;

  v_already_succeeded := v_intent.status = 'succeeded';

  if v_outcome = 'failed' then
    -- Un paiement déjà vérifié ne peut jamais être transformé en échec.
    if v_already_succeeded then
      update public.wave_webhook_events
      set processing_status = 'processed', processed_at = now()
      where event_id = v_event_id;
      return jsonb_build_object('received', true, 'duplicate', true);
    end if;

    v_transaction_id := coalesce(
      nullif(v_data->>'transaction_id', ''),
      nullif(v_data->>'transactionId', ''),
      nullif(v_data->>'id', '')
    );
    update public.payment_intents
    set status = 'failed', provider = p_provider, payment_method = p_provider,
        transaction_id = coalesce(transaction_id, v_transaction_id),
        webhook_payload = p_payload, updated_at = now()
    where id = v_intent.id;
    update public.subscription_requests
    set admin_note = 'Paiement Mobile Money échoué ; activation non effectuée.',
        provider = p_provider, updated_at = now()
    where user_id = v_intent.user_id and payment_reference = v_reference;

    update public.wave_webhook_events
    set processing_status = 'processed', processed_at = now()
    where event_id = v_event_id;
    return jsonb_build_object('received', true, 'result', 'failed');
  end if;

  -- Pour un succès, toutes les contrôles sont faites avant toute activation.
  v_amount_text := coalesce(
    nullif(v_data->>'amount', ''),
    nullif(v_data->>'amount_paid', ''),
    nullif(v_data->>'transaction_amount', ''),
    nullif(p_payload->>'amount', ''),
    ''
  );
  v_currency := upper(coalesce(
    nullif(v_data->>'currency', ''),
    nullif(p_payload->>'currency', ''),
    ''
  ));
  v_session_id := coalesce(
    nullif(v_data->>'checkout_session_id', ''),
    nullif(v_data->>'session_id', ''),
    nullif(v_data->>'id', ''),
    nullif(p_payload->>'checkout_session_id', '')
  );
  v_transaction_id := coalesce(
    nullif(v_data->>'transaction_id', ''),
    nullif(v_data->>'transactionId', ''),
    nullif(v_data->>'id', '')
  );

  if v_amount_text = '' or v_currency = ''
    or length(v_amount_text) > 40
    or v_amount_text !~ '^[0-9]+([.][0-9]+)?$' then
    v_verification_failed := true;
  else
    begin
      v_amount := v_amount_text::numeric;
    exception when others then
      v_verification_failed := true;
    end;
  end if;

  if v_verification_failed
    or v_amount <> v_intent.amount::numeric
    or v_currency <> upper(v_intent.currency)
    or (v_intent.checkout_session_id is not null
        and (v_session_id is null or v_intent.checkout_session_id <> v_session_id)) then
    -- Ne pas marquer le paiement failed : un événement mal formé ne doit pas
    -- détruire une intention ou un paiement valide.
    update public.wave_webhook_events
    set processing_status = 'processed', processed_at = now()
    where event_id = v_event_id;
    return jsonb_build_object('received', true, 'ignored', 'verification_failed');
  end if;

  if v_already_succeeded then
    update public.wave_webhook_events
    set processing_status = 'processed', processed_at = now()
    where event_id = v_event_id;
    return jsonb_build_object('received', true, 'duplicate', true);
  end if;

  if v_intent.subscription_request_id is not null then
    select * into v_request
    from public.subscription_requests
    where id = v_intent.subscription_request_id
    for update;
  else
    select * into v_request
    from public.subscription_requests
    where user_id = v_intent.user_id and payment_reference = v_reference
    order by created_at desc
    limit 1
    for update;
  end if;

  if not found
    or v_request.user_id <> v_intent.user_id
    or lower(btrim(coalesce(v_request.payment_method, ''))) = 'cash'
    or lower(btrim(coalesce(v_request.provider, ''))) = 'cash'
    or v_request.requested_plan <> v_intent.plan
    or v_request.amount <> v_intent.amount
    or v_request.status = 'rejected'
    or (v_request.checkout_session_id is not null
        and v_session_id is not null
        and v_request.checkout_session_id <> v_session_id) then
    update public.wave_webhook_events
    set processing_status = 'processed', processed_at = now()
    where event_id = v_event_id;
    return jsonb_build_object('received', true, 'ignored', 'subscription_mismatch');
  end if;

  -- Une demande déjà approuvée ne doit pas réactiver un plan après une
  -- rétrogradation. On termine seulement un paiement resté pending.
  if v_request.status = 'approved' then
    update public.wave_webhook_events
    set processing_status = 'processed', processed_at = now()
    where event_id = v_event_id;
    return jsonb_build_object('received', true, 'duplicate', true);
  end if;

  update public.payment_intents
  set status = 'succeeded', verified_at = coalesce(verified_at, now()),
      provider = p_provider, payment_method = p_provider,
      checkout_session_id = coalesce(checkout_session_id, v_session_id),
      transaction_id = coalesce(transaction_id, v_transaction_id),
      webhook_payload = p_payload,
      subscription_request_id = coalesce(subscription_request_id, v_request.id),
      updated_at = now()
  where id = v_intent.id;

  update public.profiles
  set plan = v_intent.plan, status = 'active'
  where id = v_intent.user_id;

  update public.subscription_requests
  set status = 'approved', reviewed_at = coalesce(reviewed_at, now()),
      checkout_session_id = coalesce(checkout_session_id, v_session_id),
      provider = p_provider, updated_at = now()
  where id = v_request.id;

  update public.wave_webhook_events
  set processing_status = 'processed', processed_at = now()
  where event_id = v_event_id;

  return jsonb_build_object('received', true, 'result', 'activated');
end;
$$;

revoke all on function public.process_mobile_money_webhook(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.process_mobile_money_webhook(text, text, text, jsonb) to service_role;
