-- Additive & idempotent migration for the Service Catalog, Packages,
-- Equipments, Supplements, and Immutable Ticket Snapshot engine.
-- NOTE: Versioned locally; must be applied and verified on the remote Supabase project.

-- 1) Extend wash_tickets with nullable snapshot & metadata columns (never alters historical prices).
alter table public.wash_tickets add column if not exists vehicle_meta jsonb;
alter table public.wash_tickets add column if not exists package_id text;
alter table public.wash_tickets add column if not exists package_tier text
  check (package_tier is null or package_tier in ('standard', 'premium', 'prestige', 'custom'));
alter table public.wash_tickets add column if not exists package_name text;
alter table public.wash_tickets add column if not exists amount_paid integer
  check (amount_paid is null or amount_paid >= 0);
alter table public.wash_tickets add column if not exists service_items jsonb
  check (service_items is null or jsonb_typeof(service_items) = 'array');
alter table public.wash_tickets add column if not exists supplements jsonb
  check (supplements is null or jsonb_typeof(supplements) = 'array');
alter table public.wash_tickets add column if not exists pricing_catalog_version integer
  check (pricing_catalog_version is null or pricing_catalog_version >= 1);

-- 2) Allow 'truck' vehicle category while keeping all 5 legacy categories untouched.
do $$
begin
  if exists (
    select 1
    from pg_constraint
    where conname = 'wash_tickets_vehicle_type_check'
      and conrelid = 'public.wash_tickets'::regclass
  ) then
    alter table public.wash_tickets drop constraint wash_tickets_vehicle_type_check;
  end if;
  alter table public.wash_tickets
    add constraint wash_tickets_vehicle_type_check
    check (vehicle_type in ('berline', 'suv', 'pickup', 'moto', 'minibus', 'truck'));
end
$$;

-- 3) Global reference service catalog (read-only for authenticated users, writable by SuperAdmin only).
create table if not exists public.global_service_catalog (
  version integer primary key check (version >= 1),
  changelog text not null default '',
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  published_by uuid references public.profiles(id) on delete set null,
  published_at timestamptz not null default now()
);

alter table public.global_service_catalog enable row level security;
revoke all on public.global_service_catalog from public, anon, authenticated;
grant select, insert, update, delete on public.global_service_catalog to authenticated;

drop policy if exists global_service_catalog_read_auth on public.global_service_catalog;
create policy global_service_catalog_read_auth
  on public.global_service_catalog for select to authenticated
  using (true);

drop policy if exists global_service_catalog_super_admin_write on public.global_service_catalog;
create policy global_service_catalog_super_admin_write
  on public.global_service_catalog for all to authenticated
  using (
    public.is_super_admin()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'active')
  )
  with check (
    public.is_super_admin()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'active')
  );

-- 4) Optional normalized station_equipments table with strict multi-tenant RLS.
create table if not exists public.station_equipments (
  id text not null,
  station_id uuid not null references public.stations(id) on delete cascade,
  source_global_id text,
  name text not null check (length(btrim(name)) between 2 and 100),
  description text not null default '',
  quantity integer not null default 0 check (quantity >= 0),
  status text not null default 'operational' check (status in ('operational', 'unavailable', 'maintenance')),
  notes text,
  updated_at timestamptz not null default now(),
  primary key (station_id, id)
);

create index if not exists idx_station_equipments_station
  on public.station_equipments (station_id);

alter table public.station_equipments enable row level security;
revoke all on public.station_equipments from public, anon, authenticated;
grant select, insert, update, delete on public.station_equipments to authenticated;

drop policy if exists station_equipments_select_member on public.station_equipments;
create policy station_equipments_select_member
  on public.station_equipments for select to authenticated
  using (public.is_super_admin() or public.can_access_station(station_id));

drop policy if exists station_equipments_write_owner on public.station_equipments;
create policy station_equipments_write_owner
  on public.station_equipments for all to authenticated
  using (
    public.is_super_admin()
    or public.is_station_owner(station_id)
    or public.station_permission(station_id, 'canManagePricing')
  )
  with check (
    public.is_super_admin()
    or public.is_station_owner(station_id)
    or public.station_permission(station_id, 'canManagePricing')
  );

grant all on public.global_service_catalog to service_role;
grant all on public.station_equipments to service_role;

-- 5) Extend compatibility view service_formulas to include 'truck' while preserving security_invoker.
create or replace view public.service_formulas with (security_invoker = true) as
select
  s.id as station_id,
  f.value->>'formulaId' as formula_id,
  f.value->>'formulaId' as code,
  f.value->>'name' as name,
  coalesce(f.value->>'description', '') as description,
  v.vehicle_type,
  coalesce(
    (f.value->'vehiclePrices'->>v.vehicle_type)::integer,
    (f.value->>'basePrice')::integer,
    0
  ) as price,
  coalesce((f.value->>'basePrice')::integer, 0) as base_price,
  coalesce((f.value->>'estimatedMinutes')::integer, 30) as estimated_minutes,
  coalesce((f.value->>'enabled')::boolean, true) as is_active,
  s.created_at,
  s.updated_at
from public.stations s
cross join lateral jsonb_array_elements(coalesce(s.pricing->'formulas', '[]'::jsonb)) as f(value)
cross join lateral unnest(array['berline', 'suv', 'pickup', 'moto', 'minibus', 'truck']::text[]) as v(vehicle_type);

revoke all on public.service_formulas from public, anon;
grant select on public.service_formulas to authenticated;
grant select on public.service_formulas to service_role;

-- 6) Freeze ticket snapshot fields once a ticket is paid (outside financial RPCs).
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

  if tg_op = 'INSERT' then
    if new.paid then
      raise exception 'Encaissement refusé : un ticket ne peut pas être créé déjà encaissé. Utilisez la RPC pay_wash_ticket.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.paid or old.status = 'completed' then
      raise exception 'Impossible de supprimer un ticket déjà encaissé ou terminé.'
        using errcode = '42501';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if new.paid and not old.paid then
      raise exception 'Encaissement refusé : utilisez la RPC pay_wash_ticket pour encaisser un ticket.'
        using errcode = '42501';
    end if;
    if old.status = 'cancelled' and new.status is distinct from old.status then
      raise exception 'Un ticket annulé ne peut pas être réactivé.';
    end if;
    if old.paid and (
      new.price is distinct from old.price
      or new.discount_amount is distinct from old.discount_amount
      or new.paid is distinct from old.paid
      or new.payment_method is distinct from old.payment_method
      or new.station_id is distinct from old.station_id
      or new.amount_paid is distinct from old.amount_paid
      or new.package_id is distinct from old.package_id
      or new.package_tier is distinct from old.package_tier
      or new.package_name is distinct from old.package_name
      or new.service_items is distinct from old.service_items
      or new.supplements is distinct from old.supplements
      or new.pricing_catalog_version is distinct from old.pricing_catalog_version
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
  before insert or update or delete on public.wash_tickets
  for each row execute function public.protect_paid_wash_ticket();

-- 7) Keep amount_paid synchronized when pay_wash_ticket confirms a cash payment.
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

  if p_payment_method is distinct from 'cash' then
    raise exception 'Seul le paiement en espèces est autorisé pour un encaissement de ticket.';
  end if;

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
      amount_paid = v_pay_amount,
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

revoke all on function public.pay_wash_ticket(uuid, text, integer, text, text) from public, anon;
grant execute on function public.pay_wash_ticket(uuid, text, integer, text, text) to authenticated;

comment on table public.global_service_catalog is 'Versioned global reference catalog for automotive wash services and packages.';
comment on table public.station_equipments is 'Station-scoped equipment availability driving service eligibility.';
comment on column public.wash_tickets.service_items is 'Immutable snapshot of billed package, included 0-FCFA services, add-ons, and supplements.';
comment on column public.wash_tickets.amount_paid is 'Actual integer FCFA amount collected; synchronized by pay_wash_ticket when paid = true.';
