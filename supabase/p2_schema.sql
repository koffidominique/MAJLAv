-- LavePro CI · P2 notifications, flottes, exports/audit and ticket adjustments.
-- Idempotent migration. Run after schema.sql and p1_schema.sql.

alter table public.wash_tickets add column if not exists local_id text;
alter table public.wash_tickets add column if not exists original_price integer;
alter table public.wash_tickets add column if not exists discount_amount integer not null default 0;
alter table public.wash_tickets add column if not exists ready_at timestamptz;
alter table public.wash_tickets add column if not exists cancelled_at timestamptz;
alter table public.wash_tickets add column if not exists cancel_reason text;
alter table public.wash_tickets add column if not exists updated_at timestamptz not null default now();
create unique index if not exists idx_tickets_local_id_p2 on public.wash_tickets(local_id);

create table if not exists public.fleet_accounts (
  id uuid primary key default gen_random_uuid(),
  local_id text unique,
  station_id uuid not null references public.stations(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  contact_name text not null default '',
  phone text not null default '',
  email text,
  plate_numbers text[] not null default '{}',
  monthly_amount integer not null default 0 check (monthly_amount >= 0),
  billing_day integer not null default 1 check (billing_day between 1 and 28),
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.fleet_invoices (
  id uuid primary key default gen_random_uuid(),
  local_id text unique,
  fleet_account_id uuid not null references public.fleet_accounts(id) on delete cascade,
  station_id uuid not null references public.stations(id) on delete cascade,
  invoice_number text not null unique,
  period_start date not null,
  period_end date not null,
  due_date date not null,
  amount integer not null check (amount >= 0),
  status text not null default 'issued' check (status in ('draft', 'issued', 'paid', 'overdue')),
  ticket_ids uuid[] not null default '{}',
  issued_at timestamptz,
  paid_at timestamptz,
  payment_method text check (payment_method in ('cash', 'wave', 'orange_money', 'mtn_momo', 'moov_money')),
  receipt_number text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.audit_entries (
  id uuid primary key default gen_random_uuid(),
  local_id text unique,
  -- Network subscription events have no station. Station deletion keeps the
  -- audit row and clears only the technical station reference.
  station_id uuid references public.stations(id) on delete set null,
  ticket_id uuid references public.wash_tickets(id) on delete set null,
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text not null,
  action text not null check (action in (
    'ticket_created', 'ticket_cancelled', 'ticket_status_changed', 'ticket_paid',
    'ticket_price_changed', 'ticket_discount', 'pricing_changed',
    'fleet_invoice_issued', 'fleet_invoice_paid', 'plan_changed',
    'subscription_approved', 'subscription_rejected', 'subscription_activated',
    'payment_verified', 'payment_failed', 'cash_request_pending',
    'cash_webmaster_notified', 'cash_payment_confirmed', 'cash_request_rejected',
    'cash_reference_issued', 'cash_reference_revealed', 'cash_reference_transmitted',
    'cash_reference_revoked', 'cash_reference_attempt', 'cash_reference_failed',
    'cash_reference_expired', 'cash_subscription_activated'
  )),
  label text not null,
  field text,
  old_value jsonb,
  new_value jsonb,
  reason text,
  amount integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  entity_type text,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists idx_fleet_accounts_station on public.fleet_accounts(station_id, created_at desc);
create index if not exists idx_fleet_invoices_station_status on public.fleet_invoices(station_id, status, due_date);
create index if not exists idx_fleet_invoices_account_period on public.fleet_invoices(fleet_account_id, period_start);
create index if not exists idx_audit_station_date on public.audit_entries(station_id, created_at desc);
create index if not exists idx_audit_ticket on public.audit_entries(ticket_id);

create or replace function public.p2_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Audit is append-only. The sole exception is the technical ON DELETE SET NULL
-- transition caused by removing a station, ticket, or user profile; no business
-- field may change and the referenced row must already be deleted.
create or replace function public.prevent_audit_log_mutation()
returns trigger language plpgsql set search_path = public, pg_catalog, pg_temp as $$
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

do $$
declare table_name text;
begin
  foreach table_name in array array['fleet_accounts', 'fleet_invoices'] loop
    execute format('drop trigger if exists trg_p2_touch on public.%I', table_name);
    execute format('create trigger trg_p2_touch before update on public.%I for each row execute function public.p2_touch_updated_at()', table_name);
  end loop;
  -- Audit entries are append-only; a timestamp trigger would violate that contract.
  drop trigger if exists trg_p2_touch on public.audit_entries;
  drop trigger if exists trg_p1_audit_immutable on public.audit_entries;
end;
$$;
drop trigger if exists trg_audit_entries_immutable on public.audit_entries;
create trigger trg_audit_entries_immutable before update or delete on public.audit_entries
for each row execute function public.prevent_audit_log_mutation();

-- A fleet invoice can only be settled in cash by the current cash-only workflow.
create or replace function public.protect_fleet_invoice_payment()
returns trigger language plpgsql as $$
begin
  if new.status = 'paid' and old.status is distinct from 'paid' and new.payment_method is distinct from 'cash' then
    raise exception 'Les factures flottes sont encaissées en espèces.';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_protect_fleet_invoice_payment on public.fleet_invoices;
create trigger trg_protect_fleet_invoice_payment before update on public.fleet_invoices
for each row execute function public.protect_fleet_invoice_payment();

alter table public.fleet_accounts enable row level security;
alter table public.fleet_invoices enable row level security;
alter table public.audit_entries enable row level security;

drop policy if exists "fleet_accounts_select_station" on public.fleet_accounts;
create policy "fleet_accounts_select_station" on public.fleet_accounts for select using (public.can_access_station(station_id));
drop policy if exists "fleet_accounts_insert_station" on public.fleet_accounts;
create policy "fleet_accounts_insert_station" on public.fleet_accounts for insert with check (public.can_access_station(station_id));
drop policy if exists "fleet_accounts_update_station" on public.fleet_accounts;
create policy "fleet_accounts_update_station" on public.fleet_accounts for update using (public.can_access_station(station_id)) with check (public.can_access_station(station_id));
drop policy if exists "fleet_accounts_delete_owner" on public.fleet_accounts;
create policy "fleet_accounts_delete_owner" on public.fleet_accounts for delete using (public.is_station_owner(station_id));

drop policy if exists "fleet_invoices_select_station" on public.fleet_invoices;
create policy "fleet_invoices_select_station" on public.fleet_invoices for select using (public.can_access_station(station_id));
drop policy if exists "fleet_invoices_insert_station" on public.fleet_invoices;
create policy "fleet_invoices_insert_station" on public.fleet_invoices for insert with check (public.can_access_station(station_id));
drop policy if exists "fleet_invoices_update_station" on public.fleet_invoices;
create policy "fleet_invoices_update_station" on public.fleet_invoices for update using (public.can_access_station(station_id)) with check (public.can_access_station(station_id));
drop policy if exists "fleet_invoices_delete_owner" on public.fleet_invoices;
create policy "fleet_invoices_delete_owner" on public.fleet_invoices for delete using (public.is_station_owner(station_id));

drop policy if exists "audit_entries_select_station" on public.audit_entries;
drop policy if exists "audit_entries_select_owner_webmaster" on public.audit_entries;
create policy "audit_entries_select_station" on public.audit_entries for select using (
  public.is_super_admin() or public.is_station_owner(station_id)
  or (station_id is null and actor_id = auth.uid())
);
drop policy if exists "audit_entries_insert_station" on public.audit_entries;
drop policy if exists "audit_entries_insert_station_actor" on public.audit_entries;
create policy "audit_entries_insert_station_actor" on public.audit_entries for insert with check (
  station_id is not null and public.can_access_station(station_id) and actor_id = auth.uid()
);
-- Audit is append-only at both RLS and trigger level.
drop policy if exists "audit_entries_update_owner" on public.audit_entries;
drop policy if exists "audit_entries_delete_owner" on public.audit_entries;

revoke all on public.fleet_accounts, public.fleet_invoices from anon;
grant select, insert, update, delete on public.fleet_accounts, public.fleet_invoices to authenticated;
revoke all on public.audit_entries from public, anon, authenticated;
grant select, insert on public.audit_entries to authenticated;
grant all on public.audit_entries to service_role;
revoke update, delete on public.audit_entries from public, anon, authenticated;

-- Realtime remains opt-in and is still filtered by the policies above.
do $$
declare table_name text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach table_name in array array['fleet_accounts', 'fleet_invoices', 'audit_entries'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = table_name) then
        execute format('alter publication supabase_realtime add table public.%I', table_name);
      end if;
    end loop;
  end if;
end;
$$;
