-- Fix ON DELETE SET NULL cascades when deleting users from auth.users (or stations/tickets).
-- Keeps audit logs, cash movements, payments, Z-closures, and accepted invites strictly
-- immutable while allowing the database to clear nullable FK references ONLY after the
-- referenced parent row has actually been deleted and no other field changes.

-- 1. public.audit_entries: allow ON DELETE SET NULL for station_id, ticket_id, actor_id
create or replace function public.prevent_audit_log_mutation()
returns trigger
language plpgsql
set search_path = public, pg_catalog, pg_temp
as $$
begin
  if tg_op = 'UPDATE' then
    if (
        new.station_id is not distinct from old.station_id
        or (
          old.station_id is not null
          and new.station_id is null
          and not exists (select 1 from public.stations where id = old.station_id)
        )
      )
      and (
        new.ticket_id is not distinct from old.ticket_id
        or (
          old.ticket_id is not null
          and new.ticket_id is null
          and not exists (select 1 from public.wash_tickets where id = old.ticket_id)
        )
      )
      and (
        new.actor_id is not distinct from old.actor_id
        or (
          old.actor_id is not null
          and new.actor_id is null
          and not exists (select 1 from public.profiles where id = old.actor_id)
        )
      )
      and (
        (old.station_id is not null and new.station_id is null)
        or (old.ticket_id is not null and new.ticket_id is null)
        or (old.actor_id is not null and new.actor_id is null)
      )
      and (to_jsonb(new) - array['station_id', 'ticket_id', 'actor_id'])
        = (to_jsonb(old) - array['station_id', 'ticket_id', 'actor_id']) then
      return new;
    end if;
  end if;
  raise exception 'Les entrées du journal d’audit sont immuables.';
  return null;
end;
$$;

-- 2. public.cash_movements: allow ON DELETE SET NULL for actor_id
create or replace function public.prevent_cash_movement_mutation()
returns trigger
language plpgsql
set search_path = public, pg_catalog, pg_temp
as $$
begin
  if tg_op = 'UPDATE'
    and old.actor_id is not null
    and new.actor_id is null
    and not exists (select 1 from public.profiles where id = old.actor_id)
    and (to_jsonb(new) - 'actor_id') = (to_jsonb(old) - 'actor_id') then
    return new;
  end if;
  raise exception 'Les mouvements de caisse sont append-only et immuables.';
  return null;
end;
$$;

-- 3. public.payments: allow ON DELETE SET NULL for recorded_by
create or replace function public.protect_payment_record()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Les paiements sont immuables et ne peuvent pas être supprimés.';
  end if;

  if tg_op = 'UPDATE' then
    if old.recorded_by is not null
      and new.recorded_by is null
      and not exists (select 1 from public.profiles where id = old.recorded_by)
      and (to_jsonb(new) - 'recorded_by') = (to_jsonb(old) - 'recorded_by') then
      return new;
    end if;

    if old.status = 'refunded' then
      raise exception 'Un paiement remboursé est définitivement immuable.';
    end if;
    if old.status = 'confirmed' then
      if current_setting('lavepro.allow_payment_refund', true) = 'on'
         and new.status = 'refunded'
         and new.amount = old.amount
         and new.ticket_id = old.ticket_id
         and new.station_id = old.station_id
         and new.payment_method = old.payment_method then
        new.updated_at := now();
        return new;
      end if;
      raise exception 'Un paiement confirmé ne peut pas être modifié arbitrairement.';
    end if;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

-- 4. public.cash_sessions: allow ON DELETE SET NULL for locked_by on closed/locked Z-closures
create or replace function public.p1_cash_closure_guard()
returns trigger
language plpgsql
set search_path = public, pg_catalog, pg_temp
as $$
begin
  if tg_op = 'UPDATE' and (old.status = 'closed' or old.locked) then
    if old.locked_by is not null
      and new.locked_by is null
      and not exists (select 1 from public.profiles where id = old.locked_by)
      and (to_jsonb(new) - 'locked_by') = (to_jsonb(old) - 'locked_by') then
      return new;
    end if;
    raise exception 'Une clôture Z verrouillée est immuable.';
  end if;
  return new;
end;
$$;

-- 5. public.manager_invites: allow ON DELETE SET NULL for accepted_by on accepted invites
create or replace function public.p1_prepare_manager_invite()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_catalog, pg_temp
as $$
begin
  if tg_op = 'UPDATE'
    and old.status = 'accepted'
    and old.accepted_by is not null
    and new.accepted_by is null
    and not exists (select 1 from public.profiles where id = old.accepted_by)
    and (to_jsonb(new) - 'accepted_by') = (to_jsonb(old) - 'accepted_by') then
    return new;
  end if;

  if new.token_hash is null and new.invite_token is not null then
    new.token_hash := encode(extensions.digest(new.invite_token, 'sha256'), 'hex');
  end if;
  new.expires_at := coalesce(new.expires_at, now() + interval '7 days');
  if tg_op = 'UPDATE' then
    if old.status = 'accepted' then
      raise exception 'Une invitation acceptée est immuable.';
    end if;
    if auth.uid() is not null and not public.is_super_admin()
      and (new.invite_token is distinct from old.invite_token
        or new.token_hash is distinct from old.token_hash
        or new.station_id is distinct from old.station_id
        or new.owner_id is distinct from old.owner_id
        or new.created_at is distinct from old.created_at) then
      raise exception 'Les champs sécurisés d’une invitation sont immuables.';
    end if;
  end if;
  if new.status = 'accepted' then
    new.accepted_at := coalesce(new.accepted_at, now());
    new.accepted_by := coalesce(new.accepted_by, auth.uid());
  else
    new.accepted_at := null;
    new.accepted_by := null;
  end if;
  return new;
end;
$$;
