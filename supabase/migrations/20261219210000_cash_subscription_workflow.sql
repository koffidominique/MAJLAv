-- LEGACY CONVERSION STEP — do not apply this file by itself.
-- It intentionally retains the plaintext schema only so the later
-- 20261219230000_cash_reference_security.sql migration can convert existing rows.
-- Always apply 20261219210100_cash_webhook_guard.sql and then the security
-- migration before using the cash workflow; the final migration removes the
-- clear-code RPCs, protected-table browser grants and legacy messages.
-- Cash-only subscription workflow: request -> durable admin message -> single-use reference -> owner redemption.
-- The activation reference is deliberately separate from subscription_requests.payment_reference.
-- All browser writes go through RLS or the security-definer RPCs below; no service_role key is used by the UI.

create extension if not exists "pgcrypto";

create table if not exists public.cash_subscription_references (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.subscription_requests(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  reference text not null check (reference ~ '^[0-9]{10}$'),
  requested_plan text not null check (requested_plan in ('starter', 'pro')),
  amount integer not null check (amount >= 0),
  issued_by uuid references public.profiles(id) on delete set null,
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_at > issued_at),
  check (used_at is null or revoked_at is null)
);

create table if not exists public.subscription_admin_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.subscription_requests(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- The global unique index also covers references which are expired, revoked or consumed.
create unique index if not exists idx_cash_subscription_references_reference
  on public.cash_subscription_references(reference);
create index if not exists idx_cash_subscription_references_request
  on public.cash_subscription_references(request_id, issued_at desc);
create index if not exists idx_cash_subscription_references_owner
  on public.cash_subscription_references(owner_id, issued_at desc);
create index if not exists idx_subscription_admin_messages_request
  on public.subscription_admin_messages(request_id, created_at desc);
create index if not exists idx_subscription_admin_messages_owner
  on public.subscription_admin_messages(owner_id, created_at desc);

alter table public.cash_subscription_references enable row level security;
alter table public.subscription_admin_messages enable row level security;

-- Owners receive the code through their durable message, not by reading the reference table.
drop policy if exists "cash_references_select_super_admin" on public.cash_subscription_references;
create policy "cash_references_select_super_admin"
  on public.cash_subscription_references for select to authenticated
  using (public.is_super_admin());
drop policy if exists "cash_references_service_role" on public.cash_subscription_references;
create policy "cash_references_service_role"
  on public.cash_subscription_references for all to service_role
  using (true) with check (true);

drop policy if exists "subscription_messages_select_recipient" on public.subscription_admin_messages;
create policy "subscription_messages_select_recipient"
  on public.subscription_admin_messages for select to authenticated
  using (public.is_super_admin() or owner_id = auth.uid());
drop policy if exists "subscription_messages_service_role" on public.subscription_admin_messages;
create policy "subscription_messages_service_role"
  on public.subscription_admin_messages for all to service_role
  using (true) with check (true);

revoke all on public.cash_subscription_references from public, anon, authenticated;
revoke all on public.subscription_admin_messages from public, anon, authenticated;
grant select on public.cash_subscription_references to authenticated;
grant select on public.subscription_admin_messages to authenticated;
grant all on public.cash_subscription_references to service_role;
grant all on public.subscription_admin_messages to service_role;

-- Private helpers. They are not executable by browser roles; the owning role can call them from triggers/RPCs.
create or replace function public.cash_subscription_message(
  p_request_id uuid,
  p_owner_id uuid,
  p_kind text,
  p_title text,
  p_body text,
  p_payload jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_id uuid;
begin
  insert into public.subscription_admin_messages (
    request_id, owner_id, kind, title, body, payload
  ) values (
    p_request_id, p_owner_id, p_kind, p_title, p_body, coalesce(p_payload, '{}'::jsonb)
  ) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.cash_subscription_notification(
  p_user_id uuid,
  p_title text,
  p_body text,
  p_kind text,
  p_data jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_id uuid;
begin
  insert into public.notifications (user_id, title, body, kind, data)
  values (p_user_id, p_title, p_body, p_kind, coalesce(p_data, '{}'::jsonb))
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.cash_subscription_message(uuid, uuid, text, text, text, jsonb)
  from public, anon, authenticated;
revoke all on function public.cash_subscription_notification(uuid, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.cash_subscription_message(uuid, uuid, text, text, text, jsonb)
  to service_role;
grant execute on function public.cash_subscription_notification(uuid, text, text, text, jsonb)
  to service_role;

-- The legacy profile trigger protects plan/status from browser writes. Cash
-- redemption runs as the owner, so give it a narrow, request-scoped exception.
-- The GUC is set only inside redeem_cash_subscription_reference below; the
-- trigger also requires the consumed reference and approved request to exist.
create or replace function public.protect_profile_security_fields()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
begin
  if auth.uid() is not null
    and current_setting('lavepro.accept_invite', true) is distinct from 'on'
    and not public.is_super_admin()
    and (new.role is distinct from old.role
      or new.owner_id is distinct from old.owner_id
      or new.permissions is distinct from old.permissions
      or new.plan is distinct from old.plan
      or new.status is distinct from old.status) then
    if tg_op = 'UPDATE'
      and new.id = auth.uid()
      and new.role is not distinct from old.role
      and new.owner_id is not distinct from old.owner_id
      and new.permissions is not distinct from old.permissions
      and new.plan in ('starter', 'pro')
      and new.status = 'active'
      and exists (
        select 1
        from public.cash_subscription_references r
        join public.subscription_requests sr on sr.id = r.request_id
        where r.owner_id = auth.uid()
          and r.request_id::text = current_setting('lavepro.cash_activation_request', true)
          and r.used_at is not null
          and r.revoked_at is null
          and r.requested_plan = new.plan
          and sr.user_id = auth.uid()
          and sr.status = 'approved'
          and sr.requested_plan = new.plan
      ) then
      return new;
    end if;
    raise exception 'Les rôles, plans et permissions sont gérés par une invitation valide.';
  end if;
  return new;
end;
$$;

-- Normalize cash requests and prevent direct approval without a consumed reference.
-- Cash requests cannot be converted to/from another payment method after creation.
create or replace function public.p_prepare_cash_subscription_request()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_profile public.profiles%rowtype;
  v_payment_method text;
  v_provider text;
  v_old_payment_method text;
  v_old_provider text;
begin
  if tg_op = 'UPDATE' then
    v_old_payment_method := lower(btrim(coalesce(old.payment_method, '')));
    v_old_provider := lower(btrim(coalesce(old.provider, '')));
  end if;

  -- Do not let case/whitespace variants or a conflicting provider bypass the
  -- cash-only trigger through the legacy non-cash review path.
  v_payment_method := lower(btrim(coalesce(new.payment_method, '')));
  v_provider := lower(btrim(coalesce(new.provider, '')));
  if v_payment_method = 'cash' or v_provider = 'cash' then
    if v_payment_method not in ('', 'cash') then
      raise exception 'La méthode et le fournisseur de paiement sont incompatibles.';
    end if;
    new.payment_method := 'cash';
    new.provider := 'cash';
  end if;
  if new.payment_method is null
    or new.payment_method not in ('cash', 'manual', 'wave', 'orange_money', 'mtn_momo', 'moov_money') then
    raise exception 'Méthode de paiement de souscription invalide.';
  end if;

  if tg_op = 'UPDATE' and (v_old_payment_method = 'cash' or v_old_provider = 'cash') then
    if new.payment_method is distinct from 'cash' then
      raise exception 'Une demande espèces ne peut pas changer de méthode de paiement.';
    end if;
    if new.id is distinct from old.id
      or new.user_id is distinct from old.user_id
      or new.requested_plan is distinct from old.requested_plan
      or new.current_plan is distinct from old.current_plan
      or new.payment_reference is distinct from old.payment_reference
      or new.local_id is distinct from old.local_id
      or new.created_at is distinct from old.created_at then
      raise exception 'Les identifiants, le plan et la référence d’une demande espèces sont immuables.';
    end if;
    if new.amount is distinct from old.amount then
      raise exception 'Le montant d’une demande espèces est immuable.';
    end if;
    if old.status in ('approved', 'rejected') and new.status is distinct from old.status then
      raise exception 'Une demande espèces déjà traitée ne peut pas changer de statut.';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.payment_method = 'cash'
    and v_old_payment_method <> 'cash' and v_old_provider <> 'cash' then
    raise exception 'Une demande non-espèces ne peut pas être convertie en demande espèces.';
  end if;

  if new.payment_method = 'cash' then
    if new.requested_plan not in ('starter', 'pro') then
      raise exception 'Une demande espèces doit concerner Starter ou Professionnel.';
    end if;

    select * into v_profile from public.profiles p where p.id = new.user_id;
    if not found or v_profile.role <> 'owner' then
      raise exception 'Seul un compte owner peut demander un abonnement espèces.';
    end if;

    new.provider := 'cash';

    if tg_op = 'INSERT' then
      -- Price and current plan always come from the server-side profile/catalogue.
      new.amount := case new.requested_plan when 'starter' then 10000 when 'pro' then 25000 end;
      new.current_plan := v_profile.plan;
      new.status := 'pending';
      new.reviewed_at := null;
      new.admin_note := null;
      if new.payment_reference is null or btrim(new.payment_reference) = '' then
        new.payment_reference := 'CSH-' || upper(replace(gen_random_uuid()::text, '-', ''));
      end if;
    elsif new.status = 'approved' and old.status = 'pending' then
      -- Redemption marks the reference used before changing the request status.
      -- Recheck the profile here so a demoted/suspended owner cannot be approved directly.
      select * into v_profile from public.profiles p where p.id = old.user_id for update;
      if not found or v_profile.role <> 'owner' or v_profile.status <> 'active' then
        raise exception 'Le compte owner doit être actif pour activer cette souscription.';
      end if;
      if not exists (
        select 1 from public.cash_subscription_references r
        where r.request_id = old.id
          and r.owner_id = old.user_id
          and r.requested_plan = old.requested_plan
          and r.amount = old.amount
          and r.used_at is not null
          and r.revoked_at is null
          and r.expires_at > now()
      ) then
        raise exception 'Une demande espèces ne peut être activée qu’avec une référence consommée valide.';
      end if;
    elsif new.status = 'rejected' and old.status = 'pending' then
      -- The rejection RPC revokes every outstanding reference first. Do not let
      -- a direct table update leave a valid code alive after rejection.
      if exists (
        select 1 from public.cash_subscription_references r
        where r.request_id = old.id and r.used_at is null and r.revoked_at is null
      ) then
        raise exception 'Utilisez le refus Webmaster pour révoquer les références avant de refuser.';
      end if;
      if exists (
        select 1 from public.cash_subscription_references r
        where r.request_id = old.id and r.used_at is not null
      ) then
        raise exception 'Une référence déjà consommée ne peut pas être annulée par un refus.';
      end if;
    end if;
  end if;
  -- Non-cash requests deliberately retain the legacy review/webhook behavior.
  -- Cash activation is gated above by consumed references and the RPC workflow.
  return new;
end;
$$;

drop trigger if exists trg_00_cash_request_guard on public.subscription_requests;
create trigger trg_00_cash_request_guard
  before insert or update on public.subscription_requests
  for each row execute function public.p_prepare_cash_subscription_request();

-- AFTER INSERT makes the request and its durable admin message one transaction.
create or replace function public.p_cash_subscription_request_message()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_profile public.profiles%rowtype;
  v_owner jsonb;
  v_stations jsonb;
  v_station_ids text;
  v_payload jsonb;
  v_title text;
  v_body text;
  v_message_id uuid;
  v_admin_id uuid;
begin
  if new.payment_method <> 'cash' then
    return new;
  end if;

  select * into v_profile from public.profiles p where p.id = new.user_id;
  if not found then
    raise exception 'Profil owner introuvable pour la demande.';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'station_id', s.id, 'name', s.name, 'commune', s.commune,
        'city', s.city, 'phone', s.phone
      ) order by s.created_at, s.id
    ),
    '[]'::jsonb
  ) into v_stations
  from public.stations s where s.owner_id = new.user_id;

  select coalesce(
    string_agg(s.id::text, ', ' order by s.created_at, s.id),
    'aucune'
  ) into v_station_ids
  from public.stations s where s.owner_id = new.user_id;

  v_owner := jsonb_build_object(
    'auth_user_id', v_profile.id,
    'profile_id', v_profile.id,
    'user_id', v_profile.id,
    'full_name', v_profile.full_name,
    'email', v_profile.email,
    'phone', v_profile.phone,
    'city', v_profile.city,
    'role', v_profile.role,
    'plan', v_profile.plan,
    'status', v_profile.status,
    'owner_id', v_profile.owner_id,
    'onboarding_completed', v_profile.onboarding_completed,
    'created_at', v_profile.created_at
  );
  v_payload := jsonb_build_object(
    'request_id', new.id,
    'request_reference', new.payment_reference,
    'local_id', new.local_id,
    'owner', v_owner,
    'stations', v_stations,
    'current_plan', new.current_plan,
    'requested_plan', new.requested_plan,
    'amount', new.amount,
    'payment_method', new.payment_method
  );
  v_title := 'Nouvelle demande d’abonnement en espèces';
  v_body := 'Nouvelle demande espèces. '
    || 'Owner ID: ' || new.user_id::text
    || ' | Demande ID: ' || new.id::text
    || ' | Référence demande: ' || new.payment_reference
    || ' | ID local: ' || coalesce(new.local_id, 'non fourni')
    || ' | Nom: ' || v_profile.full_name
    || ' | Email: ' || v_profile.email
    || ' | Téléphone: ' || coalesce(nullif(v_profile.phone, ''), 'non fourni')
    || ' | Ville: ' || v_profile.city
    || ' | Rôle: ' || v_profile.role
    || ' | Stations ID: ' || v_station_ids
    || ' | Plan: ' || new.current_plan || ' -> ' || new.requested_plan
    || ' | Montant: ' || new.amount::text || ' FCFA';

  v_message_id := public.cash_subscription_message(
    new.id, new.user_id, 'cash_subscription_request', v_title, v_body, v_payload
  );

  -- The durable message works even before an admin profile exists. Once admins are configured,
  -- also create conventional notification rows for Push/SMS/WhatsApp integrations.
  for v_admin_id in select p.id from public.profiles p where p.role = 'super_admin' loop
    perform public.cash_subscription_notification(
      v_admin_id,
      v_title,
      v_body,
      'subscription_request',
      jsonb_build_object(
        'message_id', v_message_id, 'request_id', new.id, 'owner_id', new.user_id
      )
    );
  end loop;
  return new;
end;
$$;

drop trigger if exists trg_10_cash_request_message on public.subscription_requests;
create trigger trg_10_cash_request_message
  after insert on public.subscription_requests
  for each row execute function public.p_cash_subscription_request_message();

-- Owner creates a pending request and its durable admin message. local_id makes retries idempotent.
create or replace function public.request_cash_subscription(
  p_requested_plan text,
  p_local_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_profile public.profiles%rowtype;
  v_request public.subscription_requests%rowtype;
  v_local_id text;
  v_reference text;
begin
  if auth.uid() is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;
  select * into v_profile from public.profiles p where p.id = auth.uid() for update;
  if not found or v_profile.role <> 'owner' then
    raise exception 'Seul un compte owner peut créer cette demande.' using errcode = '42501';
  end if;
  if p_requested_plan not in ('starter', 'pro') then
    raise exception 'Plan payant invalide.';
  end if;

  v_local_id := coalesce(nullif(btrim(coalesce(p_local_id, '')), ''), 'cash-' || gen_random_uuid()::text);
  if length(v_local_id) > 120 then
    raise exception 'Identifiant local trop long.';
  end if;
  perform pg_advisory_xact_lock(hashtext(v_local_id));

  -- local_id is globally unique in the existing schema. Never return another user's request.
  select * into v_request
  from public.subscription_requests sr
  where sr.local_id = v_local_id;
  if found then
    if v_request.user_id = auth.uid()
      and (
        lower(btrim(coalesce(v_request.payment_method, ''))) = 'cash'
        or lower(btrim(coalesce(v_request.provider, ''))) = 'cash'
      )
      and v_request.requested_plan = p_requested_plan then
      return jsonb_build_object('request', to_jsonb(v_request), 'duplicate', true);
    end if;
    raise exception 'Cet identifiant local est déjà utilisé pour une autre demande.';
  end if;

  v_reference := 'CSH-' || upper(replace(gen_random_uuid()::text, '-', ''));
  insert into public.subscription_requests (
    user_id, current_plan, requested_plan, amount, payment_method,
    payment_reference, status, local_id, provider
  ) values (
    auth.uid(), v_profile.plan, p_requested_plan,
    case p_requested_plan when 'starter' then 10000 when 'pro' then 25000 end,
    'cash', v_reference, 'pending', v_local_id, 'cash'
  ) returning * into v_request;

  return jsonb_build_object('request', to_jsonb(v_request), 'duplicate', false);
end;
$$;

-- Superadmin issues a single-use reference. It never activates the profile by itself.
create or replace function public.issue_cash_subscription_reference(
  p_request_id uuid,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_request public.subscription_requests%rowtype;
  v_existing public.cash_subscription_references%rowtype;
  v_reference text;
  v_reference_id uuid;
  v_expires_at timestamptz;
  v_message_id uuid;
  v_payload jsonb;
  v_body text;
  v_attempt integer;
  v_digit integer;
begin
  if auth.uid() is null or not public.is_super_admin() then
    raise exception 'Réservé au webmaster.' using errcode = '42501';
  end if;

  -- Request -> reference lock order is shared with redemption/rejection/revocation.
  select * into v_request from public.subscription_requests sr where sr.id = p_request_id for update;
  if not found then
    raise exception 'Demande d’abonnement introuvable.';
  end if;
  if (
    lower(btrim(coalesce(v_request.payment_method, ''))) <> 'cash'
    and lower(btrim(coalesce(v_request.provider, ''))) <> 'cash'
  ) or v_request.requested_plan not in ('starter', 'pro') then
    raise exception 'Cette demande n’est pas une demande espèces valide.';
  end if;
  if v_request.user_id = auth.uid() then
    raise exception 'Un compte ne peut pas émettre sa propre référence.' using errcode = '42501';
  end if;
  if v_request.status = 'approved' or v_request.status = 'rejected' then
    raise exception 'Cette demande a déjà été traitée.';
  end if;
  if v_request.amount <> (case v_request.requested_plan when 'starter' then 10000 when 'pro' then 25000 end) then
    raise exception 'Le montant de la demande ne correspond pas au catalogue.';
  end if;

  perform pg_advisory_xact_lock(hashtext('cash-reference-issue:' || p_request_id::text));
  select * into v_existing
  from public.cash_subscription_references r
  where r.request_id = p_request_id
    and r.used_at is null and r.revoked_at is null and r.expires_at > now()
  order by r.issued_at desc, r.id desc
  limit 1
  for update;
  if found then
    return jsonb_build_object(
      'reference', v_existing.reference,
      'expires_at', v_existing.expires_at,
      'request', to_jsonb(v_request),
      'duplicate', true
    );
  end if;
  if exists (select 1 from public.cash_subscription_references r where r.request_id = p_request_id and r.used_at is not null) then
    raise exception 'Une référence déjà consommée ne peut pas être réémise pour cette demande.';
  end if;

  v_expires_at := now() + interval '24 hours';
  v_reference_id := null;
  -- ON CONFLICT handles a rare random collision, including a concurrent issuer.
  for v_attempt in 1..100 loop
    v_reference := '';
    for v_digit in 1..10 loop
      v_reference := v_reference || (get_byte(gen_random_bytes(1), 0) % 10)::text;
    end loop;
    insert into public.cash_subscription_references (
      request_id, owner_id, reference, requested_plan, amount, issued_by, expires_at
    ) values (
      v_request.id, v_request.user_id, v_reference, v_request.requested_plan,
      v_request.amount, auth.uid(), v_expires_at
    ) on conflict (reference) do nothing
    returning id into v_reference_id;
    exit when v_reference_id is not null;
  end loop;
  if v_reference_id is null then
    raise exception 'Impossible de générer une référence unique ; réessayez.';
  end if;

  update public.subscription_requests
  set reviewed_at = now(),
      admin_note = coalesce(nullif(btrim(coalesce(p_note, '')), ''), admin_note),
      updated_at = now()
  where id = p_request_id
  returning * into v_request;

  v_payload := jsonb_build_object(
    'request_id', v_request.id,
    'owner_id', v_request.user_id,
    'reference', v_reference,
    'expires_at', v_expires_at,
    'requested_plan', v_request.requested_plan,
    'amount', v_request.amount
  );
  v_body := 'Référence de validation : ' || v_reference
    || '. Elle est valable 24 heures et à usage unique. '
    || 'Demande ID: ' || v_request.id::text
    || ' | Owner ID: ' || v_request.user_id::text
    || ' | Plan: ' || v_request.requested_plan;
  v_message_id := public.cash_subscription_message(
    v_request.id, v_request.user_id, 'cash_reference_issued',
    'Votre référence de validation est disponible', v_body, v_payload
  );
  perform public.cash_subscription_notification(
    v_request.user_id,
    'Référence de validation reçue',
    v_body,
    'subscription_reference',
    jsonb_build_object('message_id', v_message_id, 'request_id', v_request.id)
  );

  return jsonb_build_object(
    'reference', v_reference,
    'expires_at', v_expires_at,
    'request', to_jsonb(v_request),
    'duplicate', false
  );
end;
$$;

-- Rejecting a cash request revokes outstanding references and informs the owner.
create or replace function public.reject_cash_subscription_request(
  p_request_id uuid,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_request public.subscription_requests%rowtype;
  v_message_id uuid;
  v_body text;
begin
  if auth.uid() is null or not public.is_super_admin() then
    raise exception 'Réservé au webmaster.' using errcode = '42501';
  end if;
  select * into v_request from public.subscription_requests sr where sr.id = p_request_id for update;
  if not found then
    raise exception 'Demande d’abonnement introuvable.';
  end if;
  if lower(btrim(coalesce(v_request.payment_method, ''))) <> 'cash'
    and lower(btrim(coalesce(v_request.provider, ''))) <> 'cash' then
    raise exception 'Utilisez la RPC de revue pour cette demande.';
  end if;
  if v_request.status = 'rejected' then
    -- A lost response must not make a retry look like a new rejection.
    return jsonb_build_object('request', to_jsonb(v_request), 'rejected', true, 'duplicate', true);
  end if;
  if v_request.status <> 'pending' then
    raise exception 'Cette demande a déjà été traitée.';
  end if;

  update public.cash_subscription_references
  set revoked_at = coalesce(revoked_at, now())
  where request_id = p_request_id and used_at is null and revoked_at is null;

  update public.subscription_requests
  set status = 'rejected',
      reviewed_at = now(),
      admin_note = nullif(btrim(coalesce(p_note, '')), ''),
      updated_at = now()
  where id = p_request_id
  returning * into v_request;

  v_body := 'Votre demande d’abonnement en espèces a été refusée.'
    || coalesce(' Note du webmaster : ' || nullif(btrim(coalesce(p_note, '')), ''), '')
    || ' Demande ID: ' || v_request.id::text;
  v_message_id := public.cash_subscription_message(
    v_request.id, v_request.user_id, 'cash_rejected',
    'Demande d’abonnement refusée', v_body,
    jsonb_build_object('request_id', v_request.id, 'owner_id', v_request.user_id, 'note', p_note)
  );
  perform public.cash_subscription_notification(
    v_request.user_id, 'Demande d’abonnement refusée', v_body, 'subscription_rejected',
    jsonb_build_object('message_id', v_message_id, 'request_id', v_request.id)
  );
  return jsonb_build_object('request', to_jsonb(v_request), 'rejected', true);
end;
$$;

-- Explicit revocation for an expired/stale reference which has not been consumed.
create or replace function public.revoke_cash_subscription_reference(p_reference_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_reference public.cash_subscription_references%rowtype;
  v_request public.subscription_requests%rowtype;
  v_message_id uuid;
  v_body text;
begin
  if auth.uid() is null or not public.is_super_admin() then
    raise exception 'Réservé au webmaster.' using errcode = '42501';
  end if;
  select * into v_reference from public.cash_subscription_references r where r.id = p_reference_id;
  if not found then
    raise exception 'Référence introuvable.';
  end if;
  if v_reference.owner_id = auth.uid() then
    raise exception 'Un compte ne peut pas révoquer sa propre référence.' using errcode = '42501';
  end if;

  select * into v_request from public.subscription_requests sr where sr.id = v_reference.request_id for update;
  if not found or (
    lower(btrim(coalesce(v_request.payment_method, ''))) <> 'cash'
    and lower(btrim(coalesce(v_request.provider, ''))) <> 'cash'
  ) then
    raise exception 'Cette demande n’est plus une demande espèces valide.';
  end if;
  select * into v_reference
  from public.cash_subscription_references r where r.id = p_reference_id for update;
  if v_reference.used_at is not null then
    raise exception 'Une référence consommée ne peut pas être révoquée.';
  end if;
  if v_reference.revoked_at is not null then
    return jsonb_build_object('reference', to_jsonb(v_reference), 'duplicate', true);
  end if;
  if v_request.status <> 'pending' then
    raise exception 'Cette demande n’est plus en attente.';
  end if;

  update public.cash_subscription_references
  set revoked_at = now()
  where id = p_reference_id
  returning * into v_reference;
  update public.subscription_requests
  set reviewed_at = now(), updated_at = now()
  where id = v_request.id
  returning * into v_request;

  v_body := 'La référence de validation ' || v_reference.reference
    || ' a été révoquée par le webmaster. Demandez-en une nouvelle. Demande ID: ' || v_request.id::text;
  v_message_id := public.cash_subscription_message(
    v_request.id, v_request.user_id, 'cash_reference_revoked',
    'Référence de validation révoquée', v_body,
    jsonb_build_object('request_id', v_request.id, 'owner_id', v_request.user_id, 'reference_id', v_reference.id)
  );
  perform public.cash_subscription_notification(
    v_request.user_id, 'Référence de validation révoquée', v_body, 'subscription_reference_revoked',
    jsonb_build_object('message_id', v_message_id, 'request_id', v_request.id)
  );
  return jsonb_build_object('reference', to_jsonb(v_reference), 'duplicate', false);
end;
$$;

-- Owner redeems a reference. All checks and all writes are in one transaction.
create or replace function public.redeem_cash_subscription_reference(p_reference text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_reference_text text;
  v_reference_id uuid;
  v_request_id uuid;
  v_reference public.cash_subscription_references%rowtype;
  v_request public.subscription_requests%rowtype;
  v_profile public.profiles%rowtype;
  v_message_id uuid;
  v_body text;
begin
  if auth.uid() is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;
  v_reference_text := regexp_replace(coalesce(p_reference, ''), '[[:space:]]+', '', 'g');
  if v_reference_text !~ '^[0-9]{10}$' then
    raise exception 'La référence doit contenir exactement 10 chiffres.';
  end if;

  -- Read the request id without locking, then use request -> reference -> profile lock order.
  select r.id, r.request_id into v_reference_id, v_request_id
  from public.cash_subscription_references r
  where r.reference = v_reference_text and r.owner_id = auth.uid();
  if not found then
    raise exception 'Référence invalide pour votre compte.';
  end if;

  select * into v_request
  from public.subscription_requests sr where sr.id = v_request_id for update;
  if not found or v_request.user_id <> auth.uid() or (
    lower(btrim(coalesce(v_request.payment_method, ''))) <> 'cash'
    and lower(btrim(coalesce(v_request.provider, ''))) <> 'cash'
  ) then
    raise exception 'La demande associée à cette référence est introuvable.';
  end if;

  select * into v_reference
  from public.cash_subscription_references r where r.id = v_reference_id for update;
  if not found or v_reference.reference <> v_reference_text or v_reference.owner_id <> auth.uid()
    or v_reference.request_id <> v_request.id then
    raise exception 'Référence invalide pour votre compte.';
  end if;

  select * into v_profile from public.profiles p where p.id = auth.uid() for update;
  if not found or v_profile.role <> 'owner' then
    raise exception 'Seul un compte owner peut activer cette souscription.' using errcode = '42501';
  end if;
  if v_profile.status <> 'active' then
    raise exception 'Le compte doit être actif pour utiliser cette référence.' using errcode = '42501';
  end if;

  -- A consumed code is never a reusable credential. An identical retry is
  -- idempotent only while the original activation is still in force; a later
  -- downgrade/suspension must never be undone by replaying the old code.
  if v_reference.used_at is not null then
    if v_request.status = 'approved'
      and v_request.requested_plan = v_reference.requested_plan
      and v_request.amount = v_reference.amount
      and v_profile.plan = v_request.requested_plan
      and v_profile.status = 'active' then
      return jsonb_build_object(
        'request_id', v_request.id,
        'plan', v_request.requested_plan,
        'activated_at', v_reference.used_at,
        'request', to_jsonb(v_request),
        'profile', to_jsonb(v_profile),
        'duplicate', true
      );
    end if;
    raise exception 'Cette référence a déjà été utilisée.';
  end if;
  if v_reference.revoked_at is not null then
    raise exception 'Cette référence a été révoquée.';
  end if;
  if v_reference.expires_at <= now() then
    raise exception 'Cette référence a expiré. Demandez-en une nouvelle au webmaster.';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'Cette demande n’est plus en attente.';
  end if;
  if v_request.requested_plan <> v_reference.requested_plan
    or v_request.amount <> v_reference.amount then
    raise exception 'La demande a changé depuis l’émission de la référence.';
  end if;

  update public.cash_subscription_references
  set used_at = now() where id = v_reference.id;
  update public.subscription_requests
  set status = 'approved',
      reviewed_at = coalesce(reviewed_at, now()),
      updated_at = now()
  where id = v_request.id
  returning * into v_request;
  perform set_config('lavepro.cash_activation_request', v_request.id::text, true);
  update public.profiles
  set plan = v_request.requested_plan, status = 'active'
  where id = auth.uid()
  returning * into v_profile;
  perform set_config('lavepro.cash_activation_request', '', true);

  v_body := 'Votre souscription ' || v_request.requested_plan || ' est maintenant active.'
    || ' Demande ID: ' || v_request.id::text
    || ' | Owner ID: ' || auth.uid()::text;
  v_message_id := public.cash_subscription_message(
    v_request.id, v_request.user_id, 'cash_activated',
    'Souscription activée', v_body,
    jsonb_build_object(
      'request_id', v_request.id, 'owner_id', v_request.user_id,
      'plan', v_request.requested_plan, 'activated_at', now()
    )
  );
  perform public.cash_subscription_notification(
    v_request.user_id, 'Souscription activée', v_body, 'subscription_activated',
    jsonb_build_object('message_id', v_message_id, 'request_id', v_request.id)
  );

  return jsonb_build_object(
    'request_id', v_request.id,
    'plan', v_request.requested_plan,
    'activated_at', now(),
    'request', to_jsonb(v_request),
    'profile', to_jsonb(v_profile),
    'duplicate', false
  );
end;
$$;

-- Preserve the existing Wave/manual review API, but route cash decisions through the two-step workflow.
create or replace function public.review_subscription_request(
  request_id uuid,
  decision text,
  note text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_request public.subscription_requests%rowtype;
  v_profile public.profiles%rowtype;
  v_decision text;
begin
  if auth.uid() is null or not public.is_super_admin() then
    raise exception 'Réservé au webmaster.' using errcode = '42501';
  end if;

  v_decision := lower(trim(coalesce(decision, '')));
  v_decision := case v_decision
    when 'approve' then 'approved'
    when 'reject' then 'rejected'
    else v_decision
  end;
  if v_decision not in ('approved', 'rejected') then
    raise exception 'Décision invalide : approved ou rejected.';
  end if;

  select * into v_request
  from public.subscription_requests sr
  where sr.id = request_id
  for update;
  if not found then
    raise exception 'Demande d’abonnement introuvable.';
  end if;
  if v_request.status <> 'pending' then
    if v_request.status = v_decision then
      return jsonb_build_object('request', to_jsonb(v_request), 'profile', null, 'duplicate', true);
    end if;
    raise exception 'Cette demande a déjà été traitée.';
  end if;

  if lower(btrim(coalesce(v_request.payment_method, ''))) = 'cash'
    or lower(btrim(coalesce(v_request.provider, ''))) = 'cash' then
    if v_decision = 'approved' then
      return public.issue_cash_subscription_reference(request_id, note);
    end if;
    return public.reject_cash_subscription_request(request_id, note);
  end if;

  select * into v_profile
  from public.profiles p
  where p.id = v_request.user_id
  for update;
  if not found then
    raise exception 'Profil introuvable.';
  end if;

  -- Non-cash approval intentionally keeps the legacy admin review contract.
  -- Signed Wave/Mobile Money webhooks still use their own verification path.
  update public.subscription_requests
  set status = v_decision,
      admin_note = note,
      reviewed_at = now(),
      updated_at = now()
  where id = request_id
  returning * into v_request;

  if v_decision = 'approved' then
    -- Preserve the historical non-cash admin activation behavior.
    update public.profiles
    set plan = v_request.requested_plan,
        status = 'active'
    where id = v_request.user_id
    returning * into v_profile;
  end if;

  return jsonb_build_object('request', to_jsonb(v_request), 'profile', to_jsonb(v_profile));
end;
$$;

-- RPC privileges: authenticated callers still pass the SQL role checks inside each function.
revoke all on function public.request_cash_subscription(text, text) from public, anon, authenticated;
revoke all on function public.issue_cash_subscription_reference(uuid, text) from public, anon, authenticated;
revoke all on function public.reject_cash_subscription_request(uuid, text) from public, anon, authenticated;
revoke all on function public.revoke_cash_subscription_reference(uuid) from public, anon, authenticated;
revoke all on function public.redeem_cash_subscription_reference(text) from public, anon, authenticated;
revoke all on function public.review_subscription_request(uuid, text, text) from public, anon, authenticated;

grant execute on function public.request_cash_subscription(text, text) to authenticated, service_role;
grant execute on function public.issue_cash_subscription_reference(uuid, text) to authenticated, service_role;
grant execute on function public.reject_cash_subscription_request(uuid, text) to authenticated, service_role;
grant execute on function public.revoke_cash_subscription_reference(uuid) to authenticated, service_role;
grant execute on function public.redeem_cash_subscription_reference(text) to authenticated, service_role;
grant execute on function public.review_subscription_request(uuid, text, text) to authenticated, service_role;

-- Cash decisions must go through the transactional RPCs so their durable
-- messages and reference transitions cannot be skipped by a direct admin UPDATE.
-- Non-cash admin reviews keep the legacy RLS path.
drop policy if exists "sub_requests_update_admin" on public.subscription_requests;
create policy "sub_requests_update_admin"
  on public.subscription_requests for update to authenticated using (
    public.is_super_admin()
    and lower(btrim(coalesce(payment_method, ''))) <> 'cash'
    and lower(btrim(coalesce(provider, ''))) <> 'cash'
  ) with check (
    public.is_super_admin()
    and lower(btrim(coalesce(payment_method, ''))) <> 'cash'
    and lower(btrim(coalesce(provider, ''))) <> 'cash'
  );

-- Owners cannot erase the durable cash request/message trail. Non-cash behavior is unchanged.
drop policy if exists "sub_requests_delete_owner_or_admin" on public.subscription_requests;
create policy "sub_requests_delete_owner_or_admin"
  on public.subscription_requests for delete
  using (
    lower(btrim(coalesce(payment_method, ''))) <> 'cash'
    and lower(btrim(coalesce(provider, ''))) <> 'cash'
    and (user_id = auth.uid() or public.is_super_admin())
  );

-- Harden the legacy insert policy for cash without changing non-cash onboarding/Wave writes.
drop policy if exists "sub_requests_insert_owner" on public.subscription_requests;
create policy "sub_requests_insert_owner"
  on public.subscription_requests for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'pending'
    and (
      (
        lower(btrim(coalesce(payment_method, ''))) <> 'cash'
        and lower(btrim(coalesce(provider, ''))) <> 'cash'
      )
      or exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.role = 'owner'
      )
    )
  );
