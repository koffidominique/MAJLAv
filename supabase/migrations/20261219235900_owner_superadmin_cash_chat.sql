-- Owner ↔ super admin chat for cash subscription requests.
-- Apply after 20261219230000_cash_reference_security.sql. The chat reuses the
-- existing support_tickets/support_messages tables. Its initial message never
-- stores a clear activation code, payment reference, phone number or other secret.

alter table public.support_tickets
  add column if not exists subscription_request_id uuid
  references public.subscription_requests(id) on delete cascade;
alter table public.support_tickets add column if not exists local_id text;
alter table public.support_messages add column if not exists local_id text;
alter table public.support_tickets add column if not exists updated_at timestamptz not null default now();
alter table public.support_messages add column if not exists updated_at timestamptz not null default now();

create unique index if not exists idx_support_tickets_subscription_request
  on public.support_tickets(subscription_request_id)
  where subscription_request_id is not null;
create unique index if not exists idx_support_tickets_local_id
  on public.support_tickets(local_id);
create unique index if not exists idx_support_messages_local_id
  on public.support_messages(local_id);

-- Internal, idempotent chat factory. It is called by the request trigger, not
-- exposed as a browser RPC. The deterministic local IDs make retries safe.
create or replace function public.create_owner_superadmin_cash_chat(p_request_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, extensions, pg_catalog, pg_temp
as $$
declare
  v_request public.subscription_requests%rowtype;
  v_profile public.profiles%rowtype;
  v_ticket_id uuid;
  v_safe_name text;
  v_subject text;
  v_body text;
begin
  select * into v_request from public.subscription_requests where id = p_request_id;
  if not found then
    raise exception 'Demande cash introuvable.';
  end if;
  if v_request.payment_method <> 'cash' and coalesce(v_request.provider, '') <> 'cash' then
    raise exception 'Ce chat est réservé aux demandes cash.';
  end if;

  select * into v_profile from public.profiles where id = v_request.user_id;
  if not found then
    raise exception 'Profil owner introuvable pour la demande.';
  end if;

  -- Keep the initial chat message free of contact details and codes even if a
  -- legacy profile contains an unusual name.
  v_safe_name := left(regexp_replace(coalesce(v_profile.full_name, 'Owner'), '[0-9]+', '[masqué]', 'g'), 80);
  v_subject := left('Souscription espèces — ' || v_safe_name, 160);
  v_body := left(
    'Bonjour ' || v_safe_name || ', votre demande d’abonnement en espèces est enregistrée. '
    || 'Validation par le super admin. Ce chat privé relie owner et super admin ; '
    || 'aucun code de validation n’y est stocké. Merci de répondre ici.',
    1900
  );

  select id into v_ticket_id
  from public.support_tickets
  where subscription_request_id = p_request_id
  limit 1;

  if v_ticket_id is null then
    insert into public.support_tickets (
      user_id, subject, priority, status, local_id, subscription_request_id
    ) values (
      v_request.user_id, v_subject, 'normal', 'open',
      'cash-chat-' || p_request_id::text, p_request_id
    )
    on conflict do nothing
    returning id into v_ticket_id;

    if v_ticket_id is null then
      select id into v_ticket_id
      from public.support_tickets
      where subscription_request_id = p_request_id
      limit 1;
    end if;
  end if;

  if v_ticket_id is null then
    raise exception 'Le chat owner/super admin n’a pas pu être créé.';
  end if;

  insert into public.support_messages (ticket_id, sender_id, body, local_id)
  values (
    v_ticket_id, v_request.user_id, v_body,
    'cash-chat-message-' || p_request_id::text
  )
  on conflict do nothing;

  return v_ticket_id;
end;
$$;

revoke all on function public.create_owner_superadmin_cash_chat(uuid)
  from public, anon, authenticated;
grant execute on function public.create_owner_superadmin_cash_chat(uuid) to service_role;

-- Replace the legacy request-message trigger. The durable workflow message is
-- retained for compatibility, but it now contains only safe metadata. The
-- actual conversation is the personalized support chat created above.
create or replace function public.p_cash_subscription_request_message()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_catalog, pg_temp
as $$
declare
  v_profile public.profiles%rowtype;
  v_admin_id uuid;
  v_message_id uuid;
  v_ticket_id uuid;
begin
  if new.payment_method <> 'cash' and coalesce(new.provider, '') <> 'cash' then
    return new;
  end if;

  select * into v_profile from public.profiles where id = new.user_id;
  if not found then
    raise exception 'Profil owner introuvable pour la demande.';
  end if;

  v_ticket_id := public.create_owner_superadmin_cash_chat(new.id);
  v_message_id := public.cash_subscription_message(
    new.id,
    new.user_id,
    'cash_subscription_request',
    'Nouvelle demande d’abonnement en espèces',
    'Demande cash enregistrée. Le chat privé Owner ↔ Super admin est disponible dans Support.',
    jsonb_build_object(
      'request_id', new.id,
      'ticket_id', v_ticket_id,
      'requested_plan', new.requested_plan,
      'payment_method', 'cash'
    )
  );

  for v_admin_id in select p.id from public.profiles p where p.role = 'super_admin' loop
    perform public.cash_subscription_notification(
      v_admin_id,
      'Nouvelle demande cash',
      'Le chat privé Owner ↔ Super admin est disponible dans Support.',
      'subscription_request',
      jsonb_build_object(
        'message_id', v_message_id,
        'request_id', new.id,
        'owner_id', new.user_id,
        'ticket_id', v_ticket_id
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

-- Support messages are free-text, so add the same fail-closed protection used
-- by the cash workflow. Normalize common separators before detection so a code
-- written as "0482 917365" or "0482-917365" cannot bypass the guard. Tracking
-- identifiers are masked first; explicitly labelled phone numbers remain allowed.
create or replace function public.cash_support_text_has_sensitive_code(p_text text)
returns boolean
language plpgsql
immutable
security definer
set search_path = public, extensions, pg_catalog, pg_temp
as $$
declare
  v_text text := coalesce(p_text, '');
begin
  v_text := regexp_replace(
    v_text,
    '(^|[^0-9A-Za-z])CSH-[0-9A-Fa-f]{32}([^0-9A-Za-z]|$)',
    '\1[identifiant]\2',
    'gi'
  );
  v_text := regexp_replace(
    v_text,
    '(^|[^0-9A-Za-z])[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}([^0-9A-Za-z]|$)',
    '\1[identifiant]\2',
    'gi'
  );
  v_text := regexp_replace(v_text, '([0-9])[[:space:]./-]+', '\1', 'g');
  return public.cash_text_has_sensitive_code(v_text, true);
end;
$$;

revoke all on function public.cash_support_text_has_sensitive_code(text)
  from public, anon, authenticated;

-- Support messages are free-text, so add the same fail-closed protection used
-- by the cash workflow. Sender identity is also bound to the authenticated user
-- whenever a user JWT is present.
create or replace function public.p_support_message_cash_guard()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_catalog, pg_temp
as $$
begin
  if tg_op = 'UPDATE'
    and new.ticket_id is not distinct from old.ticket_id
    and new.sender_id is not distinct from old.sender_id
    and new.body is not distinct from old.body
    and new.created_at is not distinct from old.created_at then
    return new;
  end if;
  if auth.uid() is not null and new.sender_id is distinct from auth.uid() then
    raise exception 'Le expéditeur du message doit être le compte connecté.';
  end if;
  if public.cash_support_text_has_sensitive_code(new.body) then
    raise exception 'Un code de validation ne peut pas être stocké dans un message.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_support_message_cash_guard on public.support_messages;
create trigger trg_support_message_cash_guard
  before insert or update on public.support_messages
  for each row execute function public.p_support_message_cash_guard();

-- A cash conversation is deliberately narrower than generic team support.
-- Related managers/cashiers must not inherit access to a private Owner ↔
-- Super admin thread. The request ownership check also prevents an owner from
-- linking a ticket to somebody else's cash request.
create or replace function public.can_access_cash_support_ticket(
  ticket_user_id uuid,
  ticket_request_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, extensions, pg_catalog, pg_temp
as $$
  select exists (
    select 1 from public.profiles current_profile
    where current_profile.id = auth.uid()
      and current_profile.status = 'active'
      and (
        current_profile.role = 'super_admin'
        or (current_profile.id = ticket_user_id and current_profile.role = 'owner')
      )
      and exists (
        select 1 from public.subscription_requests request
        where request.id = ticket_request_id
          and request.user_id = ticket_user_id
          and (request.payment_method = 'cash' or coalesce(request.provider, '') = 'cash')
      )
  );
$$;

-- Keep the original policy for ordinary support tickets, but exclude cash
-- threads from its team-wide ALL policy. Cash threads get command-specific
-- policies below so the owner cannot rewrite or delete the conversation.
drop policy if exists "support_tickets_access" on public.support_tickets;
create policy "support_tickets_access" on public.support_tickets
  for all
  using (
    subscription_request_id is null
    and public.can_access_support_ticket(user_id)
  )
  with check (
    subscription_request_id is null
    and public.can_access_support_ticket(user_id)
  );

drop policy if exists "support_tickets_cash_select" on public.support_tickets;
create policy "support_tickets_cash_select" on public.support_tickets
  for select
  using (
    subscription_request_id is not null
    and public.can_access_cash_support_ticket(user_id, subscription_request_id)
  );

drop policy if exists "support_tickets_cash_update" on public.support_tickets;
create policy "support_tickets_cash_update" on public.support_tickets
  for update
  using (
    subscription_request_id is not null
    and public.is_super_admin()
    and public.can_access_cash_support_ticket(user_id, subscription_request_id)
  )
  with check (
    subscription_request_id is not null
    and public.is_super_admin()
    and public.can_access_cash_support_ticket(user_id, subscription_request_id)
  );

-- Ownership and the request link are immutable after the server-side factory
-- creates the chat. A super admin may change status, not reassign the thread.
create or replace function public.p_support_ticket_cash_guard()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_catalog, pg_temp
as $$
begin
  if tg_op = 'UPDATE'
    and (old.subscription_request_id is not null or new.subscription_request_id is not null)
    and (
      old.user_id is distinct from new.user_id
      or old.subscription_request_id is distinct from new.subscription_request_id
    ) then
    raise exception 'Le owner et la demande liés à un chat cash sont immuables.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_support_ticket_cash_guard on public.support_tickets;
create trigger trg_support_ticket_cash_guard
  before update on public.support_tickets
  for each row execute function public.p_support_ticket_cash_guard();

-- The subject is also free text and must not become a side channel for a code.
create or replace function public.p_support_ticket_content_guard()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_catalog, pg_temp
as $$
begin
  if public.cash_support_text_has_sensitive_code(new.subject) then
    raise exception 'Un code de validation ne peut pas être stocké dans un sujet de ticket.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_support_ticket_content_guard on public.support_tickets;
create trigger trg_support_ticket_content_guard
  before insert or update on public.support_tickets
  for each row execute function public.p_support_ticket_content_guard();

drop policy if exists "support_messages_access" on public.support_messages;
create policy "support_messages_access" on public.support_messages
  for all
  using (
    exists (
      select 1 from public.support_tickets t
      where t.id = support_messages.ticket_id
        and t.subscription_request_id is null
        and public.can_access_support_ticket(t.user_id)
    )
  )
  with check (
    exists (
      select 1 from public.support_tickets t
      where t.id = support_messages.ticket_id
        and t.subscription_request_id is null
        and public.can_access_support_ticket(t.user_id)
    )
  );

drop policy if exists "support_messages_cash_select" on public.support_messages;
create policy "support_messages_cash_select" on public.support_messages
  for select
  using (
    exists (
      select 1 from public.support_tickets t
      where t.id = support_messages.ticket_id
        and t.subscription_request_id is not null
        and public.can_access_cash_support_ticket(t.user_id, t.subscription_request_id)
    )
  );

-- Only the authenticated owner or super admin can append to a cash thread.
-- There is intentionally no cash UPDATE/DELETE policy: the conversation is an
-- auditable support exchange, not a generic editable ticket.
drop policy if exists "support_messages_cash_insert" on public.support_messages;
create policy "support_messages_cash_insert" on public.support_messages
  for insert
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.support_tickets t
      where t.id = support_messages.ticket_id
        and t.subscription_request_id is not null
        and public.can_access_cash_support_ticket(t.user_id, t.subscription_request_id)
    )
  );

-- Backfill only the new, safe chat representation. Existing cash requests are
-- rare during this rollout, but this makes retries and duplicate RPC responses
-- safe even when the request predates the chat trigger.
do $$
declare
  v_request_id uuid;
begin
  for v_request_id in
    select id from public.subscription_requests
    where payment_method = 'cash' or coalesce(provider, '') = 'cash'
    order by created_at, id
  loop
    perform public.create_owner_superadmin_cash_chat(v_request_id);
  end loop;
end;
$$;
