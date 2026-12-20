-- Secure cash subscription workflow — local incremental migration.
-- Run after 20261219210000_cash_subscription_workflow.sql, 20261219210100 and
-- the P1/P2 schema migrations. No remote operation is performed by this file.

begin;

create extension if not exists "pgcrypto";

do $$
begin
  if to_regclass('public.cash_subscription_references') is null
    or to_regclass('public.subscription_admin_messages') is null
    or to_regclass('public.audit_entries') is null
    or to_regclass('public.notifications') is null then
    raise exception 'Appliquez d’abord le workflow cash et les migrations P1/P2.';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_10_cash_request_message'
      and tgrelid = 'public.subscription_requests'::regclass and not tgisinternal
  ) then
    raise exception 'Le trigger de notification cash historique est absent ; appliquez la migration cash initiale.';
  end if;
end;
$$;

-- Existing rows are migrated in place. The legacy plaintext column is removed
-- only after protected values and durable messages have been handled.
create table if not exists public.cash_subscription_attempts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  request_id uuid references public.subscription_requests(id) on delete set null,
  code_digest text not null check (code_digest ~ '^[0-9a-f]{64}$'),
  succeeded boolean not null default false,
  error_code text,
  ip_digest text,
  created_at timestamptz not null default now()
);
create index if not exists idx_cash_subscription_attempts_owner_date
  on public.cash_subscription_attempts(owner_id, created_at desc);
create index if not exists idx_cash_subscription_attempts_digest_date
  on public.cash_subscription_attempts(code_digest, created_at desc);

alter table public.cash_subscription_references add column if not exists code_digest text;
alter table public.cash_subscription_references add column if not exists request_digest text;
alter table public.cash_subscription_references add column if not exists code_ciphertext text;
alter table public.cash_subscription_references add column if not exists delivery_status text not null default 'pending';
alter table public.cash_subscription_references add column if not exists transmitted_at timestamptz;
alter table public.cash_subscription_references add column if not exists transmission_channel text;
alter table public.cash_subscription_references add column if not exists transmitted_by uuid references public.profiles(id) on delete set null;
alter table public.cash_subscription_references add column if not exists expired_at timestamptz;
-- Reveal metadata is not part of the provider-only workflow.
alter table public.cash_subscription_references drop column if exists owner_revealed_at;
alter table public.audit_entries add column if not exists entity_type text;
alter table public.audit_entries add column if not exists entity_id text;
alter table public.audit_entries add column if not exists metadata jsonb not null default '{}'::jsonb;

-- The only authoritative paid-plan price source used by cash RPCs and triggers.
-- Browser roles have no write access; prices are never request parameters.
create table if not exists public.cash_plan_catalog (
  plan text primary key check (plan in ('starter', 'pro')),
  amount integer not null check (amount > 0),
  trial_days integer not null default 5 check (trial_days = 5),
  active boolean not null default true
);
insert into public.cash_plan_catalog (plan, amount, trial_days, active) values
  ('starter', 10000, 5, true),
  ('pro', 25000, 5, true)
on conflict (plan) do nothing;
alter table public.cash_plan_catalog enable row level security;
revoke all on public.cash_plan_catalog from public, anon, authenticated;
grant all on public.cash_plan_catalog to service_role;

create or replace function public.cash_plan_amount(p_plan text)
returns integer language plpgsql stable security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
declare v_amount integer;
begin
  select amount into v_amount from public.cash_plan_catalog
  where plan = p_plan and active is true;
  if not found then
    raise exception 'Catalogue des plans payants absent ou inactif.' using errcode = '55000';
  end if;
  return v_amount;
end;
$func$;
revoke all on function public.cash_plan_amount(text) from public, anon, authenticated, service_role;

-- Provider delivery records only. They never contain the code and never
-- represent a browser-confirmed or counter handoff.
create table if not exists public.cash_subscription_transmissions (
  id uuid primary key default gen_random_uuid(),
  reference_id uuid not null references public.cash_subscription_references(id) on delete cascade,
  request_id uuid not null references public.subscription_requests(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  channel text not null check (channel in ('sms', 'whatsapp', 'email')),
  mode text not null default 'provider' check (mode = 'provider'),
  actor_id uuid references public.profiles(id) on delete set null,
  provider_receipt text,
  created_at timestamptz not null default now()
);
alter table public.cash_subscription_transmissions add column if not exists provider_receipt text;
-- Remove legacy non-provider metadata before tightening the constraints. The
-- corresponding reference is made pending again so it can be sent by a provider.
alter table public.cash_subscription_transmissions drop constraint if exists cash_subscription_transmissions_channel_check;
alter table public.cash_subscription_transmissions drop constraint if exists cash_subscription_transmissions_mode_check;
update public.cash_subscription_references r
set delivery_status = 'pending', transmitted_at = null, transmission_channel = null, transmitted_by = null
where (r.transmission_channel is not null and r.transmission_channel not in ('sms', 'whatsapp', 'email'))
   or exists (
     select 1 from public.cash_subscription_transmissions t
     where t.request_id = r.request_id
       and (t.channel is null or t.mode is null
         or t.channel not in ('sms', 'whatsapp', 'email') or t.mode <> 'provider')
   );
delete from public.cash_subscription_transmissions
where channel is null or mode is null
   or channel not in ('sms', 'whatsapp', 'email') or mode <> 'provider';
alter table public.cash_subscription_transmissions alter column channel set not null;
alter table public.cash_subscription_transmissions alter column mode set not null;
alter table public.cash_subscription_transmissions alter column mode set default 'provider';
alter table public.cash_subscription_transmissions add constraint cash_subscription_transmissions_channel_check
  check (channel in ('sms', 'whatsapp', 'email'));
alter table public.cash_subscription_transmissions add constraint cash_subscription_transmissions_mode_check
  check (mode = 'provider');
create index if not exists idx_cash_subscription_transmissions_request
  on public.cash_subscription_transmissions(request_id, created_at desc);

-- Server-only key and TTL configuration. Production stores the master key in
-- Supabase Vault. The private GUC is only for a DB administrator or isolated
-- tests; it is never a frontend variable. Missing/weak keys fail closed.
create or replace function public.cash_reference_secret_or_null()
returns text language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
declare
  v_secret text;
  v_name text;
begin
  v_secret := nullif(btrim(current_setting('app.cash_reference_secret', true)), '');
  if v_secret is null then
    v_name := coalesce(
      nullif(btrim(current_setting('app.cash_reference_vault_secret_name', true)), ''),
      'cash_subscription_reference_server'
    );
    begin
      -- Supabase Vault exposes decrypted_secrets as a view, not a SQL function.
      -- The value is read into a local variable and is never returned or logged.
      execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v_secret using v_name;
    exception when others then
      v_secret := null;
    end;
  end if;
  if v_secret is null or length(convert_to(v_secret, 'UTF8')) < 32 then
    return null;
  end if;
  return v_secret;
end;
$func$;

create or replace function public.cash_reference_server_secret()
returns text language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
declare v_secret text := public.cash_reference_secret_or_null();
begin
  if v_secret is null then
    raise exception 'Configuration cryptographique serveur absente ou invalide.' using errcode = '55000';
  end if;
  return v_secret;
end;
$func$;

create or replace function public.cash_reference_ttl_seconds()
returns integer language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
declare
  v_raw text := coalesce(nullif(btrim(current_setting('app.cash_reference_ttl_seconds', true)), ''), '86400');
  v_seconds integer;
begin
  begin
    v_seconds := v_raw::integer;
  exception when others then
    raise exception 'Configuration TTL des références cash invalide.' using errcode = '55000';
  end;
  if v_seconds < 300 or v_seconds > 604800 then
    raise exception 'TTL des références cash hors limites autorisées.' using errcode = '55000';
  end if;
  return v_seconds;
end;
$func$;

-- Global code digest: unique across every owner/request, including old codes.
create or replace function public.cash_reference_code_digest(p_code text)
returns text language sql stable security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
  select encode(hmac(
    convert_to('code-v1:' || coalesce(p_code, ''), 'UTF8'),
    convert_to('cash-reference-hmac-v1:' || public.cash_reference_server_secret(), 'UTF8'),
    'sha256'
  ), 'hex');
$func$;

-- Request/Owner-bound digest: proves the code belongs to this exact pair.
create or replace function public.cash_request_bound_digest(
  p_request_id uuid,
  p_owner_id uuid,
  p_code text
)
returns text language sql stable security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
  select encode(hmac(
    convert_to('request-v1:' || p_request_id::text || ':' || p_owner_id::text || ':' || coalesce(p_code, ''), 'UTF8'),
    convert_to('cash-reference-hmac-v1:' || public.cash_reference_server_secret(), 'UTF8'),
    'sha256'
  ), 'hex');
$func$;

create or replace function public.cash_reference_encrypt(p_code text)
returns text language sql stable security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
  select pgp_sym_encrypt(
    coalesce(p_code, ''),
    'cash-reference-encryption-v1:' || public.cash_reference_server_secret(),
    'cipher-algo=aes256'
  );
$func$;

create or replace function public.cash_reference_decrypt(p_ciphertext text)
returns text language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
declare v_code text;
begin
  begin
    v_code := pgp_sym_decrypt(
      coalesce(p_ciphertext, '')::bytea,
      'cash-reference-encryption-v1:' || public.cash_reference_server_secret()
    );
  exception when others then
    raise exception 'Le code chiffré est illisible ; une nouvelle émission est requise.';
  end;
  if v_code !~ '^[0-9]{10}$' then
    raise exception 'Le code chiffré est invalide ; une nouvelle émission est requise.';
  end if;
  return v_code;
end;
$func$;

-- CSPRNG + rejection sampling. Accept 0..249 (25 values per digit), reject
-- 250..255. Text concatenation preserves leading zeroes; no Math.random and no
-- biased direct byte modulo generation.
create or replace function public.generate_cash_reference()
returns text language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
declare
  v_bytes bytea;
  v_index integer;
  v_value integer;
  v_result text := '';
begin
  loop
    v_bytes := gen_random_bytes(32);
    for v_index in 0..31 loop
      v_value := get_byte(v_bytes, v_index);
      if v_value < 250 then
        v_result := v_result || (v_value % 10)::text;
        if length(v_result) = 10 then
          return v_result;
        end if;
      end if;
    end loop;
  end loop;
end;
$func$;

-- Append-only audit helper. Sensitive values are never arguments.
create or replace function public.cash_write_audit(
  p_actor_id uuid,
  p_action text,
  p_request_id uuid,
  p_reference_id uuid,
  p_label text,
  p_reason text default null,
  p_amount integer default null,
  p_old_value jsonb default null,
  p_new_value jsonb default null,
  p_metadata jsonb default '{}'::jsonb
)
returns uuid language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
declare
  v_actor_name text;
  v_actor_role text;
  v_owner_id uuid;
  v_id uuid;
begin
  select full_name, role into v_actor_name, v_actor_role
  from public.profiles p where p.id = p_actor_id;
  select user_id into v_owner_id from public.subscription_requests where id = p_request_id;
  if p_request_id is not null and v_owner_id is null then
    raise exception 'Demande d’abonnement introuvable pour l’audit.' using errcode = '23503';
  end if;
  insert into public.audit_entries (
    station_id, actor_id, actor_name, action, label, field,
    old_value, new_value, reason, amount, entity_type, entity_id, metadata
  ) values (
    null, p_actor_id, coalesce(v_actor_name, 'Système'), p_action, p_label,
    'subscription_request', p_old_value, p_new_value, p_reason, p_amount,
    'subscription_request', coalesce(p_request_id::text, 'network'),
    jsonb_build_object(
      'request_id', p_request_id, 'reference_id', p_reference_id,
      'owner_id', v_owner_id, 'actor_role', v_actor_role
    ) || coalesce(p_metadata, '{}'::jsonb)
  ) returning id into v_id;
  return v_id;
end;
$func$;

-- Attempt rows and their audit event commit together. Returning a JSON failure
-- instead of raising is essential: an exception would roll back the attempt and
-- let an attacker bypass the five-attempt limiter.
create or replace function public.cash_record_attempt(
  p_owner_id uuid,
  p_request_id uuid,
  p_reference_id uuid,
  p_code_digest text,
  p_succeeded boolean,
  p_error_code text
)
returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
begin
  insert into public.cash_subscription_attempts (
    owner_id, request_id, code_digest, succeeded, error_code
  ) values (p_owner_id, p_request_id, p_code_digest, p_succeeded, p_error_code);
  perform public.cash_write_audit(
    p_owner_id,
    case when p_succeeded then 'cash_reference_attempt' else 'cash_reference_failed' end,
    p_request_id, p_reference_id,
    case when p_succeeded then 'Tentative de validation cash' else 'Tentative cash infructueuse' end,
    p_error_code, null, null,
    jsonb_build_object('owner_id', p_owner_id, 'error_code', p_error_code)
  );
  if p_succeeded then
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object(
    'ok', false,
    'error_code', coalesce(p_error_code, 'invalid_reference'),
    'message', case p_error_code
      when 'invalid_format' then 'La référence doit contenir exactement 10 chiffres.'
      when 'expired' then 'Cette référence a expiré. Demandez-en une nouvelle au webmaster.'
      when 'revoked' then 'Cette référence a été révoquée.'
      when 'already_used' then 'Cette référence a déjà été utilisée.'
      when 'account_inactive' then 'Le compte owner doit être actif pour activer cette souscription.'
      when 'request_closed' then 'Cette demande n’est plus en attente.'
      when 'mismatch' then 'La demande ou le montant a changé depuis l’émission.'
      else 'Référence invalide pour votre compte.'
    end
  );
end;
$func$;

-- Defense in depth for service_role writes and future integrations. Request
-- messages may contain a phone number; lifecycle messages may not contain a
-- standalone ten-digit code or protected payload keys.
-- Recursive legacy scrubber. It removes secret keys at any depth and redacts
-- standalone ten-digit strings without ever returning the original value.
create or replace function public.cash_scrub_jsonb(p_value jsonb)
returns jsonb language plpgsql immutable
set search_path = public, extensions, pg_catalog, pg_temp as $func$
declare
  v_key text;
  v_item jsonb;
  v_result jsonb := '{}'::jsonb;
  v_array jsonb;
  v_text text;
begin
  if p_value is null then return null; end if;
  if jsonb_typeof(p_value) = 'array' then
    select coalesce(jsonb_agg(public.cash_scrub_jsonb(value)), '[]'::jsonb)
    into v_array from jsonb_array_elements(p_value);
    return v_array;
  end if;
  if jsonb_typeof(p_value) = 'object' then
    for v_key, v_item in select key, value from jsonb_each(p_value) loop
      if lower(v_key) in (
        'reference', 'code', 'activation_code', 'cash_reference', 'code_digest',
        'request_digest', 'code_ciphertext', 'reference_hash', 'reference_ciphertext'
      ) then
        continue;
      end if;
      if jsonb_typeof(v_item) = 'string' then
        v_text := v_item #>> '{}';
        if v_text ~ '(^|[^0-9])[0-9]{10}([^0-9]|$)' then
          v_result := v_result || jsonb_build_object(v_key, '[code masqué]');
        else
          v_result := v_result || jsonb_build_object(v_key, public.cash_scrub_jsonb(v_item));
        end if;
      else
        v_result := v_result || jsonb_build_object(v_key, public.cash_scrub_jsonb(v_item));
      end if;
    end loop;
    return v_result;
  end if;
  return p_value;
end;
$func$;
revoke all on function public.cash_scrub_jsonb(jsonb) from public, anon, authenticated;

-- Detect a code near a sensitive label without treating every phone number as
-- a code. The optional phone allowance is used only for request payloads.
create or replace function public.cash_text_has_sensitive_code(
  p_text text,
  p_allow_phone boolean default false
)
returns boolean language plpgsql immutable
set search_path = public, extensions, pg_catalog, pg_temp as $func$
declare
  v_text text := coalesce(p_text, '');
  v_without_phone text;
begin
  -- CSH payment references are tracking identifiers, not activation codes.
  -- Legacy RPCs generated them as CSH- plus 32 hexadecimal characters; a
  -- random hexadecimal run can therefore contain ten digits. Protect only
  -- that exact, bounded token before applying the sensitive-code rules.
  v_text := regexp_replace(
    v_text,
    '(^|[^0-9A-Za-z])CSH-[0-9A-Fa-f]{32}([^0-9A-Za-z]|$)',
    '\1CSH-[référence demande]\2',
    'gi'
  );
  -- UUIDs are identifiers too. Their hexadecimal groups can contain a run of
  -- ten digits without representing an activation code.
  v_text := regexp_replace(
    v_text,
    '(^|[^0-9A-Za-z])[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}([^0-9A-Za-z]|$)',
    '\1[identifiant]\2',
    'gi'
  );
  if p_allow_phone then
    -- Remove common labelled phone forms before looking for a bare code.
    v_without_phone := regexp_replace(
      v_text,
      '(Téléphone|Telephone|telephone|Phone|phone|Tel|tel)[^0-9]{0,20}[0-9]{10}',
      '', 'g'
    );
  else
    v_without_phone := v_text;
  end if;
  if v_without_phone ~ '(^|[^0-9])[0-9]{10}([^0-9]|$)' then
    return true;
  end if;
  -- Also catch a code written before or after a sensitive label.
  return v_text ~* '(code|référence|reference|activation|validation)[^[:alnum:]_][^[:cntrl:]]{0,60}(^|[^0-9])[0-9]{10}([^0-9]|$)'
    or v_text ~ '(^|[^0-9])[0-9]{10}([^0-9])[^[:cntrl:]]{0,60}(code|référence|reference|activation|validation)[^[:alnum:]_]';
end;
$func$;

-- Recursive guard for JSON payloads. Sensitive keys are rejected at any depth;
-- request payloads may retain explicitly labelled phone fields.
create or replace function public.cash_jsonb_has_sensitive_content(
  p_value jsonb,
  p_key text default null,
  p_allow_phone boolean default false
)
returns boolean language plpgsql immutable
set search_path = public, extensions, pg_catalog, pg_temp as $func$
declare
  v_key text;
  v_item jsonb;
  v_text text;
begin
  if p_value is null then return false; end if;
  if jsonb_typeof(p_value) = 'array' then
    for v_item in select value from jsonb_array_elements(p_value) loop
      if public.cash_jsonb_has_sensitive_content(v_item, p_key, p_allow_phone) then
        return true;
      end if;
    end loop;
    return false;
  end if;
  if jsonb_typeof(p_value) = 'object' then
    for v_key, v_item in select key, value from jsonb_each(p_value) loop
      if lower(v_key) in (
        'reference', 'code', 'activation_code', 'cash_reference', 'code_digest',
        'request_digest', 'code_ciphertext', 'reference_hash', 'reference_ciphertext'
      ) then
        return true;
      end if;
      if public.cash_jsonb_has_sensitive_content(v_item, v_key, p_allow_phone) then
        return true;
      end if;
    end loop;
    return false;
  end if;
  if jsonb_typeof(p_value) = 'string' then
    v_text := p_value #>> '{}';
    -- Prefixing an allowed phone value makes the text guard distinguish a
    -- phone from a code even when the JSON string contains digits only.
    if public.cash_text_has_sensitive_code(
      case when p_allow_phone and lower(coalesce(p_key, '')) in ('phone', 'telephone', 'tel', 'mobile', 'phone_number')
        then 'Téléphone ' || v_text else v_text end,
      p_allow_phone and lower(coalesce(p_key, '')) in ('phone', 'telephone', 'tel', 'mobile', 'phone_number')
    ) then
      return true;
    end if;
  end if;
  return false;
end;
$func$;
revoke all on function public.cash_text_has_sensitive_code(text, boolean) from public, anon, authenticated;
revoke all on function public.cash_jsonb_has_sensitive_content(jsonb, text, boolean) from public, anon, authenticated;

create or replace function public.p_cash_message_guard()
returns trigger language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
begin
  if tg_op = 'UPDATE'
    and new.request_id is not distinct from old.request_id
    and new.owner_id is not distinct from old.owner_id
    and new.kind is not distinct from old.kind
    and new.title is not distinct from old.title
    and new.body is not distinct from old.body
    and new.payload is not distinct from old.payload
    and new.created_at is not distinct from old.created_at then
    return new;
  end if;
  if public.cash_text_has_sensitive_code(
      new.title, new.kind in ('cash_subscription_request', 'subscription_request'))
    or public.cash_text_has_sensitive_code(
      new.body, new.kind in ('cash_subscription_request', 'subscription_request')) then
    raise exception 'Un code de validation ne peut pas être stocké dans un message.';
  end if;
  if public.cash_jsonb_has_sensitive_content(
    coalesce(new.payload, '{}'::jsonb), null,
    new.kind in ('cash_subscription_request', 'subscription_request')
  ) then
    raise exception 'Une référence sensible ne peut pas être stockée dans un message.';
  end if;
  return new;
end;
$func$;

create or replace function public.p_cash_notification_guard()
returns trigger language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
begin
  if tg_op = 'UPDATE'
    and new.station_id is not distinct from old.station_id
    and new.user_id is not distinct from old.user_id
    and new.title is not distinct from old.title
    and new.body is not distinct from old.body
    and new.kind is not distinct from old.kind
    and new.data is not distinct from old.data
    and new.created_at is not distinct from old.created_at then
    return new;
  end if;
  if public.cash_text_has_sensitive_code(
      new.title, new.kind in ('cash_subscription_request', 'subscription_request'))
    or public.cash_text_has_sensitive_code(
      new.body, new.kind in ('cash_subscription_request', 'subscription_request')) then
    raise exception 'Un code de validation ne peut pas être stocké dans une notification.';
  end if;
  if public.cash_jsonb_has_sensitive_content(
    coalesce(new.data, '{}'::jsonb), null,
    new.kind in ('cash_subscription_request', 'subscription_request')
  ) then
    raise exception 'Une référence sensible ne peut pas être stockée dans une notification.';
  end if;
  return new;
end;
$func$;

create or replace function public.p_cash_audit_guard()
returns trigger language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
begin
  if new.action like 'cash\_%' escape '\'
    or new.action in ('subscription_approved', 'subscription_rejected', 'subscription_activated', 'payment_verified', 'payment_failed') then
    if public.cash_text_has_sensitive_code(new.label, false)
      or public.cash_text_has_sensitive_code(coalesce(new.reason, ''), false)
      or public.cash_jsonb_has_sensitive_content(new.old_value, null, false)
      or public.cash_jsonb_has_sensitive_content(new.new_value, null, false)
      or public.cash_jsonb_has_sensitive_content(coalesce(new.metadata, '{}'::jsonb), null, false) then
      raise exception 'Une référence sensible ne peut pas être écrite dans le journal.';
    end if;
  end if;
  return new;
end;
$func$;

create or replace function public.p1_protect_notification_content()
returns trigger language plpgsql set search_path = public, pg_temp as $func$
begin
  if new.station_id is distinct from old.station_id or new.user_id is distinct from old.user_id
    or new.title is distinct from old.title or new.body is distinct from old.body
    or new.kind is distinct from old.kind or new.data is distinct from old.data
    or new.created_at is distinct from old.created_at then
    raise exception 'Seul le statut de lecture d’une notification peut être modifié.';
  end if;
  return new;
end;
$func$;

-- Keep the existing helper contracts used by the initial cash migration.
create or replace function public.cash_subscription_message(
  p_request_id uuid, p_owner_id uuid, p_kind text, p_title text, p_body text, p_payload jsonb
)
returns uuid language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
declare v_id uuid;
begin
  insert into public.subscription_admin_messages(request_id, owner_id, kind, title, body, payload)
  values (p_request_id, p_owner_id, p_kind, p_title, p_body, coalesce(p_payload, '{}'::jsonb))
  returning id into v_id;
  return v_id;
end;
$func$;

create or replace function public.cash_subscription_notification(
  p_user_id uuid, p_title text, p_body text, p_kind text, p_data jsonb
)
returns uuid language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
declare v_id uuid;
begin
  insert into public.notifications(user_id, title, body, kind, data)
  values (p_user_id, p_title, p_body, p_kind, coalesce(p_data, '{}'::jsonb))
  returning id into v_id;
  return v_id;
end;
$func$;

create or replace function public.prevent_audit_log_mutation()
returns trigger language plpgsql set search_path = public, extensions, pg_catalog, pg_temp as $func$
begin
  -- ON DELETE SET NULL on stations is a technical referential transition, not
  -- a business edit. Every other field, including updated_at, must stay intact.
  if tg_op = 'UPDATE'
    and old.station_id is not null and new.station_id is null
    and (to_jsonb(new) - 'station_id') = (to_jsonb(old) - 'station_id') then
    return new;
  end if;
  raise exception 'Les entrées du journal d’audit sont immuables.';
  return null;
end;
$func$;

-- One-time scrub inside this transaction; any error rolls back the scrub and
-- trigger changes together.
drop trigger if exists trg_cash_message_guard on public.subscription_admin_messages;
drop trigger if exists trg_cash_notification_guard on public.notifications;
drop trigger if exists trg_p1_notification_content on public.notifications;
drop trigger if exists trg_cash_audit_guard on public.audit_entries;
-- P1/P2 have used different immutable trigger names. Remove all of them for
-- the one-time scrub, and do not let the P2 timestamp trigger rewrite audit rows.
drop trigger if exists trg_audit_entries_immutable on public.audit_entries;
drop trigger if exists trg_p1_audit_immutable on public.audit_entries;
drop trigger if exists trg_p2_touch on public.audit_entries;

do $$
declare
  v_secret text := public.cash_reference_secret_or_null();
  v_row record;
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'cash_subscription_references'
      and column_name = 'reference'
  ) then
    for v_row in execute
      'select id, reference, request_id, owner_id, code_digest, request_digest, code_ciphertext from public.cash_subscription_references where reference is not null'
    loop
      if v_row.code_digest is null or v_row.request_digest is null or v_row.code_ciphertext is null then
        if v_secret is null then
          -- Never delete or silently revoke legacy data. The migration stops and
          -- the administrator must configure Vault before retrying it.
          raise exception 'Des codes historiques en clair existent mais la configuration Vault est absente. Configurez la clé serveur avant de rejouer cette migration.';
        end if;
        update public.cash_subscription_references
        set code_digest = public.cash_reference_code_digest(v_row.reference),
            request_digest = public.cash_request_bound_digest(v_row.request_id, v_row.owner_id, v_row.reference),
            code_ciphertext = public.cash_reference_encrypt(v_row.reference)
        where id = v_row.id;
      end if;
    end loop;
  end if;
end;
$$;

-- Remove known legacy codes from every durable message/notification, then
-- redact any remaining standalone ten-digit sequence in lifecycle rows.
do $$
declare v_row record;
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'cash_subscription_references'
      and column_name = 'reference'
  ) then
    for v_row in execute
      'select reference from public.cash_subscription_references where reference is not null'
    loop
      update public.subscription_admin_messages
      set body = replace(body, v_row.reference, '[code masqué]'),
          payload = public.cash_scrub_jsonb(payload)
      where body like '%' || v_row.reference || '%'
        or payload ? 'reference' or payload ? 'code' or payload ? 'activation_code';
      update public.notifications
      set body = replace(body, v_row.reference, '[code masqué]'),
          title = replace(title, v_row.reference, '[code masqué]'),
          data = public.cash_scrub_jsonb(data)
      where body like '%' || v_row.reference || '%'
        or title like '%' || v_row.reference || '%'
        or data ? 'reference' or data ? 'code' or data ? 'activation_code';
    end loop;
  end if;
end;
$$;

update public.subscription_admin_messages
set body = regexp_replace(regexp_replace(body, '(^|[^0-9])[0-9]{10}([^0-9]|$)', '\1[code masqué]\3', 'g'), '(^|[^0-9])[0-9]{10}([^0-9]|$)', '\1[code masqué]\3', 'g'),
    payload = public.cash_scrub_jsonb(payload)
where kind not in ('cash_subscription_request', 'subscription_request')
  and (kind like 'cash_%' or kind like 'subscription_%');

update public.notifications
set body = regexp_replace(regexp_replace(body, '(^|[^0-9])[0-9]{10}([^0-9]|$)', '\1[code masqué]\3', 'g'), '(^|[^0-9])[0-9]{10}([^0-9]|$)', '\1[code masqué]\3', 'g'),
    title = regexp_replace(regexp_replace(title, '(^|[^0-9])[0-9]{10}([^0-9]|$)', '\1[code masqué]\3', 'g'), '(^|[^0-9])[0-9]{10}([^0-9]|$)', '\1[code masqué]\3', 'g'),
    data = public.cash_scrub_jsonb(data)
where kind not in ('cash_subscription_request', 'subscription_request')
  and (kind like 'cash_%' or kind like 'subscription_%');

-- Scrub legacy audit rows as well. The immutable trigger is restored below.
update public.audit_entries
set label = regexp_replace(regexp_replace(label, '(^|[^0-9])[0-9]{10}([^0-9]|$)', '\1[code masqué]\3', 'g'), '(^|[^0-9])[0-9]{10}([^0-9]|$)', '\1[code masqué]\3', 'g'),
    reason = regexp_replace(regexp_replace(coalesce(reason, ''), '(^|[^0-9])[0-9]{10}([^0-9]|$)', '\1[code masqué]\3', 'g'), '(^|[^0-9])[0-9]{10}([^0-9]|$)', '\1[code masqué]\3', 'g'),
    old_value = public.cash_scrub_jsonb(old_value),
    new_value = public.cash_scrub_jsonb(new_value),
    metadata = public.cash_scrub_jsonb(coalesce(metadata, '{}'::jsonb))
where action like 'cash\_%' escape '\'
   or action in ('subscription_approved', 'subscription_rejected', 'subscription_activated', 'payment_verified', 'payment_failed')
   or label ilike '%cash%' or label ilike '%référence%';

drop index if exists public.idx_cash_subscription_references_reference;
-- Historical constraints may still mention the removed clear-code column.
alter table public.cash_subscription_references drop constraint if exists cash_subscription_references_reference_check;
alter table public.cash_subscription_references drop constraint if exists cash_subscription_references_reference_key;
alter table public.cash_subscription_references drop column if exists reference;
-- Preserve the original expiry and single-use invariants while replacing the
-- clear-code constraint with protected-value and provider-only checks.
alter table public.cash_subscription_references drop constraint if exists cash_subscription_references_check;
alter table public.cash_subscription_references add constraint cash_subscription_references_check
  check (expires_at > issued_at);
alter table public.cash_subscription_references drop constraint if exists cash_subscription_references_check1;
alter table public.cash_subscription_references add constraint cash_subscription_references_check1
  check (used_at is null or revoked_at is null);
alter table public.cash_subscription_references drop constraint if exists cash_subscription_references_protected_check;
alter table public.cash_subscription_references add constraint cash_subscription_references_protected_check check (
  (code_digest is null and request_digest is null and code_ciphertext is null and revoked_at is not null)
  or (code_digest ~ '^[0-9a-f]{64}$' and request_digest ~ '^[0-9a-f]{64}$' and code_ciphertext is not null)
);
alter table public.cash_subscription_references drop constraint if exists cash_subscription_references_delivery_check;
alter table public.cash_subscription_references add constraint cash_subscription_references_delivery_check
  check (delivery_status in ('generated', 'pending', 'communicated', 'not_transmitted'));
alter table public.cash_subscription_references drop constraint if exists cash_subscription_references_channel_check;
alter table public.cash_subscription_references add constraint cash_subscription_references_channel_check
  check (transmission_channel is null or transmission_channel in ('sms', 'whatsapp', 'email'));

create unique index if not exists idx_cash_subscription_references_code_digest
  on public.cash_subscription_references(code_digest);
create unique index if not exists idx_cash_subscription_references_request_digest
  on public.cash_subscription_references(request_digest);
create index if not exists idx_cash_subscription_references_request
  on public.cash_subscription_references(request_id, issued_at desc);
create index if not exists idx_cash_subscription_references_owner
  on public.cash_subscription_references(owner_id, issued_at desc);
create index if not exists idx_subscription_admin_messages_request
  on public.subscription_admin_messages(request_id, created_at desc);
create index if not exists idx_subscription_admin_messages_owner
  on public.subscription_admin_messages(owner_id, created_at desc);

drop trigger if exists trg_p1_notification_content on public.notifications;
create trigger trg_p1_notification_content before update on public.notifications
  for each row execute function public.p1_protect_notification_content();
drop trigger if exists trg_cash_notification_guard on public.notifications;
create trigger trg_cash_notification_guard before insert or update on public.notifications
  for each row execute function public.p_cash_notification_guard();
drop trigger if exists trg_cash_message_guard on public.subscription_admin_messages;
create trigger trg_cash_message_guard before insert or update on public.subscription_admin_messages
  for each row execute function public.p_cash_message_guard();

-- Audit schema alignment; existing append-only behavior is retained.
alter table public.audit_entries add column if not exists entity_type text;
alter table public.audit_entries add column if not exists entity_id text;
alter table public.audit_entries add column if not exists metadata jsonb not null default '{}'::jsonb;
update public.audit_entries
set entity_type = coalesce(entity_type, case when ticket_id is not null then 'wash_ticket' else 'station' end),
    entity_id = coalesce(entity_id, coalesce(ticket_id::text, station_id::text, id::text)),
    metadata = coalesce(metadata, '{}'::jsonb);
alter table public.audit_entries alter column station_id drop not null;
alter table public.audit_entries drop constraint if exists audit_entries_station_id_fkey;
alter table public.audit_entries add constraint audit_entries_station_id_fkey
  foreign key (station_id) references public.stations(id) on delete set null;
alter table public.audit_entries drop constraint if exists audit_entries_action_check;
alter table public.audit_entries add constraint audit_entries_action_check check (
  action = any(array[
    'ticket_created', 'ticket_cancelled', 'ticket_status_changed', 'ticket_paid',
    'ticket_price_changed', 'ticket_discount', 'pricing_changed',
    'fleet_invoice_issued', 'fleet_invoice_paid', 'plan_changed',
    'subscription_approved', 'subscription_rejected', 'subscription_activated',
    'payment_verified', 'payment_failed',
    'cash_request_pending', 'cash_webmaster_notified', 'cash_payment_confirmed',
    'cash_request_rejected', 'cash_reference_issued', 'cash_reference_revealed',
    'cash_reference_transmitted', 'cash_reference_revoked', 'cash_reference_attempt',
    'cash_reference_failed', 'cash_reference_expired', 'cash_subscription_activated'
  ]::text[])
);

-- Restore one append-only trigger only after all legacy scrub/update statements.
-- The P2 touch trigger is intentionally not restored on this table.
drop trigger if exists trg_audit_entries_immutable on public.audit_entries;
drop trigger if exists trg_p1_audit_immutable on public.audit_entries;
drop trigger if exists trg_p2_touch on public.audit_entries;
create trigger trg_audit_entries_immutable before update or delete on public.audit_entries
  for each row execute function public.prevent_audit_log_mutation();
drop trigger if exists trg_cash_audit_guard on public.audit_entries;
create trigger trg_cash_audit_guard before insert or update on public.audit_entries
  for each row execute function public.p_cash_audit_guard();

-- Server-owned cash request invariants. Non-cash review behavior is untouched.
create or replace function public.p_prepare_cash_subscription_request()
returns trigger language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
declare
  v_profile public.profiles%rowtype;
  v_method text;
  v_provider text;
  v_old_method text;
  v_old_provider text;
begin
  if tg_op = 'UPDATE' then
    v_old_method := lower(btrim(coalesce(old.payment_method, '')));
    v_old_provider := lower(btrim(coalesce(old.provider, '')));
  end if;
  v_method := lower(btrim(coalesce(new.payment_method, '')));
  v_provider := lower(btrim(coalesce(new.provider, '')));
  if v_method = 'cash' or v_provider = 'cash' then
    if v_method not in ('', 'cash') then
      raise exception 'La méthode et le fournisseur de paiement sont incompatibles.';
    end if;
    new.payment_method := 'cash';
    new.provider := 'cash';
  end if;
  if new.payment_method is null
    or new.payment_method not in ('cash', 'manual', 'wave', 'orange_money', 'mtn_momo', 'moov_money') then
    raise exception 'Méthode de paiement de souscription invalide.';
  end if;
  if tg_op = 'INSERT' and new.payment_method = 'cash'
    and auth.uid() is not null and new.user_id <> auth.uid() then
    raise exception 'Une demande cash doit appartenir à son Owner authentifié.' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (v_old_method = 'cash' or v_old_provider = 'cash') then
    if new.payment_method is distinct from 'cash' then
      raise exception 'Une demande espèces ne peut pas changer de méthode de paiement.';
    end if;
    if new.id is distinct from old.id or new.user_id is distinct from old.user_id
      or new.requested_plan is distinct from old.requested_plan
      or new.current_plan is distinct from old.current_plan
      or new.payment_reference is distinct from old.payment_reference
      or new.local_id is distinct from old.local_id
      or new.created_at is distinct from old.created_at
      or new.amount is distinct from old.amount then
      raise exception 'Les identifiants, le plan, le montant et la référence cash sont immuables.';
    end if;
    if old.status in ('approved', 'rejected') and new.status is distinct from old.status then
      raise exception 'Une demande cash déjà traitée ne peut pas changer de statut.';
    end if;
    if auth.uid() is not null and not public.is_super_admin()
      and current_setting('lavepro.cash_activation_authorized', true) is distinct from 'on' then
      raise exception 'Seules les RPC transactionnelles peuvent modifier une demande cash.';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.payment_method = 'cash'
    and v_old_method <> 'cash' and v_old_provider <> 'cash' then
    raise exception 'Une demande non-espèces ne peut pas être convertie en demande cash.';
  end if;
  if new.payment_method = 'cash' then
    if new.requested_plan not in ('starter', 'pro') then
      raise exception 'Une demande cash doit concerner Starter ou Professionnel.';
    end if;
    select * into v_profile from public.profiles p where p.id = new.user_id;
    if not found or v_profile.role <> 'owner' then
      raise exception 'Seul un compte owner peut demander un abonnement cash.';
    end if;
    if tg_op = 'INSERT' and v_profile.status <> 'active' then
      raise exception 'Le compte Owner doit être actif pour faire une demande.';
    end if;
    new.provider := 'cash';
    if tg_op = 'INSERT' then
      perform pg_advisory_xact_lock(hashtext('cash-request-owner:' || new.user_id::text));
      if exists (
        select 1 from public.subscription_requests sr
        where sr.user_id = new.user_id and sr.id <> new.id and sr.status = 'pending'
          and (lower(btrim(coalesce(sr.payment_method, ''))) = 'cash'
            or lower(btrim(coalesce(sr.provider, ''))) = 'cash')
      ) then
        raise exception 'Une demande cash est déjà en attente pour ce compte.';
      end if;
      new.amount := public.cash_plan_amount(new.requested_plan);
      new.current_plan := v_profile.plan;
      new.status := 'pending';
      new.reviewed_at := null;
      new.admin_note := null;
      if new.payment_reference is null or btrim(new.payment_reference) = '' then
        new.payment_reference := 'CSH-' || upper(replace(gen_random_uuid()::text, '-', ''));
      end if;
    elsif new.status = 'approved' and old.status = 'pending' then
      if current_setting('lavepro.cash_activation_authorized', true) is distinct from 'on' then
        raise exception 'L’activation cash exige la RPC de consommation.';
      end if;
      if old.amount <> public.cash_plan_amount(old.requested_plan) or not exists (
        select 1 from public.cash_subscription_references r
        where r.request_id = old.id and r.owner_id = old.user_id
          and r.requested_plan = old.requested_plan and r.amount = old.amount
          and r.used_at is not null and r.revoked_at is null and r.expired_at is null and r.expires_at > now()
      ) then
        raise exception 'Une référence consommée valide et au tarif serveur est requise.';
      end if;
    elsif new.status = 'rejected' and old.status = 'pending' then
      if auth.uid() = new.user_id and not public.is_super_admin() then
        raise exception 'Seul le webmaster peut refuser une demande cash.';
      end if;
      if exists (select 1 from public.cash_subscription_references r where r.request_id = old.id and r.used_at is null and r.revoked_at is null) then
        raise exception 'Révoquez les références avant de refuser la demande.';
      end if;
      if exists (select 1 from public.cash_subscription_references r where r.request_id = old.id and r.used_at is not null) then
        raise exception 'Une référence consommée ne peut pas être annulée.';
      end if;
    end if;
  end if;
  return new;
end;
$func$;

drop trigger if exists trg_00_cash_request_guard on public.subscription_requests;
create trigger trg_00_cash_request_guard before insert or update on public.subscription_requests
  for each row execute function public.p_prepare_cash_subscription_request();

create or replace function public.p_cash_request_audit()
returns trigger language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
begin
  if new.payment_method = 'cash' then
    perform public.cash_write_audit(
      new.user_id, 'cash_request_pending', new.id, null,
      'Demande d’abonnement cash en attente', null, new.amount, null,
      jsonb_build_object('status', new.status, 'requested_plan', new.requested_plan)
    );
  end if;
  return new;
end;
$func$;
drop trigger if exists trg_20_cash_request_audit on public.subscription_requests;
create trigger trg_20_cash_request_audit after insert on public.subscription_requests
  for each row execute function public.p_cash_request_audit();

create or replace function public.p_cash_webmaster_notification_audit()
returns trigger language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
begin
  if new.kind = 'cash_subscription_request' then
    perform public.cash_write_audit(
      new.owner_id, 'cash_webmaster_notified', new.request_id, null,
      'Notification Webmaster persistante créée', null, null, null,
      jsonb_build_object('message_id', new.id)
    );
  end if;
  return new;
end;
$func$;
drop trigger if exists trg_21_cash_webmaster_notification_audit on public.subscription_admin_messages;
create trigger trg_21_cash_webmaster_notification_audit after insert on public.subscription_admin_messages
  for each row execute function public.p_cash_webmaster_notification_audit();

-- Only the redemption RPC may temporarily authorize this exact profile change.
create or replace function public.protect_profile_security_fields()
returns trigger language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
begin
  if auth.uid() is not null
    and current_setting('lavepro.accept_invite', true) is distinct from 'on'
    and not public.is_super_admin()
    and (new.role is distinct from old.role or new.owner_id is distinct from old.owner_id
      or new.permissions is distinct from old.permissions
      or new.plan is distinct from old.plan or new.status is distinct from old.status) then
    if tg_op = 'UPDATE'
      and current_setting('lavepro.cash_activation_authorized', true) = 'on'
      and new.id = auth.uid()
      and new.role is not distinct from old.role
      and new.owner_id is not distinct from old.owner_id
      and new.permissions is not distinct from old.permissions
      and new.plan in ('starter', 'pro') and new.status = 'active'
      and exists (
        select 1 from public.cash_subscription_references r
        join public.subscription_requests sr on sr.id = r.request_id
        where r.owner_id = auth.uid()
          and r.request_id::text = current_setting('lavepro.cash_activation_request', true)
          and r.used_at is not null and r.revoked_at is null and r.expired_at is null
          and r.requested_plan = new.plan and sr.user_id = auth.uid()
          and sr.status = 'approved' and sr.requested_plan = new.plan
      ) then
      return new;
    end if;
    raise exception 'Les rôles, plans et permissions sont gérés par une invitation ou une validation cash valide.';
  end if;
  return new;
end;
$func$;

-- Preserve non-cash review, but never route a cash approval through the legacy
-- clear-code issuer. Cash rejection remains the transactional Webmaster RPC.
create or replace function public.review_subscription_request(
  request_id uuid,
  decision text,
  note text
)
returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
declare
  v_request public.subscription_requests%rowtype;
  v_profile public.profiles%rowtype;
  v_decision text;
begin
  if auth.uid() is null or not public.is_super_admin() then
    raise exception 'Réservé au webmaster.' using errcode = '42501';
  end if;
  v_decision := lower(trim(coalesce(decision, '')));
  v_decision := case v_decision when 'approve' then 'approved' when 'reject' then 'rejected' else v_decision end;
  if v_decision not in ('approved', 'rejected') then raise exception 'Décision invalide.'; end if;
  select * into v_request from public.subscription_requests sr where sr.id = request_id for update;
  if not found then raise exception 'Demande d’abonnement introuvable.'; end if;
  if v_request.status <> 'pending' then
    if v_request.status = v_decision then
      return jsonb_build_object('request', to_jsonb(v_request), 'profile', null, 'duplicate', true);
    end if;
    raise exception 'Cette demande a déjà été traitée.';
  end if;
  if lower(btrim(coalesce(v_request.payment_method, ''))) = 'cash'
    or lower(btrim(coalesce(v_request.provider, ''))) = 'cash' then
    if v_decision = 'approved' then
      raise exception 'Utilisez cash-reference-transmission après vérification effective des espèces.';
    end if;
    return public.reject_cash_subscription_request(request_id, note);
  end if;

  select * into v_profile from public.profiles p where p.id = v_request.user_id for update;
  if not found then raise exception 'Profil introuvable.'; end if;
  update public.subscription_requests
  set status = v_decision, admin_note = note, reviewed_at = now(), updated_at = now()
  where id = request_id returning * into v_request;
  if v_decision = 'approved' then
    update public.profiles set plan = v_request.requested_plan, status = 'active'
    where id = v_request.user_id returning * into v_profile;
  end if;
  return jsonb_build_object('request', to_jsonb(v_request), 'profile', to_jsonb(v_profile));
end;
$func$;

-- Existing request RPC, hardened with idempotency and one pending cash request
-- per owner. The initial trigger still creates the durable Webmaster message and
-- notification in the same transaction.
create or replace function public.request_cash_subscription(
  p_requested_plan text, p_local_id text default null
)
returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
declare
  v_profile public.profiles%rowtype;
  v_request public.subscription_requests%rowtype;
  v_local_id text;
  v_payment_reference text;
begin
  if auth.uid() is null then raise exception 'Authentification requise.' using errcode = '42501'; end if;
  select * into v_profile from public.profiles p where p.id = auth.uid() for update;
  if not found or v_profile.role <> 'owner' or v_profile.status <> 'active' then
    raise exception 'Seul un compte Owner actif peut créer cette demande.' using errcode = '42501';
  end if;
  if p_requested_plan not in ('starter', 'pro') then raise exception 'Plan payant invalide.'; end if;
  v_local_id := coalesce(nullif(btrim(coalesce(p_local_id, '')), ''), 'cash-' || gen_random_uuid()::text);
  if length(v_local_id) > 120 then raise exception 'Identifiant local trop long.'; end if;
  perform pg_advisory_xact_lock(hashtext('cash-request-owner:' || auth.uid()::text));
  perform pg_advisory_xact_lock(hashtext('cash-request-local:' || v_local_id));
  select * into v_request from public.subscription_requests sr where sr.local_id = v_local_id;
  if found then
    if v_request.user_id = auth.uid() and v_request.requested_plan = p_requested_plan
      and (lower(btrim(coalesce(v_request.payment_method, ''))) = 'cash'
        or lower(btrim(coalesce(v_request.provider, ''))) = 'cash') then
      return jsonb_build_object('request', to_jsonb(v_request), 'duplicate', true, 'ok', true);
    end if;
    raise exception 'Cet identifiant local est déjà utilisé pour une autre demande.';
  end if;
  select * into v_request from public.subscription_requests sr
  where sr.user_id = auth.uid() and sr.status = 'pending'
    and (lower(btrim(coalesce(sr.payment_method, ''))) = 'cash'
      or lower(btrim(coalesce(sr.provider, ''))) = 'cash')
  order by sr.created_at desc, sr.id desc limit 1;
  if found then
    if v_request.requested_plan = p_requested_plan then
      return jsonb_build_object('request', to_jsonb(v_request), 'duplicate', true, 'ok', true);
    end if;
    raise exception 'Une autre demande cash est déjà en attente pour ce compte.';
  end if;
  v_payment_reference := 'CSH-' || upper(replace(gen_random_uuid()::text, '-', ''));
  insert into public.subscription_requests (
    user_id, current_plan, requested_plan, amount, payment_method,
    payment_reference, status, local_id, provider
  ) values (
    auth.uid(), v_profile.plan, p_requested_plan,
    public.cash_plan_amount(p_requested_plan),
    'cash', v_payment_reference, 'pending', v_local_id, 'cash'
  ) returning * into v_request;
  return jsonb_build_object('request', to_jsonb(v_request), 'duplicate', false, 'ok', true);
end;
$func$;

-- Server-only operation used by cash-reference-transmission Edge Function.
-- The clear code is returned only to that function through a service_role RPC;
-- it is never returned by a browser-callable RPC or stored in a message.
create or replace function public.cash_reference_server_operation(
  p_request_id uuid,
  p_note text,
  p_actor_id uuid,
  p_create boolean
)
returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
declare
  v_actor public.profiles%rowtype;
  v_owner public.profiles%rowtype;
  v_request public.subscription_requests%rowtype;
  v_existing public.cash_subscription_references%rowtype;
  v_code text;
  v_code_digest text;
  v_request_digest text;
  v_ciphertext text;
  v_reference_id uuid;
  v_expires_at timestamptz;
  v_message_id uuid;
  v_attempt integer;
begin
  if p_actor_id is null then raise exception 'Acteur Webmaster requis.' using errcode = '42501'; end if;
  select * into v_actor from public.profiles p where p.id = p_actor_id;
  if not found or v_actor.role <> 'super_admin' or v_actor.status <> 'active' then
    raise exception 'Réservé à un Webmaster actif.' using errcode = '42501';
  end if;
  -- Authenticated callers are revoked from this function. This additional
  -- check also protects direct SQL/test calls with a user JWT.
  if auth.uid() is not null and (auth.uid() <> p_actor_id or not public.is_super_admin()) then
    raise exception 'Acteur Webmaster invalide.' using errcode = '42501';
  end if;
  if p_note is not null and length(p_note) > 500 then raise exception 'Note trop longue.'; end if;

  select * into v_request from public.subscription_requests sr where sr.id = p_request_id for update;
  if not found then raise exception 'Demande d’abonnement introuvable.'; end if;
  if (lower(btrim(coalesce(v_request.payment_method, ''))) <> 'cash'
    and lower(btrim(coalesce(v_request.provider, ''))) <> 'cash')
    or v_request.requested_plan not in ('starter', 'pro') then
    raise exception 'Cette demande n’est pas une demande cash valide.';
  end if;
  if v_request.user_id = p_actor_id then
    raise exception 'Un compte ne peut pas émettre sa propre référence.' using errcode = '42501';
  end if;
  if v_request.status <> 'pending' then raise exception 'Cette demande a déjà été traitée.'; end if;
  select * into v_owner from public.profiles p where p.id = v_request.user_id;
  if not found or v_owner.role <> 'owner' or v_owner.status <> 'active' then
    raise exception 'Le compte Owner doit être actif.';
  end if;
  if v_request.amount <> public.cash_plan_amount(v_request.requested_plan) then
    raise exception 'Le montant ne correspond pas au catalogue serveur.';
  end if;

  perform pg_advisory_xact_lock(hashtext('cash-reference-issue:' || p_request_id::text));
  select * into v_existing from public.cash_subscription_references r
  where r.request_id = p_request_id and r.used_at is null and r.revoked_at is null
    and r.expired_at is null and r.expires_at > now()
  order by r.issued_at desc, r.id desc limit 1 for update;
  if found then
    if p_create is not true then
      v_code := public.cash_reference_decrypt(v_existing.code_ciphertext);
    end if;
    return jsonb_build_object(
      'ok', true, 'reference_id', v_existing.id,
      'request_id', v_request.id, 'owner_id', v_request.user_id,
      'expires_at', v_existing.expires_at, 'duplicate', true,
      'delivery_status', v_existing.delivery_status,
      'requested_plan', v_request.requested_plan, 'amount', v_request.amount
    ) || case when p_create is not true then jsonb_build_object('reference', v_code) else '{}'::jsonb end;
  end if;
  if exists (select 1 from public.cash_subscription_references r where r.request_id = p_request_id and r.used_at is not null) then
    raise exception 'Une référence consommée ne peut pas être réémise.';
  end if;
  if p_create is not true then raise exception 'Aucun code actif à transmettre.'; end if;

  v_expires_at := now() + (public.cash_reference_ttl_seconds() * interval '1 second');
  v_reference_id := null;
  for v_attempt in 1..100 loop
    v_code := public.generate_cash_reference();
    v_code_digest := public.cash_reference_code_digest(v_code);
    v_request_digest := public.cash_request_bound_digest(v_request.id, v_request.user_id, v_code);
    v_ciphertext := public.cash_reference_encrypt(v_code);
    insert into public.cash_subscription_references (
      request_id, owner_id, code_digest, request_digest, code_ciphertext,
      requested_plan, amount, issued_by, expires_at, delivery_status
    ) values (
      v_request.id, v_request.user_id, v_code_digest, v_request_digest, v_ciphertext,
      v_request.requested_plan, v_request.amount, p_actor_id, v_expires_at, 'generated'
    ) on conflict do nothing returning id into v_reference_id;
    exit when v_reference_id is not null;
  end loop;
  if v_reference_id is null then raise exception 'Impossible de générer une référence unique ; réessayez.'; end if;

  update public.subscription_requests
  set reviewed_at = now(), admin_note = coalesce(nullif(btrim(coalesce(p_note, '')), ''), admin_note), updated_at = now()
  where id = p_request_id returning * into v_request;
  perform public.cash_write_audit(
    p_actor_id, 'cash_payment_confirmed', v_request.id, v_reference_id,
    'Réception des espèces confirmée par le Webmaster', p_note, v_request.amount, null, null
  );
  perform public.cash_write_audit(
    p_actor_id, 'cash_reference_issued', v_request.id, v_reference_id,
    'Code cash protégé émis', null, v_request.amount, null,
    jsonb_build_object('expires_at', v_expires_at, 'requested_plan', v_request.requested_plan)
  );
  v_message_id := public.cash_subscription_message(
    v_request.id, v_request.user_id, 'cash_reference_issued',
    'Votre code de validation sécurisé est disponible',
    'Un code confidentiel à 10 chiffres a été généré côté serveur. Il sera transmis par le canal sécurisé configuré. Il expire à ' || to_char(v_expires_at, 'DD/MM/YYYY HH24:MI') || ' et est à usage unique. Ne le partagez pas.',
    jsonb_build_object(
      'request_id', v_request.id, 'reference_id', v_reference_id, 'expires_at', v_expires_at,
      'requested_plan', v_request.requested_plan, 'amount', v_request.amount, 'delivery_status', 'generated'
    )
  );
  perform public.cash_subscription_notification(
    v_request.user_id, 'Code de validation sécurisé disponible',
    'Le code confidentiel sera transmis par le canal sécurisé configuré. Consultez Abonnement avant expiration.',
    'subscription_reference',
    jsonb_build_object('message_id', v_message_id, 'request_id', v_request.id, 'reference_id', v_reference_id)
  );
  return jsonb_build_object(
    'ok', true, 'reference_id', v_reference_id,
    'request_id', v_request.id, 'owner_id', v_request.user_id,
    'expires_at', v_expires_at, 'duplicate', false,
    'delivery_status', 'generated',
    'requested_plan', v_request.requested_plan, 'amount', v_request.amount
  ) || case when p_create is not true then jsonb_build_object('reference', v_code) else '{}'::jsonb end;
end;
$func$;

-- Legacy names fail closed. In particular, review_subscription_request must
-- never be able to turn an approval click into clear-code issuance.
create or replace function public.issue_cash_subscription_reference_secure(p_request_id uuid, p_note text)
returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
begin
  raise exception 'Utilisez cash_reference_server_operation depuis l’Edge Function serveur.';
end;
$func$;

create or replace function public.confirm_cash_payment_and_issue(
  p_request_id uuid, p_note text, p_payment_confirmed boolean
)
returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
begin
  raise exception 'L’émission doit passer par cash-reference-transmission côté serveur.';
end;
$func$;

create or replace function public.issue_cash_subscription_reference(
  p_request_id uuid, p_note text default null
)
returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
begin
  raise exception 'L’émission doit passer par cash-reference-transmission côté serveur.';
end;
$func$;

-- No Owner reveal RPC: the Owner receives the code only through the configured
-- secure transmission channel and types it into the redemption form.
drop function if exists public.reveal_cash_subscription_reference(uuid);

-- Private provider transmission writer. It never stores or accepts the code;
-- only the service_role Edge Function can call it after provider confirmation.
create or replace function public.cash_record_transmission_internal(
  p_request_id uuid,
  p_channel text,
  p_actor_id uuid,
  p_mode text,
  p_provider_receipt text default null
)
returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
declare
  v_actor public.profiles%rowtype;
  v_request public.subscription_requests%rowtype;
  v_reference public.cash_subscription_references%rowtype;
  v_transmission_id uuid;
  v_message_id uuid;
begin
  if p_actor_id is null or p_mode <> 'provider' then
    raise exception 'Transmission provider invalide.' using errcode = '42501';
  end if;
  select * into v_actor from public.profiles p where p.id = p_actor_id;
  if not found or v_actor.role <> 'super_admin' or v_actor.status <> 'active' then
    raise exception 'Réservé à un Webmaster actif.' using errcode = '42501';
  end if;
  if p_channel not in ('sms', 'whatsapp', 'email') then raise exception 'Canal provider invalide.'; end if;
  if p_provider_receipt is not null and length(p_provider_receipt) > 200 then
    raise exception 'Reçu provider trop long.';
  end if;
  select * into v_request from public.subscription_requests sr where sr.id = p_request_id for update;
  if not found or (lower(btrim(coalesce(v_request.payment_method, ''))) <> 'cash'
    and lower(btrim(coalesce(v_request.provider, ''))) <> 'cash') then
    raise exception 'Demande cash introuvable.';
  end if;
  if v_request.status <> 'pending' then raise exception 'Cette demande n’est plus en attente.'; end if;
  select * into v_reference from public.cash_subscription_references r
  where r.request_id = p_request_id and r.used_at is null and r.revoked_at is null
    and r.expired_at is null and r.expires_at > now()
  order by r.issued_at desc, r.id desc limit 1 for update;
  if not found then raise exception 'Aucun code actif à transmettre.'; end if;
  if v_reference.delivery_status = 'communicated' then
    select id into v_transmission_id from public.cash_subscription_transmissions
    where reference_id = v_reference.id order by created_at desc limit 1;
    return jsonb_build_object('ok', true, 'reference_id', v_reference.id, 'transmission_id', v_transmission_id, 'duplicate', true);
  end if;
  insert into public.cash_subscription_transmissions(
    reference_id, request_id, owner_id, channel, mode, actor_id, provider_receipt
  ) values (
    v_reference.id, v_request.id, v_request.user_id, p_channel, p_mode, p_actor_id, p_provider_receipt
  ) returning id into v_transmission_id;
  update public.cash_subscription_references
  set delivery_status = 'communicated', transmitted_at = now(), transmission_channel = p_channel, transmitted_by = p_actor_id
  where id = v_reference.id;
  update public.subscription_requests set updated_at = now() where id = v_request.id;
  v_message_id := public.cash_subscription_message(
    v_request.id, v_request.user_id, 'cash_reference_transmitted', 'Transmission du code confirmée',
    'Le webmaster a confirmé la transmission du code confidentiel par ' || p_channel || '. Utilisez-le dans Abonnement avant expiration.',
    jsonb_build_object('request_id', v_request.id, 'reference_id', v_reference.id, 'channel', p_channel, 'mode', p_mode, 'transmitted_at', now())
  );
  perform public.cash_subscription_notification(
    v_request.user_id, 'Transmission de votre code confirmée',
    'Le code confidentiel a été transmis par ' || p_channel || '. Saisissez-le dans Abonnement avant expiration.',
    'subscription_reference_transmitted',
    jsonb_build_object('message_id', v_message_id, 'request_id', v_request.id, 'reference_id', v_reference.id)
  );
  perform public.cash_write_audit(
    p_actor_id, 'cash_reference_transmitted', v_request.id, v_reference.id,
    'Transmission de référence confirmée', p_channel, v_reference.amount, null, null,
    jsonb_build_object('transmission_id', v_transmission_id, 'mode', p_mode)
  );
  return jsonb_build_object('ok', true, 'reference_id', v_reference.id, 'transmission_id', v_transmission_id, 'duplicate', false);
end;
$func$;

-- The legacy browser handoff RPC is removed. Provider success can only be
-- recorded by the service_role wrapper below after an explicit provider reply.
drop function if exists public.record_cash_reference_transmission(uuid, text);

-- service_role-only wrapper called by the Edge Function after an explicit
-- provider confirmation. It never accepts a code or provider payload.
create or replace function public.record_cash_reference_provider_transmission(
  p_request_id uuid,
  p_channel text,
  p_actor_id uuid,
  p_provider_receipt text
)
returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
begin
  if auth.uid() is not null then
    raise exception 'Transmission provider réservée au service serveur.' using errcode = '42501';
  end if;
  return public.cash_record_transmission_internal(
    p_request_id, p_channel, p_actor_id, 'provider', nullif(btrim(coalesce(p_provider_receipt, '')), '')
  );
end;
$func$;

create or replace function public.revoke_cash_subscription_reference(p_reference_id uuid)
returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
declare
  v_reference public.cash_subscription_references%rowtype;
  v_request public.subscription_requests%rowtype;
  v_request_id uuid;
  v_message_id uuid;
begin
  if auth.uid() is null or not public.is_super_admin() then raise exception 'Réservé au webmaster.' using errcode = '42501'; end if;
  select request_id into v_request_id from public.cash_subscription_references where id = p_reference_id;
  if not found then raise exception 'Référence introuvable.'; end if;
  select * into v_request from public.subscription_requests sr where sr.id = v_request_id for update;
  if not found then raise exception 'Demande associée introuvable.'; end if;
  select * into v_reference from public.cash_subscription_references r where r.id = p_reference_id for update;
  if v_reference.used_at is not null then raise exception 'Une référence consommée ne peut pas être révoquée.'; end if;
  if v_reference.revoked_at is not null then
    return jsonb_build_object('ok', true, 'reference_id', v_reference.id, 'request_id', v_request.id, 'duplicate', true);
  end if;
  if v_request.status <> 'pending' then raise exception 'Cette demande n’est plus en attente.'; end if;
  update public.cash_subscription_references set revoked_at = now() where id = v_reference.id;
  update public.subscription_requests set updated_at = now() where id = v_request.id;
  v_message_id := public.cash_subscription_message(
    v_request.id, v_request.user_id, 'cash_reference_revoked', 'Code de validation révoqué',
    'Le code confidentiel précédent a été révoqué. Demandez-en un nouveau au webmaster.',
    jsonb_build_object('request_id', v_request.id, 'reference_id', v_reference.id)
  );
  perform public.cash_subscription_notification(
    v_request.user_id, 'Code de validation révoqué', 'Le code précédent n’est plus valide. Demandez-en un nouveau.',
    'subscription_reference_revoked', jsonb_build_object('message_id', v_message_id, 'request_id', v_request.id, 'reference_id', v_reference.id)
  );
  perform public.cash_write_audit(auth.uid(), 'cash_reference_revoked', v_request.id, v_reference.id, 'Code cash révoqué', null, v_reference.amount, null, null);
  return jsonb_build_object('ok', true, 'reference_id', v_reference.id, 'request_id', v_request.id, 'duplicate', false);
end;
$func$;

create or replace function public.reject_cash_subscription_request(p_request_id uuid, p_note text default null)
returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
declare v_request public.subscription_requests%rowtype; v_message_id uuid;
begin
  if auth.uid() is null or not public.is_super_admin() then raise exception 'Réservé au webmaster.' using errcode = '42501'; end if;
  select * into v_request from public.subscription_requests sr where sr.id = p_request_id for update;
  if not found then raise exception 'Demande d’abonnement introuvable.'; end if;
  if lower(btrim(coalesce(v_request.payment_method, ''))) <> 'cash' and lower(btrim(coalesce(v_request.provider, ''))) <> 'cash' then
    raise exception 'Utilisez la RPC de revue pour cette demande.';
  end if;
  if v_request.status = 'rejected' then return jsonb_build_object('ok', true, 'request', to_jsonb(v_request), 'duplicate', true); end if;
  if v_request.status <> 'pending' then raise exception 'Cette demande a déjà été traitée.'; end if;
  if exists (select 1 from public.cash_subscription_references r where r.request_id = p_request_id and r.used_at is not null) then
    raise exception 'Une référence consommée ne peut pas être annulée.';
  end if;
  update public.cash_subscription_references
  set revoked_at = coalesce(revoked_at, now()), delivery_status = 'not_transmitted'
  where request_id = p_request_id and used_at is null and revoked_at is null;
  update public.subscription_requests
  set status = 'rejected', reviewed_at = now(), admin_note = nullif(btrim(coalesce(p_note, '')), ''), updated_at = now()
  where id = p_request_id returning * into v_request;
  v_message_id := public.cash_subscription_message(
    v_request.id, v_request.user_id, 'cash_rejected', 'Demande d’abonnement refusée',
    'Votre demande d’abonnement en espèces a été refusée.' || coalesce(' Note du webmaster : ' || nullif(btrim(coalesce(p_note, '')), ''), ''),
    jsonb_build_object('request_id', v_request.id, 'note', p_note)
  );
  perform public.cash_subscription_notification(
    v_request.user_id, 'Demande d’abonnement refusée', 'Votre demande en espèces a été refusée. Aucun code n’est activé.',
    'subscription_rejected', jsonb_build_object('message_id', v_message_id, 'request_id', v_request.id)
  );
  perform public.cash_write_audit(auth.uid(), 'cash_request_rejected', v_request.id, null, 'Demande cash refusée', p_note, v_request.amount, null, null);
  return jsonb_build_object('ok', true, 'request', to_jsonb(v_request), 'duplicate', false);
end;
$func$;

-- Atomic owner redemption with rolling five failures / fifteen minutes.
create or replace function public.redeem_cash_subscription_reference(p_reference text)
returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
declare
  v_code text;
  v_digest text;
  v_reference_id uuid;
  v_request_id uuid;
  v_reference public.cash_subscription_references%rowtype;
  v_request public.subscription_requests%rowtype;
  v_profile public.profiles%rowtype;
  v_failure_count integer;
  v_first_failure timestamptz;
  v_retry_after integer;
  v_activated_at timestamptz;
  v_old_plan text;
  v_old_status text;
  v_message_id uuid;
  v_failure jsonb;
begin
  if auth.uid() is null then raise exception 'Authentification requise.' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('cash-redeem-attempts:' || auth.uid()::text));
  v_code := regexp_replace(coalesce(p_reference, ''), '[[:space:]]+', '', 'g');
  if length(v_code) > 100 then
    return jsonb_build_object('ok', false, 'error_code', 'invalid_format', 'message', 'La référence doit contenir exactement 10 chiffres.');
  end if;
  -- Missing crypto configuration fails before any state change or activation.
  v_digest := public.cash_reference_code_digest(v_code);
  select count(*), min(created_at) into v_failure_count, v_first_failure
  from public.cash_subscription_attempts a
  where a.owner_id = auth.uid() and not a.succeeded and a.created_at > now() - interval '15 minutes';
  if coalesce(v_failure_count, 0) >= 5 then
    v_retry_after := greatest(0, ceil(extract(epoch from (v_first_failure + interval '15 minutes' - now())))::integer);
    return jsonb_build_object('ok', false, 'error_code', 'rate_limited', 'retry_after', v_retry_after,
      'message', 'Trop de tentatives. Réessayez dans ' || v_retry_after || ' secondes.');
  end if;
  if v_code !~ '^[0-9]{10}$' then
    return public.cash_record_attempt(auth.uid(), null, null, v_digest, false, 'invalid_format');
  end if;
  select r.id, r.request_id into v_reference_id, v_request_id
  from public.cash_subscription_references r where r.code_digest = v_digest;
  if not found then
    return public.cash_record_attempt(auth.uid(), null, null, v_digest, false, 'invalid_reference');
  end if;
  -- Do not reveal whether the code belongs to another Owner.
  if not exists (select 1 from public.cash_subscription_references r where r.id = v_reference_id and r.owner_id = auth.uid()) then
    return public.cash_record_attempt(auth.uid(), null, null, v_digest, false, 'invalid_reference');
  end if;

  select * into v_request from public.subscription_requests sr where sr.id = v_request_id for update;
  if not found or v_request.user_id <> auth.uid()
    or (lower(btrim(coalesce(v_request.payment_method, ''))) <> 'cash'
      and lower(btrim(coalesce(v_request.provider, ''))) <> 'cash') then
    return public.cash_record_attempt(auth.uid(), null, null, v_digest, false, 'invalid_reference');
  end if;
  select * into v_reference from public.cash_subscription_references r where r.id = v_reference_id for update;
  if not found or v_reference.code_digest <> v_digest or v_reference.owner_id <> auth.uid()
    or v_reference.request_id <> v_request.id
    or public.cash_request_bound_digest(v_request.id, v_request.user_id, v_code) <> v_reference.request_digest then
    return public.cash_record_attempt(auth.uid(), null, null, v_digest, false, 'invalid_reference');
  end if;
  select * into v_profile from public.profiles p where p.id = auth.uid() for update;
  if not found or v_profile.role <> 'owner' or v_profile.status <> 'active' then
    return public.cash_record_attempt(auth.uid(), v_request.id, v_reference.id, v_digest, false, 'account_inactive');
  end if;

  if v_reference.used_at is not null then
    if v_request.status = 'approved' and v_reference.revoked_at is null
      and v_request.requested_plan = v_reference.requested_plan and v_request.amount = v_reference.amount
      and v_profile.plan = v_request.requested_plan and v_profile.status = 'active' then
      perform public.cash_record_attempt(auth.uid(), v_request.id, v_reference.id, v_digest, true, 'duplicate');
      return jsonb_build_object('ok', true, 'request_id', v_request.id, 'plan', v_request.requested_plan,
        'activated_at', v_reference.used_at, 'duplicate', true);
    end if;
    return public.cash_record_attempt(auth.uid(), v_request.id, v_reference.id, v_digest, false, 'already_used');
  end if;
  if v_reference.revoked_at is not null then
    return public.cash_record_attempt(auth.uid(), v_request.id, v_reference.id, v_digest, false, 'revoked');
  end if;
  if v_reference.expires_at <= now() or v_reference.expired_at is not null then
    if v_reference.expired_at is null then
      update public.cash_subscription_references set expired_at = now() where id = v_reference.id;
      perform public.cash_write_audit(auth.uid(), 'cash_reference_expired', v_request.id, v_reference.id,
        'Expiration d’un code cash', null, v_reference.amount, null, null);
    end if;
    v_failure := public.cash_record_attempt(auth.uid(), v_request.id, v_reference.id, v_digest, false, 'expired');
    return v_failure;
  end if;
  if v_request.status <> 'pending' then
    return public.cash_record_attempt(auth.uid(), v_request.id, v_reference.id, v_digest, false, 'request_closed');
  end if;
  if v_request.requested_plan <> v_reference.requested_plan or v_request.amount <> v_reference.amount
    or v_reference.amount <> public.cash_plan_amount(v_request.requested_plan) then
    return public.cash_record_attempt(auth.uid(), v_request.id, v_reference.id, v_digest, false, 'mismatch');
  end if;

  v_activated_at := now();
  v_old_plan := v_profile.plan;
  v_old_status := v_profile.status;
  perform public.cash_record_attempt(auth.uid(), v_request.id, v_reference.id, v_digest, true, 'activated');
  update public.cash_subscription_references set used_at = v_activated_at where id = v_reference.id;
  perform set_config('lavepro.cash_activation_authorized', 'on', true);
  perform set_config('lavepro.cash_activation_request', v_request.id::text, true);
  update public.subscription_requests
  set status = 'approved', reviewed_at = coalesce(reviewed_at, v_activated_at), updated_at = v_activated_at
  where id = v_request.id returning * into v_request;
  update public.profiles set plan = v_request.requested_plan, status = 'active'
  where id = auth.uid() returning * into v_profile;
  perform set_config('lavepro.cash_activation_authorized', 'off', true);
  perform set_config('lavepro.cash_activation_request', '', true);

  perform public.cash_write_audit(
    auth.uid(), 'cash_subscription_activated', v_request.id, v_reference.id,
    'Abonnement cash activé après consommation du code', null, v_reference.amount,
    jsonb_build_object('plan', v_old_plan, 'status', v_old_status, 'issued_by', v_reference.issued_by),
    jsonb_build_object('plan', v_profile.plan, 'status', v_profile.status)
  );
  v_message_id := public.cash_subscription_message(
    v_request.id, v_request.user_id, 'cash_activated', 'Souscription activée',
    'Votre souscription ' || v_request.requested_plan || ' est maintenant active. Demande ID: ' || v_request.id::text,
    jsonb_build_object('request_id', v_request.id, 'reference_id', v_reference.id, 'plan', v_request.requested_plan, 'activated_at', v_activated_at)
  );
  perform public.cash_subscription_notification(
    v_request.user_id, 'Souscription activée', 'Votre souscription ' || v_request.requested_plan || ' est maintenant active.',
    'subscription_activated', jsonb_build_object('message_id', v_message_id, 'request_id', v_request.id, 'reference_id', v_reference.id)
  );
  return jsonb_build_object('ok', true, 'request_id', v_request.id, 'plan', v_request.requested_plan,
    'activated_at', v_activated_at, 'duplicate', false);
end;
$func$;

-- Metadata-only admin list; no code, digest or ciphertext leaves SQL.
create or replace function public.list_cash_subscription_references()
returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
declare v_rows jsonb;
begin
  if auth.uid() is null or not public.is_super_admin() then raise exception 'Réservé au webmaster.' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'request_id', r.request_id, 'owner_id', r.owner_id,
    'requested_plan', r.requested_plan, 'amount', r.amount, 'issued_by', r.issued_by,
    'issued_at', r.issued_at, 'expires_at', r.expires_at, 'used_at', r.used_at, 'revoked_at', r.revoked_at,
    'expired_at', r.expired_at, 'delivery_status', r.delivery_status, 'transmitted_at', r.transmitted_at,
    'transmission_channel', r.transmission_channel, 'transmitted_by', r.transmitted_by
  ) order by r.issued_at desc, r.id desc), '[]'::jsonb)
  into v_rows from public.cash_subscription_references r;
  return jsonb_build_object('references', v_rows);
end;
$func$;

-- Time-based expiration is persisted as well as checked during redemption.
-- The optional cron registration is skipped when pg_cron is unavailable; the
-- function can then be invoked by the existing scheduler or a manual job.
create or replace function public.expire_cash_subscription_references()
returns integer language plpgsql security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
declare
  v_reference record;
  v_count integer := 0;
begin
  for v_reference in
    select id, request_id, owner_id, issued_by, amount
    from public.cash_subscription_references
    where used_at is null and revoked_at is null and expired_at is null and expires_at <= now()
    order by expires_at, id for update
  loop
    update public.cash_subscription_references
    set expired_at = now(), delivery_status = 'not_transmitted'
    where id = v_reference.id;
    perform public.cash_write_audit(
      coalesce(v_reference.issued_by, v_reference.owner_id), 'cash_reference_expired',
      v_reference.request_id, v_reference.id, 'Expiration planifiée d’un code cash',
      null, v_reference.amount, null, null
    );
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$func$;
revoke all on function public.expire_cash_subscription_references() from public, anon, authenticated;
grant execute on function public.expire_cash_subscription_references() to service_role;

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron')
    and exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'cron' and p.proname = 'schedule') then
    if not exists (select 1 from cron.job where jobname = 'cash_reference_expiration') then
      perform cron.schedule('cash_reference_expiration', '*/5 * * * *', 'select public.expire_cash_subscription_references();');
    end if;
  end if;
exception when others then
  raise warning 'pg_cron indisponible ; planifiez public.expire_cash_subscription_references() manuellement.';
end;
$$;

-- RLS and grants: protected tables are never directly readable by browsers.
alter table public.cash_subscription_references enable row level security;
alter table public.cash_subscription_attempts enable row level security;
alter table public.cash_subscription_transmissions enable row level security;
alter table public.subscription_admin_messages enable row level security;
drop policy if exists cash_references_select_super_admin on public.cash_subscription_references;
drop policy if exists cash_references_service_role on public.cash_subscription_references;
drop policy if exists subscription_messages_select_recipient on public.subscription_admin_messages;
drop policy if exists subscription_messages_service_role on public.subscription_admin_messages;
-- Security-definer role check avoids recursive RLS on profiles while ensuring
-- that only the Owner recipient or an active Webmaster can read a message.
create or replace function public.is_subscription_message_recipient(p_owner_id uuid)
returns boolean language sql stable security definer
set search_path = public, extensions, pg_catalog, pg_temp as $func$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and (
        (p.role = 'super_admin' and p.status = 'active')
        or (p.role = 'owner' and p.id = p_owner_id)
      )
  );
$func$;
revoke all on function public.is_subscription_message_recipient(uuid) from public, anon;
grant execute on function public.is_subscription_message_recipient(uuid) to authenticated, service_role;
create policy cash_references_service_role on public.cash_subscription_references for all to service_role using (true) with check (true);
create policy subscription_messages_select_recipient on public.subscription_admin_messages for select to authenticated
  using (public.is_subscription_message_recipient(owner_id));
create policy subscription_messages_service_role on public.subscription_admin_messages for all to service_role using (true) with check (true);
revoke all on public.cash_subscription_references from public, anon, authenticated;
revoke all on public.cash_subscription_attempts from public, anon, authenticated;
revoke all on public.cash_subscription_transmissions from public, anon, authenticated;
revoke all on public.subscription_admin_messages from public, anon, authenticated;
grant all on public.cash_subscription_references to service_role;
grant all on public.cash_subscription_attempts to service_role;
grant all on public.cash_subscription_transmissions to service_role;
grant select on public.subscription_admin_messages to authenticated;
grant all on public.subscription_admin_messages to service_role;

-- Preserve non-cash policies while closing direct cash writes.
drop policy if exists sub_requests_update_admin on public.subscription_requests;
create policy sub_requests_update_admin on public.subscription_requests for update to authenticated using (
  public.is_super_admin() and lower(btrim(coalesce(payment_method, ''))) <> 'cash'
    and lower(btrim(coalesce(provider, ''))) <> 'cash'
) with check (
  public.is_super_admin() and lower(btrim(coalesce(payment_method, ''))) <> 'cash'
    and lower(btrim(coalesce(provider, ''))) <> 'cash'
);
drop policy if exists sub_requests_delete_owner_or_admin on public.subscription_requests;
create policy sub_requests_delete_owner_or_admin on public.subscription_requests for delete using (
  lower(btrim(coalesce(payment_method, ''))) <> 'cash' and lower(btrim(coalesce(provider, ''))) <> 'cash'
    and (user_id = auth.uid() or public.is_super_admin())
);
drop policy if exists sub_requests_insert_owner on public.subscription_requests;
create policy sub_requests_insert_owner on public.subscription_requests for insert to authenticated with check (
  user_id = auth.uid() and status = 'pending' and (
    (lower(btrim(coalesce(payment_method, ''))) <> 'cash' and lower(btrim(coalesce(provider, ''))) <> 'cash')
    or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'owner')
  )
);

drop policy if exists audit_entries_cash_network_read on public.audit_entries;
create policy audit_entries_cash_network_read on public.audit_entries for select to authenticated using (
  station_id is null and (actor_id = auth.uid() or public.is_super_admin())
);
revoke all on public.audit_entries from public, anon, authenticated;
grant select, insert on public.audit_entries to authenticated;
grant all on public.audit_entries to service_role;
revoke update, delete on public.audit_entries from public, anon, authenticated;

-- Private crypto/audit helpers are not executable by API roles.
revoke all on function public.cash_reference_secret_or_null() from public, anon, authenticated, service_role;
revoke all on function public.cash_reference_server_secret() from public, anon, authenticated, service_role;
revoke all on function public.cash_reference_ttl_seconds() from public, anon, authenticated, service_role;
revoke all on function public.cash_reference_code_digest(text) from public, anon, authenticated, service_role;
revoke all on function public.cash_request_bound_digest(uuid, uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.cash_reference_encrypt(text) from public, anon, authenticated, service_role;
revoke all on function public.cash_reference_decrypt(text) from public, anon, authenticated, service_role;
revoke all on function public.generate_cash_reference() from public, anon, authenticated, service_role;
revoke all on function public.cash_write_audit(uuid, text, uuid, uuid, text, text, integer, jsonb, jsonb, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.cash_record_attempt(uuid, uuid, uuid, text, boolean, text)
  from public, anon, authenticated, service_role;
revoke all on function public.issue_cash_subscription_reference_secure(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.confirm_cash_payment_and_issue(uuid, text, boolean) from public, anon, authenticated, service_role;
revoke all on function public.issue_cash_subscription_reference(uuid, text) from public, anon, authenticated, service_role;

-- Clear-code operation and provider writer: server function only.
revoke all on function public.cash_reference_server_operation(uuid, text, uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function public.cash_reference_server_operation(uuid, text, uuid, boolean) to service_role;
revoke all on function public.cash_record_transmission_internal(uuid, text, uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.cash_record_transmission_internal(uuid, text, uuid, text, text) to service_role;
revoke all on function public.record_cash_reference_provider_transmission(uuid, text, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.record_cash_reference_provider_transmission(uuid, text, uuid, text) to service_role;

revoke all on function public.request_cash_subscription(text, text) from public, anon, authenticated;
revoke all on function public.revoke_cash_subscription_reference(uuid) from public, anon, authenticated;
revoke all on function public.reject_cash_subscription_request(uuid, text) from public, anon, authenticated;
revoke all on function public.redeem_cash_subscription_reference(text) from public, anon, authenticated;
revoke all on function public.list_cash_subscription_references() from public, anon, authenticated;

grant execute on function public.request_cash_subscription(text, text) to authenticated, service_role;
grant execute on function public.revoke_cash_subscription_reference(uuid) to authenticated, service_role;
grant execute on function public.reject_cash_subscription_request(uuid, text) to authenticated, service_role;
grant execute on function public.redeem_cash_subscription_reference(text) to authenticated, service_role;
grant execute on function public.list_cash_subscription_references() to authenticated, service_role;

-- Only sanitized events are published; protected reference rows are not.
do $$
declare v_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array array['subscription_requests', 'subscription_admin_messages', 'notifications', 'audit_entries'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_table) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end loop;
  end if;
end;
$$;

commit;
