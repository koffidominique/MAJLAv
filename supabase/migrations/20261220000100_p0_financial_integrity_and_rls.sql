-- =========================================================================
-- LavePro CI — Phase 1, 3, 4 & 5 : Intégrité financière, isolation RLS
-- multi-stations, ledger paiements/caisse/commissions, protection de l'essai,
-- RPC atomiques et index de performance.
--
-- Migration strictement additive et idempotente. Ne supprime aucune donnée.
-- À tester localement via PGlite avant application contrôlée en production.
-- =========================================================================

-- ---------------------------------------------------------------------------
-- 1. Helper interne d'appartenance multi-stations & protection de l'essai
-- ---------------------------------------------------------------------------

create table if not exists public.station_memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  station_id uuid not null references public.stations(id) on delete cascade,
  role text not null check (role in ('manager', 'cashier')),
  created_at timestamptz not null default now(),
  unique (user_id, station_id)
);

create index if not exists idx_station_memberships_user
  on public.station_memberships(user_id, station_id);
create index if not exists idx_station_memberships_station
  on public.station_memberships(station_id, user_id);

alter table public.station_memberships enable row level security;

-- Backfill non destructif à partir des invitations déjà acceptées.
insert into public.station_memberships (user_id, station_id, role)
select mi.accepted_by, mi.station_id, mi.role
from public.manager_invites mi
where mi.status = 'accepted'
  and mi.accepted_by is not null
  and mi.role in ('manager', 'cashier')
on conflict (user_id, station_id) do nothing;

-- Isolation stricte : un manager/caissier affecté à une ou plusieurs stations
-- ne peut accéder qu'à ses stations affectées. Si un owner possède plusieurs
-- stations, l'affectation explicite est obligatoire (fail-closed).
create or replace function public.can_access_station(p_station_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_station_id is not null and auth.uid() is not null and exists (
    select 1
    from public.stations s
    where s.id = p_station_id
      and (
        s.owner_id = auth.uid()
        or public.is_super_admin()
        or exists (
          select 1
          from public.profiles p
          where p.id = auth.uid()
            and p.owner_id = s.owner_id
            and p.role in ('manager', 'cashier')
            and (
              exists (
                select 1 from public.station_memberships sm
                where sm.user_id = p.id and sm.station_id = s.id
              )
              or (
                not exists (
                  select 1 from public.station_memberships sm_any
                  where sm_any.user_id = p.id
                )
                and (
                  select count(*) from public.stations os where os.owner_id = s.owner_id
                ) <= 1
              )
            )
        )
      )
  );
$$;

-- RLS sur station_memberships
drop policy if exists "station_memberships_select" on public.station_memberships;
create policy "station_memberships_select" on public.station_memberships
  for select using (
    user_id = auth.uid()
    or public.is_station_owner(station_id)
    or public.is_super_admin()
  );

drop policy if exists "station_memberships_insert_owner" on public.station_memberships;
create policy "station_memberships_insert_owner" on public.station_memberships
  for insert with check (
    public.is_station_owner(station_id) or public.is_super_admin()
  );

drop policy if exists "station_memberships_update_owner" on public.station_memberships;
create policy "station_memberships_update_owner" on public.station_memberships
  for update using (
    public.is_station_owner(station_id) or public.is_super_admin()
  )
  with check (
    public.is_station_owner(station_id) or public.is_super_admin()
  );

drop policy if exists "station_memberships_delete_owner" on public.station_memberships;
create policy "station_memberships_delete_owner" on public.station_memberships
  for delete using (
    public.is_station_owner(station_id) or public.is_super_admin()
  );

revoke all on public.station_memberships from public, anon;
grant select, insert, update, delete on public.station_memberships to authenticated;
grant all on public.station_memberships to service_role;

-- Protection de la période d'essai et des champs sensibles dans profiles.
create or replace function public.protect_profile_security_fields()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null
     and current_setting('lavepro.accept_invite', true) is distinct from 'on'
     and not public.is_super_admin()
     and (
       new.role is distinct from old.role
       or new.owner_id is distinct from old.owner_id
       or new.permissions is distinct from old.permissions
       or new.plan is distinct from old.plan
       or new.status is distinct from old.status
       or new.trial_starts_at is distinct from old.trial_starts_at
       or new.trial_ends_at is distinct from old.trial_ends_at
     ) then
    raise exception 'Les rôles, plans, périodes d’essai et permissions sont protégés côté serveur.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_security on public.profiles;
drop trigger if exists trg_protect_profile on public.profiles;
create trigger trg_protect_profile_security
  before update on public.profiles
  for each row execute function public.protect_profile_security_fields();

-- Vérifie côté serveur qu'une station n'a pas un essai expiré / compte suspendu.
create or replace function public.assert_station_writable(p_station_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner public.profiles%rowtype;
begin
  select p.* into v_owner
  from public.stations s
  join public.profiles p on p.id = s.owner_id
  where s.id = p_station_id;

  if not found then
    raise exception 'Station introuvable.' using errcode = 'P0002';
  end if;

  if v_owner.status = 'suspended' then
    raise exception 'Compte suspendu : les nouvelles opérations sont bloquées.'
      using errcode = '42501';
  end if;

  if v_owner.status = 'expired'
     or (v_owner.plan = 'free_trial' and v_owner.trial_ends_at is not null and v_owner.trial_ends_at < now()) then
    raise exception 'Essai gratuit expiré : souscrivez à Starter ou Professionnel pour créer de nouvelles opérations.'
      using errcode = '42501';
  end if;
end;
$$;

-- Resserrer accept_manager_invite pour créer aussi l'affectation station explicite.
create or replace function public.accept_manager_invite(p_token text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  invitation public.manager_invites%rowtype;
  recipient_email text;
begin
  if auth.uid() is null then
    raise exception 'Connexion requise.' using errcode = '42501';
  end if;
  if p_token is null or trim(p_token) = '' then
    raise exception 'Jeton requis.';
  end if;

  select * into invitation
  from public.manager_invites
  where status = 'pending'
    and (invite_token = p_token
      or token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex'))
  order by created_at desc
  limit 1
  for update;
  if not found then
    raise exception 'Invitation invalide ou déjà utilisée.';
  end if;
  if invitation.expires_at <= now() then
    raise exception 'Cette invitation a expiré.';
  end if;

  select email into recipient_email from public.profiles where id = auth.uid();
  if recipient_email is null or lower(recipient_email) <> lower(invitation.email) then
    raise exception 'Cette invitation est réservée à une autre adresse email.';
  end if;

  perform set_config('lavepro.accept_invite', 'on', true);
  update public.profiles
  set role = invitation.role,
      owner_id = invitation.owner_id,
      permissions = invitation.permissions,
      status = 'active',
      onboarding_completed = true
  where id = auth.uid();
  perform set_config('lavepro.accept_invite', 'off', true);

  insert into public.station_memberships (user_id, station_id, role)
  values (auth.uid(), invitation.station_id, invitation.role)
  on conflict (user_id, station_id) do update
    set role = excluded.role;

  update public.manager_invites
  set status = 'accepted', accepted_at = now(), accepted_by = auth.uid(), updated_at = now()
  where id = invitation.id;
  return true;
end;
$$;

-- Policies plus strictes sur les tables opérationnelles : un caissier ne peut
-- pas supprimer baies, stocks, clients fidèles ou tâches.
drop policy if exists "bays_access_station" on public.bays;
drop policy if exists "bays_select_station" on public.bays;
drop policy if exists "bays_write_station" on public.bays;
drop policy if exists "bays_update_station" on public.bays;
drop policy if exists "bays_delete_owner" on public.bays;
create policy "bays_select_station" on public.bays
  for select using (public.can_access_station(station_id));
create policy "bays_write_station" on public.bays
  for insert with check (public.is_station_owner(station_id) or public.station_permission(station_id, 'canManageTeam'));
create policy "bays_update_station" on public.bays
  for update using (public.can_access_station(station_id))
  with check (public.can_access_station(station_id));
create policy "bays_delete_owner" on public.bays
  for delete using (public.is_station_owner(station_id));

drop policy if exists "inventory_access_station" on public.inventory_items;
drop policy if exists "inventory_select_station" on public.inventory_items;
drop policy if exists "inventory_insert_station" on public.inventory_items;
drop policy if exists "inventory_update_station" on public.inventory_items;
drop policy if exists "inventory_delete_owner" on public.inventory_items;
create policy "inventory_select_station" on public.inventory_items
  for select using (public.can_access_station(station_id));
create policy "inventory_insert_station" on public.inventory_items
  for insert with check (public.is_station_owner(station_id) or public.station_permission(station_id, 'canViewProfit'));
create policy "inventory_update_station" on public.inventory_items
  for update using (public.can_access_station(station_id))
  with check (public.can_access_station(station_id));
create policy "inventory_delete_owner" on public.inventory_items
  for delete using (public.is_station_owner(station_id) or public.station_permission(station_id, 'canViewProfit'));

drop policy if exists "fleet_clients_access_station" on public.fleet_clients;
drop policy if exists "fleet_clients_select_station" on public.fleet_clients;
drop policy if exists "fleet_clients_insert_station" on public.fleet_clients;
drop policy if exists "fleet_clients_update_station" on public.fleet_clients;
drop policy if exists "fleet_clients_delete_owner" on public.fleet_clients;
create policy "fleet_clients_select_station" on public.fleet_clients
  for select using (public.can_access_station(station_id));
create policy "fleet_clients_insert_station" on public.fleet_clients
  for insert with check (public.can_access_station(station_id));
create policy "fleet_clients_update_station" on public.fleet_clients
  for update using (public.can_access_station(station_id))
  with check (public.can_access_station(station_id));
create policy "fleet_clients_delete_owner" on public.fleet_clients
  for delete using (public.is_station_owner(station_id) or public.station_permission(station_id, 'canDeleteTickets'));

drop policy if exists "daily_tasks_access_station" on public.daily_tasks;
drop policy if exists "daily_tasks_select_station" on public.daily_tasks;
drop policy if exists "daily_tasks_insert_station" on public.daily_tasks;
drop policy if exists "daily_tasks_update_station" on public.daily_tasks;
drop policy if exists "daily_tasks_delete_owner" on public.daily_tasks;
create policy "daily_tasks_select_station" on public.daily_tasks
  for select using (public.can_access_station(station_id));
create policy "daily_tasks_insert_station" on public.daily_tasks
  for insert with check (public.is_station_owner(station_id) or public.station_permission(station_id, 'canManageTeam'));
create policy "daily_tasks_update_station" on public.daily_tasks
  for update using (public.can_access_station(station_id))
  with check (public.can_access_station(station_id));
create policy "daily_tasks_delete_owner" on public.daily_tasks
  for delete using (public.is_station_owner(station_id) or public.station_permission(station_id, 'canManageTeam'));

-- ---------------------------------------------------------------------------
-- 2. Extension des actions d'audit autorisées
-- ---------------------------------------------------------------------------

alter table public.audit_entries drop constraint if exists audit_entries_action_check;
alter table public.audit_entries add constraint audit_entries_action_check check (
  action = any(array[
    'ticket_created', 'ticket_cancelled', 'ticket_status_changed', 'ticket_paid',
    'ticket_price_changed', 'ticket_discount', 'pricing_changed',
    'fleet_invoice_issued', 'fleet_invoice_paid', 'plan_changed',
    'subscription_approved', 'subscription_rejected', 'payment_verified', 'payment_failed',
    'payment_refunded', 'cash_opened', 'cash_closed',
    'commission_calculated', 'commission_reversed',
    'cash_request_pending', 'cash_webmaster_notified', 'cash_payment_confirmed',
    'cash_request_rejected', 'cash_reference_issued', 'cash_reference_revealed',
    'cash_reference_transmitted', 'cash_reference_revoked', 'cash_reference_attempt',
    'cash_reference_failed', 'cash_reference_expired', 'cash_subscription_activated'
  ]::text[])
);

-- ---------------------------------------------------------------------------
-- 3. Tickets de lavage : unicité, date de paiement, idempotence & protection
-- ---------------------------------------------------------------------------

alter table public.wash_tickets add column if not exists paid_at timestamptz;
alter table public.wash_tickets add column if not exists idempotency_key text;
alter table public.wash_tickets add column if not exists original_price integer;
alter table public.wash_tickets add column if not exists discount_amount integer not null default 0;
alter table public.wash_tickets add column if not exists ready_at timestamptz;
alter table public.wash_tickets add column if not exists cancelled_at timestamptz;
alter table public.wash_tickets add column if not exists cancel_reason text;

update public.wash_tickets
set paid_at = coalesce(paid_at, completed_at, created_at)
where paid = true and paid_at is null;

alter table public.wash_tickets drop constraint if exists wash_tickets_discount_check;
alter table public.wash_tickets add constraint wash_tickets_discount_check
  check (coalesce(discount_amount, 0) >= 0 and coalesce(discount_amount, 0) <= price);

create unique index if not exists idx_wash_tickets_idempotency_key
  on public.wash_tickets(idempotency_key)
  where idempotency_key is not null;

-- Ajouter la contrainte d'unicité numéro de ticket par station si aucune donnée
-- historique ne présente de doublon (signalement explicite sinon).
do $$
begin
  if exists (
    select 1
    from public.wash_tickets
    group by station_id, ticket_number
    having count(*) > 1
  ) then
    raise notice 'Doublons détectés sur wash_tickets(station_id, ticket_number) : nettoyez-les avant de créer l’index unique.';
  else
    create unique index if not exists idx_wash_tickets_station_number
      on public.wash_tickets(station_id, ticket_number);
  end if;
end;
$$;

-- Interdire la modification directe (hors RPC) des champs financiers sur un
-- ticket déjà encaissé, terminé ou annulé.
create or replace function public.protect_paid_wash_ticket()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if current_setting('lavepro.financial_rpc', true) = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'DELETE' then
    if old.paid or old.status = 'completed' then
      raise exception 'Impossible de supprimer un ticket déjà encaissé ou terminé.'
        using errcode = '42501';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if old.status = 'cancelled' and new.status is distinct from old.status then
      raise exception 'Un ticket annulé ne peut pas être réactivé.';
    end if;
    if old.paid and (
      new.price is distinct from old.price
      or new.discount_amount is distinct from old.discount_amount
      or new.paid is distinct from old.paid
      or new.payment_method is distinct from old.payment_method
      or new.station_id is distinct from old.station_id
    ) then
      raise exception 'Un ticket déjà encaissé est protégé : utilisez une opération de remboursement ou d’ajustement autorisée.'
        using errcode = '42501';
    end if;
    if old.status = 'completed' and (
      new.price is distinct from old.price
      or new.discount_amount is distinct from old.discount_amount
      or new.status is distinct from old.status
    ) then
      raise exception 'Un ticket terminé ne peut pas être modifié directement.';
    end if;
    if new.paid and not old.paid and auth.uid() is not null then
      new.paid_at := coalesce(new.paid_at, now());
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_paid_ticket on public.wash_tickets;
create trigger trg_protect_paid_ticket
  before update or delete on public.wash_tickets
  for each row execute function public.protect_paid_wash_ticket();

-- ---------------------------------------------------------------------------
-- 4. Table des paiements (immuable une fois confirmé)
-- ---------------------------------------------------------------------------

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.wash_tickets(id) on delete restrict,
  station_id uuid not null references public.stations(id) on delete restrict,
  amount integer not null check (amount > 0),
  payment_method text not null check (payment_method in ('cash', 'wave', 'orange_money', 'mtn_momo', 'moov_money')),
  status text not null check (status in ('pending', 'confirmed', 'failed', 'cancelled', 'refunded')),
  external_reference text,
  idempotency_key text unique,
  recorded_by uuid references public.profiles(id) on delete set null,
  confirmed_at timestamptz,
  refunded_at timestamptz,
  refund_reason text,
  parent_payment_id uuid references public.payments(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_payments_ticket on public.payments(ticket_id);
create index if not exists idx_payments_station_created on public.payments(station_id, created_at desc);

create or replace function public.protect_payment_record()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Les paiements sont immuables et ne peuvent pas être supprimés.';
  end if;

  if tg_op = 'UPDATE' then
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

drop trigger if exists trg_protect_payment_record on public.payments;
create trigger trg_protect_payment_record
  before update or delete on public.payments
  for each row execute function public.protect_payment_record();

alter table public.payments enable row level security;
drop policy if exists "payments_select_station" on public.payments;
create policy "payments_select_station" on public.payments
  for select using (public.can_access_station(station_id));

revoke all on public.payments from public, anon;
revoke insert, update, delete on public.payments from authenticated;
grant select on public.payments to authenticated;
grant all on public.payments to service_role;

-- ---------------------------------------------------------------------------
-- 5. Caisse : unicité de session ouverte + journal append-only cash_movements
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (
    select 1
    from public.cash_sessions
    where status = 'open'
    group by station_id
    having count(*) > 1
  ) then
    raise notice 'Plusieurs sessions de caisse ouvertes détectées : clôturez les doublons avant d’appliquer l’index unique.';
  else
    create unique index if not exists idx_cash_sessions_one_open_per_station
      on public.cash_sessions(station_id)
      where status = 'open';
  end if;
end;
$$;

create table if not exists public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references public.stations(id) on delete restrict,
  cash_session_id uuid references public.cash_sessions(id) on delete restrict,
  movement_type text not null check (
    movement_type in ('opening', 'ticket_payment', 'refund', 'expense', 'withdrawal', 'payroll_payout', 'adjustment')
  ),
  amount integer not null,
  payment_method text not null check (payment_method in ('cash', 'wave', 'orange_money', 'mtn_momo', 'moov_money')),
  reference_type text,
  reference_id text,
  actor_id uuid references public.profiles(id) on delete set null,
  note text,
  idempotency_key text unique,
  created_at timestamptz not null default now()
);

create index if not exists idx_cash_movements_station_session
  on public.cash_movements(station_id, cash_session_id, created_at desc);

create or replace function public.prevent_cash_movement_mutation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception 'Les mouvements de caisse sont append-only et immuables.';
end;
$$;

drop trigger if exists trg_cash_movements_immutable on public.cash_movements;
create trigger trg_cash_movements_immutable
  before update or delete on public.cash_movements
  for each row execute function public.prevent_cash_movement_mutation();

alter table public.cash_movements enable row level security;
drop policy if exists "cash_movements_select_authorized" on public.cash_movements;
create policy "cash_movements_select_authorized" on public.cash_movements
  for select using (
    public.is_super_admin()
    or public.is_station_owner(station_id)
    or public.station_permission(station_id, 'canCloseCash')
    or public.station_permission(station_id, 'canViewProfit')
  );

revoke all on public.cash_movements from public, anon;
revoke insert, update, delete on public.cash_movements from authenticated;
grant select on public.cash_movements to authenticated;
grant all on public.cash_movements to service_role;

-- Correction de p1_prepare_cash_closure :
--   * Montant net après remise (greatest(0, price - coalesce(discount_amount, 0)))
--   * Fenêtre basée sur la date d'encaissement (coalesce(paid_at, completed_at, created_at))
--   * Déduction des dépenses espèces, des paiements de paie espèces et des remboursements espèces
create or replace function public.p1_prepare_cash_closure()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_window_end timestamptz := coalesce(new.closed_at, now());
  v_theoretical jsonb;
  v_expected jsonb;
  v_cash_expenses integer := 0;
  v_cash_payroll integer := 0;
  v_cash_refunds integer := 0;
  v_expected_cash integer := 0;
begin
  select coalesce(jsonb_object_agg(payment_method, total), '{}'::jsonb)
  into v_theoretical
  from (
    select
      wt.payment_method,
      sum(greatest(0, wt.price - coalesce(wt.discount_amount, 0)))::integer as total
    from public.wash_tickets wt
    where wt.station_id = new.station_id
      and wt.paid
      and wt.status <> 'cancelled'
      and coalesce(wt.paid_at, wt.completed_at, wt.created_at) >= new.opened_at
      and coalesce(wt.paid_at, wt.completed_at, wt.created_at) <= v_window_end
    group by wt.payment_method
  ) amounts;

  v_theoretical := jsonb_build_object(
    'cash', coalesce((v_theoretical->>'cash')::integer, 0),
    'wave', coalesce((v_theoretical->>'wave')::integer, 0),
    'orange_money', coalesce((v_theoretical->>'orange_money')::integer, 0),
    'mtn_momo', coalesce((v_theoretical->>'mtn_momo')::integer, 0),
    'moov_money', coalesce((v_theoretical->>'moov_money')::integer, 0)
  );

  select coalesce(sum(e.amount), 0)::integer into v_cash_expenses
  from public.expenses e
  where e.station_id = new.station_id
    and e.payment_method = 'cash'
    and e.expense_date >= new.opened_at
    and e.expense_date <= v_window_end;

  select coalesce(sum(pe.net_pay), 0)::integer into v_cash_payroll
  from public.payroll_entries pe
  where pe.station_id = new.station_id
    and pe.status = 'paid'
    and pe.payment_method = 'cash'
    and pe.paid_at >= new.opened_at
    and pe.paid_at <= v_window_end;

  select coalesce(sum(p.amount), 0)::integer into v_cash_refunds
  from public.payments p
  where p.station_id = new.station_id
    and p.status = 'refunded'
    and p.payment_method = 'cash'
    and p.refunded_at >= new.opened_at
    and p.refunded_at <= v_window_end;

  v_expected_cash := greatest(
    0,
    coalesce((v_theoretical->>'cash')::integer, 0)
      + new.opening_float
      - v_cash_expenses
      - v_cash_payroll
      - v_cash_refunds
  );

  v_expected := jsonb_set(v_theoretical, '{cash}', to_jsonb(v_expected_cash), true);

  new.theoretical_by_method := v_theoretical;
  new.expected_by_method := v_expected;
  new.theoretical_total := public.p1_json_amounts_sum(v_theoretical);
  new.expected_total := public.p1_json_amounts_sum(v_expected);
  new.counted_total := public.p1_json_amounts_sum(new.actual_by_method);
  new.difference := new.counted_total - new.expected_total;

  if new.status = 'closed' then
    new.closed_at := coalesce(new.closed_at, v_window_end);
    new.locked := true;
    new.locked_at := coalesce(new.locked_at, new.closed_at);
    new.locked_by := coalesce(new.locked_by, auth.uid());
  else
    new.locked := false;
    new.locked_at := null;
    new.locked_by := null;
  end if;
  new.closure_date := coalesce(new.closure_date, new.closed_at::date, current_date);
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Ledger des commissions laveurs (calculée / validée / payée / reprise)
-- ---------------------------------------------------------------------------

create table if not exists public.commission_entries (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references public.stations(id) on delete restrict,
  ticket_id uuid not null references public.wash_tickets(id) on delete restrict,
  washer_id uuid not null references public.washers(id) on delete restrict,
  ticket_net_amount integer not null check (ticket_net_amount >= 0),
  commission_percent numeric(5,2) not null check (commission_percent between 0 and 60),
  share_count integer not null check (share_count >= 1),
  amount integer not null,
  status text not null default 'calculated' check (status in ('calculated', 'validated', 'paid', 'reversed')),
  entry_kind text not null default 'accrual' check (entry_kind in ('accrual', 'reversal')),
  payroll_entry_id uuid references public.payroll_entries(id) on delete set null,
  idempotency_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (ticket_id, washer_id, entry_kind)
);

create index if not exists idx_commission_entries_station_washer
  on public.commission_entries(station_id, washer_id, status);

create or replace function public.protect_commission_entry()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Les écritures de commission ne peuvent pas être supprimées.';
  end if;
  if tg_op = 'UPDATE' and old.status = 'paid' then
    raise exception 'Une commission déjà payée est immuable.';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_protect_commission_entry on public.commission_entries;
create trigger trg_protect_commission_entry
  before update or delete on public.commission_entries
  for each row execute function public.protect_commission_entry();

alter table public.commission_entries enable row level security;
drop policy if exists "commission_entries_select_team" on public.commission_entries;
create policy "commission_entries_select_team" on public.commission_entries
  for select using (
    public.is_super_admin()
    or public.is_station_owner(station_id)
    or public.station_permission(station_id, 'canManageTeam')
    or public.station_permission(station_id, 'canViewProfit')
  );

revoke all on public.commission_entries from public, anon;
revoke insert, update, delete on public.commission_entries from authenticated;
grant select on public.commission_entries to authenticated;
grant all on public.commission_entries to service_role;

-- ---------------------------------------------------------------------------
-- 7. RPC atomiques financières
-- ---------------------------------------------------------------------------

-- 7.1 Encaissement atomique et idempotent d'un ticket
create or replace function public.pay_wash_ticket(
  p_ticket_id uuid,
  p_payment_method text default 'cash',
  p_amount integer default null,
  p_external_reference text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ticket public.wash_tickets%rowtype;
  v_existing_payment public.payments%rowtype;
  v_payment public.payments%rowtype;
  v_open_session_id uuid;
  v_actor_name text;
  v_due_amount integer;
  v_pay_amount integer;
begin
  if auth.uid() is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;

  if p_payment_method not in ('cash', 'wave', 'orange_money', 'mtn_momo', 'moov_money') then
    raise exception 'Moyen de paiement invalide.';
  end if;

  -- Idempotence : si la clé a déjà produit un paiement confirmé, retourner ce résultat.
  if p_idempotency_key is not null and trim(p_idempotency_key) <> '' then
    select * into v_existing_payment
    from public.payments
    where idempotency_key = p_idempotency_key;
    if found then
      select * into v_ticket from public.wash_tickets where id = v_existing_payment.ticket_id;
      return jsonb_build_object(
        'payment', to_jsonb(v_existing_payment),
        'ticket', to_jsonb(v_ticket),
        'duplicate', true
      );
    end if;
  end if;

  select * into v_ticket
  from public.wash_tickets
  where id = p_ticket_id
  for update;
  if not found then
    raise exception 'Ticket introuvable.' using errcode = 'P0002';
  end if;

  if not public.can_access_station(v_ticket.station_id) then
    raise exception 'Accès refusé à cette station.' using errcode = '42501';
  end if;

  if not (
    public.is_station_owner(v_ticket.station_id)
    or public.station_permission(v_ticket.station_id, 'canCloseCash')
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role in ('manager', 'cashier')
    )
  ) then
    raise exception 'Permission insuffisante pour encaisser un ticket.' using errcode = '42501';
  end if;

  perform public.assert_station_writable(v_ticket.station_id);

  if v_ticket.status = 'cancelled' then
    raise exception 'Un ticket annulé ne peut pas être encaissé.';
  end if;

  if v_ticket.paid then
    select * into v_existing_payment
    from public.payments
    where ticket_id = v_ticket.id and status = 'confirmed'
    order by created_at desc
    limit 1;
    return jsonb_build_object(
      'payment', to_jsonb(v_existing_payment),
      'ticket', to_jsonb(v_ticket),
      'duplicate', true
    );
  end if;

  v_due_amount := greatest(0, v_ticket.price - coalesce(v_ticket.discount_amount, 0));
  v_pay_amount := coalesce(p_amount, v_due_amount);

  if v_pay_amount <= 0 then
    raise exception 'Le montant encaissé doit être strictement positif.';
  end if;
  if v_pay_amount > v_due_amount then
    raise exception 'Le montant encaissé (%) dépasse le montant dû (%).', v_pay_amount, v_due_amount;
  end if;
  if v_pay_amount <> v_due_amount then
    raise exception 'Paiement partiel non autorisé : montant dû = % FCFA.', v_due_amount;
  end if;

  select full_name into v_actor_name from public.profiles where id = auth.uid();

  insert into public.payments (
    ticket_id, station_id, amount, payment_method, status,
    external_reference, idempotency_key, recorded_by, confirmed_at
  ) values (
    v_ticket.id, v_ticket.station_id, v_pay_amount, p_payment_method, 'confirmed',
    nullif(trim(coalesce(p_external_reference, '')), ''),
    nullif(trim(coalesce(p_idempotency_key, '')), ''),
    auth.uid(), now()
  )
  returning * into v_payment;

  perform set_config('lavepro.financial_rpc', 'on', true);
  update public.wash_tickets
  set paid = true,
      paid_at = now(),
      payment_method = p_payment_method,
      updated_at = now()
  where id = v_ticket.id
  returning * into v_ticket;
  perform set_config('lavepro.financial_rpc', 'off', true);

  select id into v_open_session_id
  from public.cash_sessions
  where station_id = v_ticket.station_id and status = 'open'
  order by opened_at desc
  limit 1;

  insert into public.cash_movements (
    station_id, cash_session_id, movement_type, amount, payment_method,
    reference_type, reference_id, actor_id, note, idempotency_key
  ) values (
    v_ticket.station_id, v_open_session_id, 'ticket_payment', v_pay_amount, p_payment_method,
    'payment', v_payment.id::text, auth.uid(),
    'Encaissement ticket ' || v_ticket.ticket_number,
    'cm:pay:' || v_payment.id::text
  ) on conflict (idempotency_key) do nothing;

  insert into public.audit_entries (
    station_id, ticket_id, actor_id, actor_name, action, label,
    old_value, new_value, amount, entity_type, entity_id, metadata
  ) values (
    v_ticket.station_id, v_ticket.id, auth.uid(), coalesce(v_actor_name, 'Utilisateur'),
    'ticket_paid', 'Encaissement ' || v_ticket.ticket_number,
    to_jsonb(false), to_jsonb(true), v_pay_amount,
    'payment', v_payment.id::text,
    jsonb_build_object('payment_method', p_payment_method, 'idempotency_key', p_idempotency_key)
  );

  return jsonb_build_object(
    'payment', to_jsonb(v_payment),
    'ticket', to_jsonb(v_ticket),
    'duplicate', false
  );
end;
$$;

-- 7.2 Remboursement d'un paiement confirmé (atomique, audité, reprise de commission)
create or replace function public.refund_payment(
  p_payment_id uuid,
  p_reason text,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_payment public.payments%rowtype;
  v_ticket public.wash_tickets%rowtype;
  v_comm record;
  v_open_session_id uuid;
  v_actor_name text;
begin
  if auth.uid() is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;
  if p_reason is null or length(trim(p_reason)) < 3 then
    raise exception 'Un motif de remboursement est requis.';
  end if;

  select * into v_payment
  from public.payments
  where id = p_payment_id
  for update;
  if not found then
    raise exception 'Paiement introuvable.' using errcode = 'P0002';
  end if;

  if not (public.is_station_owner(v_payment.station_id) or public.station_permission(v_payment.station_id, 'canViewProfit')) then
    raise exception 'Seul le propriétaire ou un gérant autorisé peut rembourser un paiement.'
      using errcode = '42501';
  end if;

  if v_payment.status = 'refunded' then
    return jsonb_build_object('payment', to_jsonb(v_payment), 'duplicate', true);
  end if;
  if v_payment.status <> 'confirmed' then
    raise exception 'Seul un paiement confirmé peut être remboursé.';
  end if;

  select * into v_ticket from public.wash_tickets where id = v_payment.ticket_id for update;
  select full_name into v_actor_name from public.profiles where id = auth.uid();

  perform set_config('lavepro.allow_payment_refund', 'on', true);
  update public.payments
  set status = 'refunded',
      refunded_at = now(),
      refund_reason = trim(p_reason)
  where id = v_payment.id
  returning * into v_payment;
  perform set_config('lavepro.allow_payment_refund', 'off', true);

  perform set_config('lavepro.financial_rpc', 'on', true);
  update public.wash_tickets
  set paid = false,
      status = 'cancelled',
      cancelled_at = coalesce(cancelled_at, now()),
      cancel_reason = trim(p_reason),
      updated_at = now()
  where id = v_payment.ticket_id
  returning * into v_ticket;
  perform set_config('lavepro.financial_rpc', 'off', true);

  -- Reprise traçable des commissions non déjà payées.
  for v_comm in
    select * from public.commission_entries
    where ticket_id = v_payment.ticket_id
      and entry_kind = 'accrual'
      and status in ('calculated', 'validated')
    for update
  loop
    insert into public.commission_entries (
      station_id, ticket_id, washer_id, ticket_net_amount, commission_percent,
      share_count, amount, status, entry_kind, idempotency_key
    ) values (
      v_comm.station_id, v_comm.ticket_id, v_comm.washer_id, v_comm.ticket_net_amount,
      v_comm.commission_percent, v_comm.share_count, -v_comm.amount, 'reversed', 'reversal',
      'comm:rev:' || v_comm.id::text
    ) on conflict (ticket_id, washer_id, entry_kind) do nothing;

    if found then
      update public.commission_entries set status = 'reversed' where id = v_comm.id;
      update public.washers
      set earned_today = greatest(0, earned_today - v_comm.amount),
          updated_at = now()
      where id = v_comm.washer_id;
    end if;
  end loop;

  select id into v_open_session_id
  from public.cash_sessions
  where station_id = v_payment.station_id and status = 'open'
  order by opened_at desc
  limit 1;

  insert into public.cash_movements (
    station_id, cash_session_id, movement_type, amount, payment_method,
    reference_type, reference_id, actor_id, note, idempotency_key
  ) values (
    v_payment.station_id, v_open_session_id, 'refund', -v_payment.amount, v_payment.payment_method,
    'payment', v_payment.id::text, auth.uid(), trim(p_reason),
    coalesce(nullif(trim(coalesce(p_idempotency_key, '')), ''), 'cm:refund:' || v_payment.id::text)
  ) on conflict (idempotency_key) do nothing;

  insert into public.audit_entries (
    station_id, ticket_id, actor_id, actor_name, action, label,
    reason, amount, entity_type, entity_id
  ) values (
    v_payment.station_id, v_payment.ticket_id, auth.uid(), coalesce(v_actor_name, 'Utilisateur'),
    'payment_refunded', 'Remboursement ' || v_ticket.ticket_number,
    trim(p_reason), -v_payment.amount, 'payment', v_payment.id::text
  );

  return jsonb_build_object('payment', to_jsonb(v_payment), 'ticket', to_jsonb(v_ticket), 'duplicate', false);
end;
$$;

-- 7.3 Remise autorisée (uniquement avant encaissement)
create or replace function public.apply_ticket_discount(
  p_ticket_id uuid,
  p_discount_amount integer,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ticket public.wash_tickets%rowtype;
  v_actor_name text;
  v_new_discount integer;
begin
  if auth.uid() is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;
  if p_discount_amount is null or p_discount_amount <= 0 then
    raise exception 'Le montant de remise doit être positif.';
  end if;
  if p_reason is null or length(trim(p_reason)) < 3 then
    raise exception 'Un motif de remise est requis.';
  end if;

  select * into v_ticket from public.wash_tickets where id = p_ticket_id for update;
  if not found then
    raise exception 'Ticket introuvable.' using errcode = 'P0002';
  end if;
  if not (public.is_station_owner(v_ticket.station_id) or public.station_permission(v_ticket.station_id, 'canViewProfit')) then
    raise exception 'Permission insuffisante pour appliquer une remise.' using errcode = '42501';
  end if;
  if v_ticket.paid or v_ticket.status in ('completed', 'cancelled') then
    raise exception 'Impossible d’appliquer une remise sur un ticket déjà encaissé, terminé ou annulé.';
  end if;

  v_new_discount := coalesce(v_ticket.discount_amount, 0) + p_discount_amount;
  if v_new_discount > v_ticket.price then
    raise exception 'La remise totale ne peut pas dépasser le prix du ticket.';
  end if;

  select full_name into v_actor_name from public.profiles where id = auth.uid();

  update public.wash_tickets
  set original_price = coalesce(original_price, price),
      discount_amount = v_new_discount,
      updated_at = now()
  where id = v_ticket.id
  returning * into v_ticket;

  insert into public.audit_entries (
    station_id, ticket_id, actor_id, actor_name, action, label,
    field, old_value, new_value, reason, amount, entity_type, entity_id
  ) values (
    v_ticket.station_id, v_ticket.id, auth.uid(), coalesce(v_actor_name, 'Utilisateur'),
    'ticket_discount', 'Remise ' || v_ticket.ticket_number,
    'discount_amount', to_jsonb(v_new_discount - p_discount_amount), to_jsonb(v_new_discount),
    trim(p_reason), -p_discount_amount, 'wash_ticket', v_ticket.id::text
  );

  return jsonb_build_object('ticket', to_jsonb(v_ticket));
end;
$$;

-- 7.4 Annulation sécurisée (interdite après paiement confirmé sans remboursement)
create or replace function public.cancel_wash_ticket(
  p_ticket_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ticket public.wash_tickets%rowtype;
  v_actor_name text;
begin
  if auth.uid() is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;
  if p_reason is null or length(trim(p_reason)) < 3 then
    raise exception 'Un motif d’annulation est requis.';
  end if;

  select * into v_ticket from public.wash_tickets where id = p_ticket_id for update;
  if not found then
    raise exception 'Ticket introuvable.' using errcode = 'P0002';
  end if;
  if not (public.is_station_owner(v_ticket.station_id) or public.station_permission(v_ticket.station_id, 'canDeleteTickets')) then
    raise exception 'Permission insuffisante pour annuler un ticket.' using errcode = '42501';
  end if;
  if v_ticket.status = 'cancelled' then
    return jsonb_build_object('ticket', to_jsonb(v_ticket), 'duplicate', true);
  end if;
  if v_ticket.paid then
    raise exception 'Ticket déjà encaissé : utilisez la procédure de remboursement pour l’annuler.';
  end if;

  select full_name into v_actor_name from public.profiles where id = auth.uid();

  update public.bays
  set status = 'available', current_ticket_id = null,
      assigned_washer_ids = '{}', started_at = null, updated_at = now()
  where current_ticket_id = v_ticket.id;

  update public.washers
  set status = 'disponible', updated_at = now()
  where id = any(coalesce(v_ticket.washer_ids, '{}'::uuid[]))
    and station_id = v_ticket.station_id;

  perform set_config('lavepro.financial_rpc', 'on', true);
  update public.wash_tickets
  set status = 'cancelled',
      cancelled_at = now(),
      cancel_reason = trim(p_reason),
      updated_at = now()
  where id = v_ticket.id
  returning * into v_ticket;
  perform set_config('lavepro.financial_rpc', 'off', true);

  insert into public.audit_entries (
    station_id, ticket_id, actor_id, actor_name, action, label,
    reason, amount, entity_type, entity_id
  ) values (
    v_ticket.station_id, v_ticket.id, auth.uid(), coalesce(v_actor_name, 'Utilisateur'),
    'ticket_cancelled', 'Annulation ' || v_ticket.ticket_number,
    trim(p_reason), greatest(0, v_ticket.price - coalesce(v_ticket.discount_amount, 0)),
    'wash_ticket', v_ticket.id::text
  );

  return jsonb_build_object('ticket', to_jsonb(v_ticket), 'duplicate', false);
end;
$$;

-- 7.5 Ouverture atomique de session de caisse (empêche 2 caisses ouvertes)
create or replace function public.open_cash_session(
  p_station_id uuid,
  p_opening_float integer,
  p_notes text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_session public.cash_sessions%rowtype;
  v_actor_name text;
begin
  if auth.uid() is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;
  if not (public.is_station_owner(p_station_id) or public.station_permission(p_station_id, 'canCloseCash') or public.station_permission(p_station_id, 'canViewProfit')) then
    raise exception 'Permission insuffisante pour ouvrir la caisse.' using errcode = '42501';
  end if;
  if p_opening_float is null or p_opening_float < 0 then
    raise exception 'Fond de caisse invalide.';
  end if;

  perform public.assert_station_writable(p_station_id);
  perform pg_advisory_xact_lock(hashtext('cash_open:' || p_station_id::text));

  if p_idempotency_key is not null and trim(p_idempotency_key) <> '' then
    select * into v_session from public.cash_sessions where local_id = p_idempotency_key;
    if found then
      return jsonb_build_object('session', to_jsonb(v_session), 'duplicate', true);
    end if;
  end if;

  if exists (select 1 from public.cash_sessions where station_id = p_station_id and status = 'open') then
    raise exception 'Une session de caisse est déjà ouverte pour cette station.';
  end if;

  select full_name into v_actor_name from public.profiles where id = auth.uid();

  insert into public.cash_sessions (
    station_id, opened_at, opening_float, actual_by_method, status, notes, local_id
  ) values (
    p_station_id, now(), p_opening_float, '{}'::jsonb, 'open',
    nullif(trim(coalesce(p_notes, '')), ''),
    nullif(trim(coalesce(p_idempotency_key, '')), '')
  )
  returning * into v_session;

  insert into public.cash_movements (
    station_id, cash_session_id, movement_type, amount, payment_method,
    reference_type, reference_id, actor_id, note, idempotency_key
  ) values (
    p_station_id, v_session.id, 'opening', p_opening_float, 'cash',
    'cash_session', v_session.id::text, auth.uid(),
    coalesce(nullif(trim(coalesce(p_notes, '')), ''), 'Ouverture de caisse'),
    'cm:open:' || v_session.id::text
  ) on conflict (idempotency_key) do nothing;

  insert into public.audit_entries (
    station_id, actor_id, actor_name, action, label, amount, entity_type, entity_id
  ) values (
    p_station_id, auth.uid(), coalesce(v_actor_name, 'Utilisateur'),
    'cash_opened', 'Ouverture de caisse', p_opening_float, 'cash_session', v_session.id::text
  );

  return jsonb_build_object('session', to_jsonb(v_session), 'duplicate', false);
end;
$$;

-- 7.6 Clôture Z atomique (verrouille la session, calcule côté serveur, audite)
create or replace function public.close_cash_session(
  p_session_id uuid,
  p_actual_by_method jsonb,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_session public.cash_sessions%rowtype;
  v_actor_name text;
begin
  if auth.uid() is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;

  select * into v_session from public.cash_sessions where id = p_session_id for update;
  if not found then
    raise exception 'Session de caisse introuvable.' using errcode = 'P0002';
  end if;
  if not (public.is_station_owner(v_session.station_id) or public.station_permission(v_session.station_id, 'canCloseCash')) then
    raise exception 'Permission insuffisante pour clôturer la caisse.' using errcode = '42501';
  end if;
  if v_session.status = 'closed' or v_session.locked then
    return jsonb_build_object('session', to_jsonb(v_session), 'duplicate', true);
  end if;

  select full_name into v_actor_name from public.profiles where id = auth.uid();

  update public.cash_sessions
  set status = 'closed',
      closed_at = now(),
      actual_by_method = coalesce(p_actual_by_method, '{}'::jsonb),
      closed_by = coalesce(v_actor_name, auth.uid()::text),
      notes = coalesce(nullif(trim(coalesce(p_notes, '')), ''), notes),
      updated_at = now()
  where id = v_session.id
  returning * into v_session;

  insert into public.audit_entries (
    station_id, actor_id, actor_name, action, label, amount,
    entity_type, entity_id, metadata
  ) values (
    v_session.station_id, auth.uid(), coalesce(v_actor_name, 'Utilisateur'),
    'cash_closed', 'Clôture Z de caisse', v_session.difference,
    'cash_session', v_session.id::text,
    jsonb_build_object(
      'expected_total', v_session.expected_total,
      'counted_total', v_session.counted_total,
      'difference', v_session.difference
    )
  );

  return jsonb_build_object('session', to_jsonb(v_session), 'duplicate', false);
end;
$$;

-- 7.7 Mise à jour complete_wash_ticket : commission sur prix net, idempotence via
-- commission_entries et journal d'audit.
create or replace function public.complete_wash_ticket(ticket_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ticket public.wash_tickets%rowtype;
  v_bay public.bays%rowtype;
  v_client public.fleet_clients%rowtype;
  v_washer public.washers%rowtype;
  v_washer_id uuid;
  v_washer_ids uuid[];
  v_assigned_washer_ids uuid[] := '{}'::uuid[];
  v_share_count integer;
  v_net_amount integer;
  v_commission integer;
  v_client_id uuid;
  v_actor_name text;
begin
  select * into v_ticket
  from public.wash_tickets wt
  where wt.id = ticket_id
  for update;
  if not found then
    raise exception 'Ticket introuvable.';
  end if;

  if auth.uid() is null or not public.can_access_station(v_ticket.station_id) then
    raise exception 'Accès refusé à cette station.' using errcode = '42501';
  end if;

  if v_ticket.status = 'completed' then
    update public.bays
    set status = 'available', current_ticket_id = null,
        assigned_washer_ids = '{}', started_at = null, updated_at = now()
    where current_ticket_id = ticket_id;
    return jsonb_build_object(
      'ticket', to_jsonb(v_ticket), 'client_id', null, 'already_completed', true
    );
  end if;
  if v_ticket.status = 'cancelled' then
    raise exception 'Un ticket annulé ne peut pas être terminé.';
  end if;

  v_assigned_washer_ids := '{}'::uuid[];
  if v_ticket.bay_id is not null then
    select * into v_bay from public.bays b where b.id = v_ticket.bay_id for update;
    if not found then raise exception 'Baie du ticket introuvable.'; end if;
    if v_bay.station_id <> v_ticket.station_id then raise exception 'La baie appartient à une autre station.'; end if;
    v_assigned_washer_ids := coalesce(v_bay.assigned_washer_ids, '{}'::uuid[]);
  else
    select * into v_bay from public.bays b where b.current_ticket_id = ticket_id order by b.id limit 1 for update;
    if found then
      if v_bay.station_id <> v_ticket.station_id then raise exception 'La baie appartient à une autre station.'; end if;
      v_assigned_washer_ids := coalesce(v_bay.assigned_washer_ids, '{}'::uuid[]);
    end if;
  end if;

  update public.bays
  set status = 'available', current_ticket_id = null,
      assigned_washer_ids = '{}', started_at = null, updated_at = now()
  where current_ticket_id = ticket_id;

  if v_ticket.bay_id is not null then
    update public.bays
    set status = 'available', current_ticket_id = null,
        assigned_washer_ids = '{}', started_at = null, updated_at = now()
    where id = v_ticket.bay_id and current_ticket_id is null;
  end if;

  perform set_config('lavepro.financial_rpc', 'on', true);
  update public.wash_tickets
  set status = 'completed', completed_at = coalesce(completed_at, now()), updated_at = now()
  where id = ticket_id
  returning * into v_ticket;
  perform set_config('lavepro.financial_rpc', 'off', true);

  v_net_amount := greatest(0, v_ticket.price - coalesce(v_ticket.discount_amount, 0));
  v_washer_ids := coalesce(
    nullif(v_ticket.washer_ids, '{}'::uuid[]),
    nullif(v_assigned_washer_ids, '{}'::uuid[]),
    '{}'::uuid[]
  );
  v_share_count := greatest(1, coalesce(array_length(v_washer_ids, 1), 0));
  select full_name into v_actor_name from public.profiles where id = auth.uid();

  foreach v_washer_id in array v_washer_ids loop
    select * into v_washer
    from public.washers w
    where w.id = v_washer_id and w.station_id = v_ticket.station_id
    for update;
    if not found then
      raise exception 'Laveur invalide pour cette station.';
    end if;

    v_commission := case
      when coalesce(v_washer.payroll_rule, 'commission') = 'fixed' then 0
      when not v_ticket.paid then 0
      else round((v_net_amount * v_washer.commission_percent / 100.0) / v_share_count)::integer
    end;

    -- Enregistrement idempotent : une commission ne peut jamais être doublée.
    if v_ticket.paid and coalesce(v_washer.payroll_rule, 'commission') <> 'fixed' then
      insert into public.commission_entries (
        station_id, ticket_id, washer_id, ticket_net_amount, commission_percent,
        share_count, amount, status, entry_kind, idempotency_key
      ) values (
        v_ticket.station_id, v_ticket.id, v_washer_id, v_net_amount,
        v_washer.commission_percent, v_share_count, v_commission, 'calculated', 'accrual',
        'comm:' || v_ticket.id::text || ':' || v_washer_id::text
      ) on conflict on constraint commission_entries_ticket_id_washer_id_entry_kind_key do nothing;

      if found then
        update public.washers
        set status = 'disponible',
            washes_today = washes_today + 1,
            earned_today = earned_today + v_commission,
            updated_at = now()
        where id = v_washer_id;

        insert into public.audit_entries (
          station_id, ticket_id, actor_id, actor_name, action, label, amount,
          entity_type, entity_id, metadata
        ) values (
          v_ticket.station_id, v_ticket.id, auth.uid(), coalesce(v_actor_name, 'Utilisateur'),
          'commission_calculated', 'Commission ' || v_washer.full_name || ' · ' || v_ticket.ticket_number,
          v_commission, 'washer', v_washer_id::text,
          jsonb_build_object('ticket_net_amount', v_net_amount, 'share_count', v_share_count)
        );
      end if;
    else
      update public.washers
      set status = 'disponible',
          washes_today = washes_today + 1,
          updated_at = now()
      where id = v_washer_id;
    end if;
  end loop;

  -- La fidélité ne s'incrémente que sur ticket encaissé.
  if v_ticket.paid then
    select * into v_client
    from public.fleet_clients fc
    where fc.station_id = v_ticket.station_id
      and upper(regexp_replace(upper(fc.plate_number), '[^A-Z0-9]', '', 'g')) =
          upper(regexp_replace(upper(v_ticket.plate_number), '[^A-Z0-9]', '', 'g'))
    order by fc.id
    limit 1
    for update;
    if found then
      update public.fleet_clients
      set washes_count = washes_count + 1,
          total_spent = total_spent + v_net_amount,
          last_visit = now(),
          updated_at = now()
      where id = v_client.id
      returning id into v_client_id;
    end if;
  end if;

  return jsonb_build_object(
    'ticket', to_jsonb(v_ticket),
    'client_id', v_client_id,
    'already_completed', false
  );
end;
$$;

-- 7.8 Agrégation dashboard côté PostgreSQL (évite de télécharger tout l'historique)
create or replace function public.get_station_dashboard_metrics(
  p_station_id uuid,
  p_from timestamptz default date_trunc('day', now()),
  p_to timestamptz default now()
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_result jsonb;
begin
  if auth.uid() is null or not public.can_access_station(p_station_id) then
    raise exception 'Accès refusé à cette station.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'tickets_total', count(*)::integer,
    'tickets_completed', count(*) filter (where status = 'completed')::integer,
    'tickets_cancelled', count(*) filter (where status = 'cancelled')::integer,
    'tickets_paid', count(*) filter (where paid and status <> 'cancelled')::integer,
    'revenue_net', coalesce(sum(greatest(0, price - coalesce(discount_amount, 0))) filter (where paid and status <> 'cancelled'), 0)::integer,
    'revenue_unpaid', coalesce(sum(greatest(0, price - coalesce(discount_amount, 0))) filter (where not paid and status <> 'cancelled'), 0)::integer,
    'discounts_total', coalesce(sum(coalesce(discount_amount, 0)) filter (where status <> 'cancelled'), 0)::integer,
    'by_method', coalesce((
      select jsonb_object_agg(payment_method, total)
      from (
        select payment_method, sum(greatest(0, price - coalesce(discount_amount, 0)))::integer as total
        from public.wash_tickets
        where station_id = p_station_id
          and paid and status <> 'cancelled'
          and coalesce(paid_at, completed_at, created_at) >= p_from
          and coalesce(paid_at, completed_at, created_at) <= p_to
        group by payment_method
      ) m
    ), '{}'::jsonb)
  )
  into v_result
  from public.wash_tickets
  where station_id = p_station_id
    and created_at >= p_from
    and created_at <= p_to;

  return coalesce(v_result, '{}'::jsonb);
end;
$$;

-- 7.9 Durcissement de complete_onboarding : validation serveur du tarif
-- et des demandes d'abonnement (empêche les montants arbitraires côté client).
create or replace function public.validate_onboarding_subscription_price()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_expected_amount integer;
begin
  if auth.uid() is not null and not public.is_super_admin() then
    if new.requested_plan = 'starter' then
      v_expected_amount := 10000;
    elsif new.requested_plan = 'pro' then
      v_expected_amount := 25000;
    else
      v_expected_amount := 0;
    end if;

    if new.requested_plan in ('starter', 'pro') and new.amount <> v_expected_amount then
      raise exception 'Montant incohérent pour le plan % (attendu : % FCFA).', new.requested_plan, v_expected_amount;
    end if;
    if new.status <> 'pending' then
      raise exception 'Une nouvelle demande doit démarrer au statut pending.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_validate_subscription_request on public.subscription_requests;
create trigger trg_validate_subscription_request
  before insert on public.subscription_requests
  for each row execute function public.validate_onboarding_subscription_price();

-- ---------------------------------------------------------------------------
-- 8. Privilèges RPC
-- ---------------------------------------------------------------------------

revoke all on function public.pay_wash_ticket(uuid, text, integer, text, text) from public, anon;
revoke all on function public.refund_payment(uuid, text, text) from public, anon;
revoke all on function public.apply_ticket_discount(uuid, integer, text) from public, anon;
revoke all on function public.cancel_wash_ticket(uuid, text) from public, anon;
revoke all on function public.open_cash_session(uuid, integer, text, text) from public, anon;
revoke all on function public.close_cash_session(uuid, jsonb, text) from public, anon;
revoke all on function public.get_station_dashboard_metrics(uuid, timestamptz, timestamptz) from public, anon;
revoke all on function public.assert_station_writable(uuid) from public, anon;

grant execute on function public.pay_wash_ticket(uuid, text, integer, text, text) to authenticated;
grant execute on function public.refund_payment(uuid, text, text) to authenticated;
grant execute on function public.apply_ticket_discount(uuid, integer, text) to authenticated;
grant execute on function public.cancel_wash_ticket(uuid, text) to authenticated;
grant execute on function public.open_cash_session(uuid, integer, text, text) to authenticated;
grant execute on function public.close_cash_session(uuid, jsonb, text) to authenticated;
grant execute on function public.get_station_dashboard_metrics(uuid, timestamptz, timestamptz) to authenticated;

-- ---------------------------------------------------------------------------
-- 9. Index de performance pour la montée en charge (100+ stations)
-- ---------------------------------------------------------------------------

create index if not exists idx_wash_tickets_station_paid_at
  on public.wash_tickets(station_id, paid_at desc)
  where paid = true;

create index if not exists idx_wash_tickets_station_status_created
  on public.wash_tickets(station_id, status, created_at desc);

create index if not exists idx_audit_entries_station_created
  on public.audit_entries(station_id, created_at desc);

create index if not exists idx_cash_sessions_station_status
  on public.cash_sessions(station_id, status, opened_at desc);
