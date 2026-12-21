-- Granular cash/pricing permissions and owner-managed employee updates.
-- Idempotent and safe to reapply.

create or replace function public.station_permission(p_station_id uuid, p_permission text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((
    select case
      when p_permission = 'canAccessCash' then
        coalesce((p.permissions ->> p_permission)::boolean,
          coalesce((p.permissions ->> 'canCloseCash')::boolean, false)
          or coalesce((p.permissions ->> 'canViewProfit')::boolean, false))
        or coalesce((p.permissions ->> 'canCloseCash')::boolean, false)
      when p_permission = 'canCollectPayments' then
        coalesce((p.permissions ->> p_permission)::boolean,
          p.role in ('manager', 'cashier'))
      else coalesce((p.permissions ->> p_permission)::boolean, false)
    end
    from public.profiles p
    join public.stations s on s.owner_id = p.owner_id
    where p.id = auth.uid() and s.id = p_station_id
  ), false) or public.is_station_owner(p_station_id);
$$;

create or replace function public.protect_profile_security_fields()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null
     and current_setting('lavepro.accept_invite', true) is distinct from 'on'
     and current_setting('lavepro.update_team_permissions', true) is distinct from 'on'
     and not public.is_super_admin()
     and (new.role is distinct from old.role or new.owner_id is distinct from old.owner_id
       or new.permissions is distinct from old.permissions or new.plan is distinct from old.plan
       or new.status is distinct from old.status) then
    raise exception 'Les rôles, plans et permissions sont gérés par une invitation valide ou le propriétaire de la station.';
  end if;
  return new;
end;
$$;

create or replace function public.update_team_member_permissions(
  p_station_id uuid,
  p_member_id uuid,
  p_permissions jsonb
)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_owner_id uuid;
  v_role text;
  v_old_permissions jsonb;
  v_actor_name text;
  v_key text;
  v_required text[] := array[
    'canAccessCash', 'canCollectPayments', 'canCloseCash', 'canManagePricing',
    'canApplyDiscounts', 'canDeleteTickets', 'canViewProfit', 'canManageTeam'
  ];
begin
  if auth.uid() is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;
  if p_permissions is null or jsonb_typeof(p_permissions) <> 'object' then
    raise exception 'Permissions invalides.';
  end if;
  foreach v_key in array v_required loop
    if jsonb_typeof(p_permissions -> v_key) is distinct from 'boolean' then
      raise exception 'Permission invalide : % doit être un booléen.', v_key;
    end if;
  end loop;
  if (p_permissions - v_required) <> '{}'::jsonb then
    raise exception 'Le document contient une permission inconnue.';
  end if;
  if coalesce((p_permissions ->> 'canCloseCash')::boolean, false)
     and not coalesce((p_permissions ->> 'canAccessCash')::boolean, false) then
    raise exception 'L’accès à la caisse est requis pour autoriser la clôture.';
  end if;

  select owner_id, role, permissions into v_owner_id, v_role, v_old_permissions
  from public.profiles where id = p_member_id;
  if v_owner_id is null or (v_owner_id <> auth.uid() and not public.is_super_admin()) then
    raise exception 'Seul le propriétaire peut gérer les permissions de son équipe.' using errcode = '42501';
  end if;
  if v_role not in ('manager', 'cashier') or p_member_id = auth.uid() then
    raise exception 'Employé introuvable ou non modifiable.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.stations s where s.id = p_station_id and s.owner_id = v_owner_id)
     or not public.is_station_owner(p_station_id) then
    raise exception 'La station ne correspond pas à l’équipe du propriétaire.' using errcode = '42501';
  end if;

  select full_name into v_actor_name from public.profiles where id = auth.uid();
  perform set_config('lavepro.update_team_permissions', 'on', true);
  update public.profiles set permissions = p_permissions where id = p_member_id and owner_id = v_owner_id;
  perform set_config('lavepro.update_team_permissions', 'off', true);

  insert into public.audit_entries (
    station_id, actor_id, actor_name, action, label, field,
    old_value, new_value, entity_type, entity_id, metadata
  ) values (
    p_station_id, auth.uid(), coalesce(v_actor_name, 'Propriétaire'),
    'team_permissions_changed', 'Permissions employé mises à jour', 'permissions',
    coalesce(v_old_permissions, '{}'::jsonb), p_permissions,
    'profile', p_member_id::text,
    jsonb_build_object('employee_id', p_member_id, 'role', v_role)
  );
  return true;
end;
$$;

revoke all on function public.update_team_member_permissions(uuid, uuid, jsonb) from public, anon;
grant execute on function public.update_team_member_permissions(uuid, uuid, jsonb) to authenticated;

alter table public.audit_entries drop constraint if exists audit_entries_action_check;
alter table public.audit_entries add constraint audit_entries_action_check check (
  action = any(array[
    'ticket_created', 'ticket_cancelled', 'ticket_status_changed', 'ticket_paid',
    'ticket_price_changed', 'ticket_discount', 'pricing_changed',
    'fleet_invoice_issued', 'fleet_invoice_paid', 'plan_changed',
    'subscription_approved', 'subscription_rejected', 'subscription_activated', 'payment_verified', 'payment_failed',
    'payment_refunded', 'cash_opened', 'cash_closed', 'commission_calculated', 'commission_reversed',
    'cash_request_pending', 'cash_webmaster_notified', 'cash_payment_confirmed', 'cash_request_rejected',
    'cash_reference_issued', 'cash_reference_revealed', 'cash_reference_transmitted', 'cash_reference_revoked',
    'cash_reference_attempt', 'cash_reference_failed', 'cash_reference_expired', 'cash_subscription_activated',
    'team_permissions_changed'
  ]::text[])
);

-- Cash visibility/opening and expenses are controlled independently from Z-close.
drop policy if exists "cash_select_team" on public.cash_sessions;
create policy "cash_select_team" on public.cash_sessions for select using (
  public.is_station_owner(station_id)
  or public.station_permission(station_id, 'canAccessCash')
  or public.station_permission(station_id, 'canViewProfit')
);
drop policy if exists "cash_insert_close_role" on public.cash_sessions;
create policy "cash_insert_close_role" on public.cash_sessions for insert with check (
  public.is_station_owner(station_id) or public.station_permission(station_id, 'canAccessCash')
);
drop policy if exists "cash_update_close_role" on public.cash_sessions;
create policy "cash_update_close_role" on public.cash_sessions for update using (
  public.is_station_owner(station_id) or public.station_permission(station_id, 'canCloseCash')
) with check (
  public.is_station_owner(station_id) or public.station_permission(station_id, 'canCloseCash')
);

drop policy if exists "expenses_select_profit" on public.expenses;
create policy "expenses_select_profit" on public.expenses for select using (
  public.is_station_owner(station_id)
  or public.station_permission(station_id, 'canAccessCash')
  or public.station_permission(station_id, 'canViewProfit')
);
drop policy if exists "expenses_insert_operation" on public.expenses;
create policy "expenses_insert_operation" on public.expenses for insert with check (
  public.is_station_owner(station_id) or public.station_permission(station_id, 'canAccessCash')
);

-- Pricing grants permit only the pricing JSON column on a station update.
create or replace function public.protect_station_security_fields()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and not public.is_station_owner(old.id) then
    if not public.station_permission(old.id, 'canManagePricing') then
      raise exception 'Permission insuffisante pour modifier cette station.' using errcode = '42501';
    end if;
    if (to_jsonb(new) - 'pricing' - 'updated_at') is distinct from
       (to_jsonb(old) - 'pricing' - 'updated_at') then
      raise exception 'La permission tarifaire autorise uniquement la modification du catalogue des prix.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_protect_station_security on public.stations;
create trigger trg_protect_station_security before update on public.stations
for each row execute function public.protect_station_security_fields();

-- Pricing and discounts are field-level protected even when a broad ticket
-- update policy allows an employee to advance normal ticket operations.
create or replace function public.guard_ticket_pricing_permissions()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if current_setting('lavepro.financial_rpc', true) = 'on' or auth.uid() is null then
    return new;
  end if;
  if new.price is distinct from old.price
     and not (public.is_station_owner(old.station_id)
       or public.station_permission(old.station_id, 'canManagePricing')) then
    raise exception 'Permission insuffisante pour modifier le prix du ticket.' using errcode = '42501';
  end if;
  if new.discount_amount is distinct from old.discount_amount
     and not (public.is_station_owner(old.station_id)
       or public.station_permission(old.station_id, 'canApplyDiscounts')) then
    raise exception 'Permission insuffisante pour appliquer une remise.' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_guard_ticket_pricing_permissions on public.wash_tickets;
create trigger trg_guard_ticket_pricing_permissions
  before update of price, discount_amount on public.wash_tickets
  for each row execute function public.guard_ticket_pricing_permissions();

-- The discount RPC bypasses field triggers by design, so it checks its own grant.
do $$
declare
  v_definition text;
  v_old text := 'public.station_permission(v_ticket.station_id, ''canViewProfit'')';
  v_new text := 'public.station_permission(v_ticket.station_id, ''canApplyDiscounts'')';
begin
  v_definition := pg_get_functiondef('public.apply_ticket_discount(uuid,integer,text)'::regprocedure);
  if position(v_old in v_definition) > 0 then
    execute replace(v_definition, v_old, v_new);
  elsif position(v_new in v_definition) = 0 then
    raise exception 'Could not locate the discount permission check.';
  end if;
end;
$$;

-- Ticket payment RPC must honor the explicit collect grant, not just the role.
do $$
declare
  v_definition text;
  v_old text := E'public.is_station_owner(v_ticket.station_id)\n    or public.station_permission(v_ticket.station_id, ''canCloseCash'')\n    or exists (\n      select 1 from public.profiles p\n      where p.id = auth.uid() and p.role in (''manager'', ''cashier'')\n    )';
  v_new text := 'public.is_station_owner(v_ticket.station_id) or public.station_permission(v_ticket.station_id, ''canCollectPayments'')';
begin
  v_definition := pg_get_functiondef('public.pay_wash_ticket(uuid,text,integer,text,text)'::regprocedure);
  if position(v_old in v_definition) > 0 then
    execute replace(v_definition, v_old, v_new);
  elsif position(v_new in v_definition) = 0 then
    raise exception 'Could not locate the payment permission check.';
  end if;
end;
$$;

-- Atomic cash opening also respects the dedicated cash access permission.
do $$
declare
  v_definition text;
  v_old text := 'public.is_station_owner(p_station_id) or public.station_permission(p_station_id, ''canCloseCash'') or public.station_permission(p_station_id, ''canViewProfit'')';
  v_new text := 'public.is_station_owner(p_station_id) or public.station_permission(p_station_id, ''canAccessCash'')';
begin
  v_definition := pg_get_functiondef('public.open_cash_session(uuid,integer,text,text)'::regprocedure);
  if position(v_old in v_definition) > 0 then
    execute replace(v_definition, v_old, v_new);
  elsif position(v_new in v_definition) = 0 then
    raise exception 'Could not locate the cash-opening permission check.';
  end if;
end;
$$;
