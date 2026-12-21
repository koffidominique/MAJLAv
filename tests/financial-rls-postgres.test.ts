// @ts-nocheck
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const OWNER_A = '11111111-1111-4111-8111-111111111111';
const OWNER_B = '22222222-2222-4222-8222-222222222222';
const ADMIN = '33333333-3333-4333-8333-333333333333';
const MANAGER_A1 = '44444444-4444-4444-8444-444444444444';
const CASHIER_A1 = '55555555-5555-4555-8555-555555555555';
const STATION_A1 = '66666666-6666-4666-8666-666666666666';
const STATION_A2 = '77777777-7777-4777-8777-777777777777';
const STATION_B1 = '88888888-8888-4888-8888-888888888888';
const WASHER_A1 = '99999999-9999-4999-8999-999999999999';
const BAY_A1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TICKET_1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const TICKET_2 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const TICKET_B1 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const CLIENT_A1 = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

const bootstrapSchema = `
create schema if not exists auth;
create schema if not exists extensions;
create role authenticated;
create role anon;
create role service_role;

create table auth.users (
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb default '{}'::jsonb
);

create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text unique not null,
  phone text not null default '',
  city text not null default 'Abidjan',
  role text not null default 'owner',
  plan text not null default 'free_trial',
  status text not null default 'active',
  trial_starts_at timestamptz default now(),
  trial_ends_at timestamptz default (now() + interval '5 days'),
  owner_id uuid references public.profiles(id) on delete set null,
  onboarding_completed boolean not null default false,
  permissions jsonb default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.stations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  commune text not null default 'Cocody',
  city text not null default 'Abidjan',
  phone text not null default '',
  opening_hours text not null default '07:00 - 20:00',
  manager_name text not null default '',
  manager_phone text not null default '',
  commission_rate integer not null default 20,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  local_id text unique
);

create table public.bays (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references public.stations(id) on delete cascade,
  number integer not null,
  name text not null,
  type text not null default 'standard',
  status text not null default 'available',
  current_ticket_id uuid,
  assigned_washer_ids uuid[] not null default '{}',
  estimated_minutes integer not null default 30,
  started_at timestamptz,
  updated_at timestamptz not null default now(),
  local_id text unique
);

create table public.washers (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references public.stations(id) on delete cascade,
  full_name text not null,
  phone text not null default '',
  specialty text not null default 'Lavage complet',
  status text not null default 'disponible',
  commission_percent integer not null default 20,
  payroll_rule text not null default 'commission',
  fixed_monthly_salary integer,
  washes_today integer not null default 0,
  earned_today integer not null default 0,
  hired_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  local_id text unique
);

create table public.wash_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number text not null,
  station_id uuid not null references public.stations(id) on delete cascade,
  bay_id uuid references public.bays(id) on delete set null,
  plate_number text not null,
  client_name text not null,
  client_phone text not null default '',
  vehicle_type text not null default 'berline',
  formula_id text not null default 'complet',
  formula_name text not null default 'Lavage complet',
  price integer not null check (price >= 0),
  payment_method text not null default 'cash',
  paid boolean not null default false,
  status text not null default 'waiting',
  washer_ids uuid[] not null default '{}',
  notes text,
  estimated_minutes integer not null default 30,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  local_id text unique
);

create table public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references public.stations(id) on delete cascade,
  name text not null,
  category text not null default 'shampoing',
  quantity numeric(10,2) not null default 0,
  unit text not null default 'L',
  min_threshold numeric(10,2) not null default 5,
  unit_cost integer not null default 0,
  updated_at timestamptz not null default now(),
  local_id text unique
);

create table public.fleet_clients (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references public.stations(id) on delete cascade,
  plate_number text not null,
  name text not null,
  phone text not null default '',
  company text,
  washes_count integer not null default 0,
  free_washes_redeemed integer not null default 0,
  total_spent integer not null default 0,
  free_wash_threshold integer not null default 10,
  last_visit timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  local_id text unique,
  unique (station_id, plate_number)
);

create table public.daily_tasks (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references public.stations(id) on delete cascade,
  title text not null,
  description text not null default '',
  kind text not null default 'routine',
  completed boolean not null default false,
  completed_at timestamptz,
  icon text not null default 'sparkles',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  local_id text unique
);

create table public.cash_sessions (
  id uuid primary key default gen_random_uuid(),
  local_id text unique,
  station_id uuid not null references public.stations(id) on delete cascade,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  closure_date date not null default current_date,
  opening_float integer not null default 0 check (opening_float >= 0),
  actual_by_method jsonb not null default '{}'::jsonb,
  theoretical_by_method jsonb not null default '{}'::jsonb,
  expected_by_method jsonb not null default '{}'::jsonb,
  theoretical_total integer not null default 0,
  expected_total integer not null default 0,
  counted_total integer not null default 0,
  difference integer not null default 0,
  locked boolean not null default false,
  locked_by uuid references public.profiles(id) on delete set null,
  locked_at timestamptz,
  status text not null default 'open' check (status in ('open', 'closed')),
  closed_by text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  local_id text unique,
  station_id uuid not null references public.stations(id) on delete cascade,
  category text not null default 'other',
  label text not null,
  amount integer not null check (amount >= 0),
  payment_method text not null default 'cash',
  expense_date timestamptz not null default now(),
  washer_id uuid references public.washers(id) on delete set null,
  author_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.payroll_entries (
  id uuid primary key default gen_random_uuid(),
  local_id text unique,
  station_id uuid not null references public.stations(id) on delete cascade,
  washer_id uuid not null references public.washers(id) on delete cascade,
  period_start timestamptz not null default now(),
  period_end timestamptz not null default now(),
  gross_commission integer not null default 0,
  advance_amount integer not null default 0,
  net_pay integer not null default 0,
  status text not null default 'pending',
  paid_at timestamptz,
  payment_method text,
  receipt_number text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.manager_invites (
  id uuid primary key default gen_random_uuid(),
  local_id text unique,
  station_id uuid not null references public.stations(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  email text not null,
  role text not null check (role in ('manager', 'cashier')),
  permissions jsonb not null default '{}'::jsonb,
  status text not null default 'pending',
  invite_token text not null unique,
  token_hash text,
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  accepted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.subscription_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  current_plan text not null,
  requested_plan text not null,
  amount integer not null,
  payment_method text not null default 'cash',
  payment_reference text not null default 'REF',
  status text not null default 'pending',
  admin_note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  local_id text unique,
  updated_at timestamptz not null default now(),
  provider text default 'cash'
);

create table public.audit_entries (
  id uuid primary key default gen_random_uuid(),
  local_id text unique,
  station_id uuid references public.stations(id) on delete set null,
  ticket_id uuid,
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text not null,
  action text not null,
  label text not null,
  field text,
  old_value jsonb,
  new_value jsonb,
  reason text,
  amount integer,
  entity_type text,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.p1_json_amounts_sum(p_amounts jsonb)
returns integer language plpgsql immutable set search_path = public, pg_temp as $$
declare
  v_value jsonb;
  v_text text;
  v_total integer := 0;
begin
  if p_amounts is null or jsonb_typeof(p_amounts) <> 'object' then return 0; end if;
  for v_value in select value from jsonb_each(p_amounts) loop
    v_text := v_value #>> '{}';
    if v_text ~ '^-?[0-9]+$' then v_total := v_total + v_text::integer; end if;
  end loop;
  return v_total;
end;
$$;

create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select auth.uid() is not null and exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'
  );
$$;

create or replace function public.is_station_owner(p_station_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select p_station_id is not null and auth.uid() is not null and exists (
    select 1 from public.stations s where s.id = p_station_id and (s.owner_id = auth.uid() or public.is_super_admin())
  );
$$;

create or replace function public.station_permission(p_station_id uuid, p_permission text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((
    select (p.permissions ->> p_permission)::boolean
    from public.profiles p
    join public.stations s on s.owner_id = p.owner_id
    where p.id = auth.uid() and s.id = p_station_id
  ), false) or public.is_station_owner(p_station_id);
$$;

create or replace function public.p1_cash_closure_guard()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' and (old.status = 'closed' or old.locked) then
    raise exception 'Une clôture Z verrouillée est immuable.';
  end if;
  return new;
end;
$$;

create trigger trg_p1_cash_closure_guard before update on public.cash_sessions
  for each row execute function public.p1_cash_closure_guard();

create or replace function public.p1_prepare_cash_closure()
returns trigger language plpgsql as $$ begin return new; end; $$;
create trigger trg_p1_prepare_cash_closure before insert or update on public.cash_sessions
  for each row execute function public.p1_prepare_cash_closure();

alter table public.profiles enable row level security;
alter table public.stations enable row level security;
alter table public.bays enable row level security;
alter table public.washers enable row level security;
alter table public.wash_tickets enable row level security;
alter table public.inventory_items enable row level security;
alter table public.fleet_clients enable row level security;
alter table public.daily_tasks enable row level security;
alter table public.cash_sessions enable row level security;
alter table public.expenses enable row level security;
alter table public.payroll_entries enable row level security;
alter table public.audit_entries enable row level security;

create policy "profiles_update_own" on public.profiles for update using (id = auth.uid() or public.is_super_admin()) with check (id = auth.uid() or public.is_super_admin());
create policy "profiles_select_own" on public.profiles for select using (id = auth.uid() or owner_id = auth.uid() or public.is_super_admin());

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles, public.stations, public.bays, public.washers, public.wash_tickets, public.inventory_items, public.fleet_clients, public.daily_tasks, public.cash_sessions, public.expenses, public.payroll_entries, public.subscription_requests, public.audit_entries to authenticated;
`;

async function asUser(db, id) {
  await db.query(`select set_config('app.user_id', $1, false)`, [id ?? '']);
}

async function scalar(db, text, params = []) {
  const result = await db.query(text, params);
  return result.rows[0]?.[Object.keys(result.rows[0] ?? {})[0]];
}

async function setupDb() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.waitReady;
  await db.exec(bootstrapSchema);
  const migration = readFileSync('supabase/migrations/20261220000100_p0_financial_integrity_and_rls.sql', 'utf8');
  const phase1 = readFileSync('supabase/migrations/20261220000200_p1_phase1_block_direct_payment.sql', 'utf8');
  await db.exec(migration);
  // Confirm idempotency by replaying migration twice.
  await db.exec(migration);
  await db.exec(phase1);
  await db.exec(phase1);

  await db.exec(`
    insert into auth.users(id, email) values
      ('${OWNER_A}', 'ownerA@lavepro.ci'),
      ('${OWNER_B}', 'ownerB@lavepro.ci'),
      ('${ADMIN}', 'admin@lavepro.ci'),
      ('${MANAGER_A1}', 'mgrA1@lavepro.ci'),
      ('${CASHIER_A1}', 'cashA1@lavepro.ci');

    insert into public.profiles(id, full_name, email, role, plan, status, owner_id, permissions) values
      ('${OWNER_A}', 'Owner A', 'ownerA@lavepro.ci', 'owner', 'pro', 'active', null, '{}'::jsonb),
      ('${OWNER_B}', 'Owner B', 'ownerB@lavepro.ci', 'owner', 'free_trial', 'active', null, '{}'::jsonb),
      ('${ADMIN}', 'Super Admin', 'admin@lavepro.ci', 'super_admin', 'pro', 'active', null, '{}'::jsonb),
      ('${MANAGER_A1}', 'Manager A1', 'mgrA1@lavepro.ci', 'manager', 'pro', 'active', '${OWNER_A}', '{"canCloseCash":true,"canViewProfit":true,"canDeleteTickets":true,"canManageTeam":true}'::jsonb),
      ('${CASHIER_A1}', 'Cashier A1', 'cashA1@lavepro.ci', 'cashier', 'pro', 'active', '${OWNER_A}', '{"canCloseCash":false,"canViewProfit":false,"canDeleteTickets":false,"canManageTeam":false}'::jsonb);

    insert into public.stations(id, owner_id, name, commune) values
      ('${STATION_A1}', '${OWNER_A}', 'Station A1', 'Cocody'),
      ('${STATION_A2}', '${OWNER_A}', 'Station A2', 'Yopougon'),
      ('${STATION_B1}', '${OWNER_B}', 'Station B1', 'Marcory');

    insert into public.station_memberships(user_id, station_id, role) values
      ('${MANAGER_A1}', '${STATION_A1}', 'manager'),
      ('${CASHIER_A1}', '${STATION_A1}', 'cashier');

    insert into public.bays(id, station_id, number, name, status) values
      ('${BAY_A1}', '${STATION_A1}', 1, 'Baie 1', 'occupied');

    insert into public.washers(id, station_id, full_name, commission_percent, payroll_rule) values
      ('${WASHER_A1}', '${STATION_A1}', 'Kouadio', 20, 'commission');

    insert into public.fleet_clients(id, station_id, plate_number, name, washes_count, total_spent) values
      ('${CLIENT_A1}', '${STATION_A1}', '1234AB01', 'Client Fidèle', 2, 6000);

    insert into public.wash_tickets(id, ticket_number, station_id, bay_id, plate_number, client_name, price, discount_amount, payment_method, paid, status, washer_ids) values
      ('${TICKET_1}', 'LV-0001', '${STATION_A1}', '${BAY_A1}', '1234AB01', 'Client 1', 5000, 0, 'cash', false, 'washing', array['${WASHER_A1}']::uuid[]),
      ('${TICKET_2}', 'LV-0002', '${STATION_A1}', null, '5678CD01', 'Client 2', 3000, 0, 'cash', false, 'waiting', array['${WASHER_A1}']::uuid[]),
      ('${TICKET_B1}', 'LV-0001', '${STATION_B1}', null, '9999ZZ01', 'Client B', 4000, 0, 'cash', false, 'waiting', '{}'::uuid[]);

    update public.bays set current_ticket_id = '${TICKET_1}', assigned_washer_ids = array['${WASHER_A1}']::uuid[] where id = '${BAY_A1}';
  `);

  return db;
}

test('Phase 1 — Ticket uniqueness, discount, idempotent payment, refund & commission reversal', async () => {
  const db = await setupDb();
  try {
    // 1. Same ticket number in SAME station rejected; different station allowed (already seeded).
    await assert.rejects(
      db.query(`insert into public.wash_tickets(ticket_number, station_id, plate_number, client_name, price) values ('LV-0001', '${STATION_A1}', '0001AA01', 'Dup', 2000)`),
      /unique|duplicate/i,
    );

    // 2. Apply discount before payment (1000 FCFA on 5000 FCFA -> 4000 FCFA net).
    await asUser(db, OWNER_A);
    const discounted = await scalar(db, `select public.apply_ticket_discount($1, 1000, 'Remise client fidèle')`, [TICKET_1]);
    assert.equal(discounted.ticket.discount_amount, 1000);

    // 3. Reject overpayment & underpayment.
    await assert.rejects(
      db.query(`select public.pay_wash_ticket($1, 'cash', 5000, null, 'idem-over')`, [TICKET_1]),
      /dépasse/i,
    );
    await assert.rejects(
      db.query(`select public.pay_wash_ticket($1, 'cash', 3000, null, 'idem-under')`, [TICKET_1]),
      /partiel/i,
    );

    // 4. Pay exact net amount (4000 FCFA) & replay same idempotency key.
    const pay1 = await scalar(db, `select public.pay_wash_ticket($1, 'cash', 4000, null, 'idem-pay-1')`, [TICKET_1]);
    assert.equal(pay1.duplicate, false);
    assert.equal(pay1.payment.amount, 4000);
    assert.equal(pay1.payment.status, 'confirmed');
    const pay1Replay = await scalar(db, `select public.pay_wash_ticket($1, 'cash', 4000, null, 'idem-pay-1')`, [TICKET_1]);
    assert.equal(pay1Replay.duplicate, true);
    assert.equal(pay1Replay.payment.id, pay1.payment.id);
    assert.equal(await scalar(db, `select count(*)::int from public.payments where ticket_id = $1`, [TICKET_1]), 1);

    // 5. Reject direct discount/cancel/mutation on paid ticket.
    await assert.rejects(
      db.query(`select public.apply_ticket_discount($1, 500, 'Trop tard')`, [TICKET_1]),
      /déjà encaissé/i,
    );
    await assert.rejects(
      db.query(`select public.cancel_wash_ticket($1, 'Tentative annulation')`, [TICKET_1]),
      /remboursement/i,
    );
    await assert.rejects(
      db.query(`update public.wash_tickets set price = 100 where id = $1`, [TICKET_1]),
      /protégé/i,
    );
    await assert.rejects(
      db.query(`update public.payments set amount = 100 where id = $1`, [pay1.payment.id]),
      /immuable|arbitrairement/i,
    );

    // 6. Complete paid ticket -> commission = 20% of NET (4000) = 800 FCFA, calculated once!
    const comp1 = await scalar(db, `select public.complete_wash_ticket($1)`, [TICKET_1]);
    assert.equal(comp1.already_completed, false);
    const comp1Replay = await scalar(db, `select public.complete_wash_ticket($1)`, [TICKET_1]);
    assert.equal(comp1Replay.already_completed, true);
    assert.equal(await scalar(db, `select earned_today from public.washers where id = $1`, [WASHER_A1]), 800);
    assert.equal(await scalar(db, `select count(*)::int from public.commission_entries where ticket_id = $1 and entry_kind = 'accrual'`, [TICKET_1]), 1);
    assert.equal(await scalar(db, `select total_spent from public.fleet_clients where id = $1`, [CLIENT_A1]), 10000);

    // 7. Refund confirmed payment -> cancels ticket, reverses unpaid commission & logs cash movement + audit.
    const refund = await scalar(db, `select public.refund_payment($1, 'Erreur caisse client')`, [pay1.payment.id]);
    assert.equal(refund.payment.status, 'refunded');
    assert.equal(await scalar(db, `select status from public.wash_tickets where id = $1`, [TICKET_1]), 'cancelled');
    assert.equal(await scalar(db, `select earned_today from public.washers where id = $1`, [WASHER_A1]), 0);
    assert.equal(await scalar(db, `select status from public.commission_entries where ticket_id = $1 and entry_kind = 'accrual'`, [TICKET_1]), 'reversed');
    assert.equal(await scalar(db, `select count(*)::int from public.commission_entries where ticket_id = $1 and entry_kind = 'reversal'`, [TICKET_1]), 1);
    assert.equal(await scalar(db, `select count(*)::int from public.audit_entries where action = 'payment_refunded'`), 1);

    // 8. Paid commission cannot be mutated/deleted even by owner.
    await db.query(`insert into public.commission_entries(station_id, ticket_id, washer_id, ticket_net_amount, commission_percent, share_count, amount, status, entry_kind)
      values ($1, $2, $3, 3000, 20, 1, 600, 'paid', 'accrual')`, [STATION_A1, TICKET_2, WASHER_A1]);
    await assert.rejects(
      db.query(`update public.commission_entries set amount = 999 where ticket_id = $1`, [TICKET_2]),
      /payée est immuable/i,
    );
  } finally {
    await db.close();
  }
});

test('Phase 1 — Single open cash session & accurate net cash closure with expenses', async () => {
  const db = await setupDb();
  try {
    await asUser(db, OWNER_A);

    // Open session with 10,000 FCFA float; duplicate replay returns same session.
    const open1 = await scalar(db, `select public.open_cash_session($1, 10000, 'Matin', 'cash-open-1')`, [STATION_A1]);
    assert.equal(open1.duplicate, false);
    const openReplay = await scalar(db, `select public.open_cash_session($1, 10000, 'Matin', 'cash-open-1')`, [STATION_A1]);
    assert.equal(openReplay.duplicate, true);
    assert.equal(openReplay.session.id, open1.session.id);

    // Opening a second session with different key MUST fail.
    await assert.rejects(
      db.query(`select public.open_cash_session($1, 5000, 'Double', 'cash-open-2')`, [STATION_A1]),
      /déjà ouverte/i,
    );

    // Discount ticket 1 (5000 - 1000 = 4000 net), pay in cash, add 1500 FCFA cash expense.
    await db.query(`select public.apply_ticket_discount($1, 1000, 'Remise test')`, [TICKET_1]);
    await db.query(`select public.pay_wash_ticket($1, 'cash', 4000, null, 'cash-pay-1')`, [TICKET_1]);
    await db.query(`insert into public.expenses(station_id, label, amount, payment_method, expense_date) values ($1, 'Savon', 1500, 'cash', now())`, [STATION_A1]);

    // Expected cash = opening (10000) + net sales (4000) - cash expense (1500) = 12500!
    const closed = await scalar(db, `select public.close_cash_session($1, '{"cash":12000}'::jsonb, 'Clôture soir')`, [open1.session.id]);
    assert.equal(closed.session.status, 'closed');
    assert.equal(closed.session.theoretical_total, 4000);
    assert.equal(closed.session.expected_total, 12500);
    assert.equal(closed.session.counted_total, 12000);
    assert.equal(closed.session.difference, -500);

    // Re-closing returns idempotent duplicate without mutating locked closure.
    const closedReplay = await scalar(db, `select public.close_cash_session($1, '{"cash":99999}'::jsonb, 'Tamper')`, [open1.session.id]);
    assert.equal(closedReplay.duplicate, true);
    assert.equal(closedReplay.session.counted_total, 12000);

    // Direct update on cash_movements rejected (append-only).
    await assert.rejects(
      db.query(`delete from public.cash_movements where station_id = $1`, [STATION_A1]),
      /append-only/i,
    );

    // Server-side dashboard metrics RPC returns accurate net totals.
    const metrics = await scalar(db, `select public.get_station_dashboard_metrics($1, now() - interval '1 day', now() + interval '1 day')`, [STATION_A1]);
    assert.equal(metrics.revenue_net, 4000);
    assert.equal(metrics.discounts_total, 1000);
    assert.equal(metrics.tickets_paid, 1);
  } finally {
    await db.close();
  }
});

test('Phase 3 & 4 — Multi-station RLS isolation, trial tampering block & subscription price guard', async () => {
  const db = await setupDb();
  try {
    // 1. Manager A1 can access STATION_A1, NOT STATION_A2 (same owner!), NOT STATION_B1 (other owner!).
    await asUser(db, MANAGER_A1);
    assert.equal(await scalar(db, `select public.can_access_station($1)`, [STATION_A1]), true);
    assert.equal(await scalar(db, `select public.can_access_station($1)`, [STATION_A2]), false);
    assert.equal(await scalar(db, `select public.can_access_station($1)`, [STATION_B1]), false);

    // 2. Owner A cannot read or pay Owner B's ticket.
    await asUser(db, OWNER_A);
    assert.equal(await scalar(db, `select public.can_access_station($1)`, [STATION_B1]), false);
    await assert.rejects(
      db.query(`select public.pay_wash_ticket($1, 'cash', 4000, null, 'cross-tenant')`, [TICKET_B1]),
      /Accès refusé/i,
    );

    // 3. Cashier cannot delete bays, cancel tickets, refund payments or escalate trial/permissions.
    await asUser(db, CASHIER_A1);
    await assert.rejects(
      db.query(`select public.cancel_wash_ticket($1, 'Pas autorisé')`, [TICKET_2]),
      /Permission insuffisante/i,
    );
    await assert.rejects(
      db.query(`select public.open_cash_session($1, 0, 'Nope', 'cash-no')`, [STATION_A1]),
      /Permission insuffisante/i,
    );
    await assert.rejects(
      db.query(`select public.apply_ticket_discount($1, 500, 'Nope')`, [TICKET_2]),
      /Permission insuffisante/i,
    );

    // 4. Owner B cannot tamper with trial_ends_at or plan or create a underpriced subscription request.
    await asUser(db, OWNER_B);
    await db.exec('set role authenticated');
    await assert.rejects(
      db.query(`update public.profiles set trial_ends_at = now() + interval '365 days' where id = '${OWNER_B}'`),
      /protégés côté serveur/i,
    );
    await assert.rejects(
      db.query(`update public.profiles set plan = 'pro' where id = '${OWNER_B}'`),
      /protégés côté serveur/i,
    );
    await assert.rejects(
      db.query(`insert into public.subscription_requests(user_id, current_plan, requested_plan, amount, payment_method, payment_reference, status)
        values ('${OWNER_B}', 'free_trial', 'pro', 100, 'cash', 'CSH-CHEAP', 'pending')`),
      /Montant incohérent/i,
    );
    await db.exec('reset role');

    // 5. Expired trial blocks new financial operations while preserving data.
    await asUser(db, null);
    await db.query(`update public.profiles set status = 'expired', trial_ends_at = now() - interval '1 hour' where id = '${OWNER_B}'`);
    await asUser(db, OWNER_B);
    await assert.rejects(
      db.query(`select public.pay_wash_ticket($1, 'cash', 4000, null, 'expired-pay')`, [TICKET_B1]),
      /expiré/i,
    );
    // Data is strictly preserved!
    assert.equal(await scalar(db, `select count(*)::int from public.wash_tickets where id = $1`, [TICKET_B1]), 1);
  } finally {
    await db.close();
  }
});

test('Phase 1 lot 1 — encaissement bloqué en CRUD direct, espèces imposées, ledger RPC idempotent', async () => {
  const db = await setupDb();
  try {
    await asUser(db, OWNER_A);

    // 1. Paid transition by direct UPDATE (offline-queue style) is rejected by SQL.
    await assert.rejects(
      db.query(`update public.wash_tickets set paid = true, payment_method = 'cash' where id = $1`, [TICKET_1]),
      /pay_wash_ticket/,
    );
    assert.equal(await scalar(db, `select paid from public.wash_tickets where id = $1`, [TICKET_1]), false);

    // 2. Inserting a ticket already paid is rejected too.
    await assert.rejects(
      db.query(
        `insert into public.wash_tickets(id, ticket_number, station_id, plate_number, client_name, price, paid)
         values ('ffffffff-ffff-4fff-8fff-fffffffffff1', 'LV-999', $1, '1111AA01', 'Client X', 1000, true)`,
        [STATION_A1],
      ),
      /pay_wash_ticket/,
    );
    assert.equal(await scalar(db, `select count(*)::int from public.wash_tickets where station_id = $1`, [STATION_A1]), 2);

    // 3. Non-cash methods are refused before any ledger write.
    await assert.rejects(
      db.query(`select public.pay_wash_ticket($1, 'wave', null, null, 'pay-wave-1')`, [TICKET_1]),
      /espèces/,
    );
    assert.equal(await scalar(db, `select count(*)::int from public.payments`), 0);

    // 4. Cash payment through the RPC writes payment + cash movement + audit atomically.
    const paid = await scalar(db, `select public.pay_wash_ticket($1, 'cash', null, null, 'pay:offline-1')`, [TICKET_1]);
    assert.equal(paid.duplicate, false);
    assert.equal(paid.ticket.paid, true);
    assert.equal(await scalar(db, `select count(*)::int from public.payments where ticket_id = $1 and status = 'confirmed'`, [TICKET_1]), 1);
    assert.equal(await scalar(db, `select count(*)::int from public.cash_movements where idempotency_key = 'cm:pay:' || (select id::text from public.payments where ticket_id = $1 limit 1)`, [TICKET_1]), 1);
    assert.equal(await scalar(db, `select count(*)::int from public.audit_entries where ticket_id = $1 and action = 'ticket_paid'`, [TICKET_1]), 1);

    // 5. Replaying the same idempotency key (sync retry) returns duplicate, no double ledger.
    const replay = await scalar(db, `select public.pay_wash_ticket($1, 'cash', null, null, 'pay:offline-1')`, [TICKET_1]);
    assert.equal(replay.duplicate, true);
    assert.equal(await scalar(db, `select count(*)::int from public.payments where ticket_id = $1`, [TICKET_1]), 1);

    // 6. A paid ticket stays immutable to direct edits.
    await assert.rejects(
      db.query(`update public.wash_tickets set price = 1 where id = $1`, [TICKET_1]),
      /encaissé est protégé/,
    );

    // 7. Normal (non-financial) direct updates on unpaid tickets keep working
    //    so the offline queue can still replay status/notes changes.
    await db.query(`update public.wash_tickets set status = 'washing' where id = $1`, [TICKET_2]);
    assert.equal(await scalar(db, `select status from public.wash_tickets where id = $1`, [TICKET_2]), 'washing');
  } finally {
    await db.close();
  }
});

test('Phase 1 lot 4 — get_station_dashboard_metrics exposes the full client contract', async () => {
  const db = await setupDb();
  try {
    await asUser(db, OWNER_A);

    // Ticket 1: 5000 - 1000 discount, paid cash. Ticket 2: paid then refunded.
    await db.query(`select public.apply_ticket_discount($1, 1000, 'Remise test')`, [TICKET_1]);
    await db.query(`select public.pay_wash_ticket($1, 'cash', null, null, 'pay:dashboard-1')`, [TICKET_1]);
    await db.query(`insert into public.expenses(station_id, label, amount, payment_method, expense_date) values ($1, 'Savon', 1500, 'cash', now())`, [STATION_A1]);
    await db.query(`select public.pay_wash_ticket($1, 'cash', null, null, 'pay:dashboard-2')`, [TICKET_2]);
    const pay2 = await scalar(db, `select id from public.payments where ticket_id = $1`, [TICKET_2]);
    await db.query(`select public.refund_payment($1, 'Erreur de saisie', 'refund:dashboard-2')`, [pay2]);

    const m = await scalar(db, `select public.get_station_dashboard_metrics($1, now() - interval '1 day', now() + interval '1 day')`, [STATION_A1]);
    for (const key of [
      'station_id', 'from', 'to',
      'tickets_total', 'tickets_completed', 'tickets_paid', 'tickets_cancelled',
      'gross_revenue', 'discounts_total', 'net_revenue', 'revenue_net', 'revenue_unpaid',
      'refunds_total', 'expenses_total', 'commissions_total', 'net_profit_estimate',
      'by_method',
    ]) {
      assert.ok(Object.hasOwn(m, key), `clé manquante : ${key}`);
    }

    assert.equal(m.station_id, STATION_A1);
    assert.equal(m.tickets_total, 2); // station A only (ticket B1 belongs to station B)
    assert.equal(m.tickets_paid, 1); // refunded ticket is no longer paid
    assert.equal(m.tickets_cancelled, 1);
    assert.equal(m.gross_revenue, 5000);
    assert.equal(m.net_revenue, 4000);
    assert.equal(m.revenue_net, 4000);
    assert.equal(m.revenue_unpaid, 0);
    assert.equal(m.discounts_total, 1000);
    assert.equal(m.refunds_total, 3000);
    assert.equal(m.expenses_total, 1500);
    assert.equal(m.commissions_total, 0);
    assert.equal(m.net_profit_estimate, 4000 - 1500 - 0);
    assert.equal(m.by_method.cash, 4000);
  } finally {
    await db.close();
  }
});
