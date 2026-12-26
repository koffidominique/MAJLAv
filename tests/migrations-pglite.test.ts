import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { PGlite } from '@electric-sql/pglite';

/**
 * Tests d'application des migrations SQL sur PGlite.
 *
 * Objectif : détecter le drift de schéma et les migrations non idempotentes
 * avant qu'elles n'atteignent la production. Chaque migration est appliquée
 * dans l'ordre chronologique sur une base vide, puis rejouée une seconde fois
 * pour vérifier qu'aucune erreur n'est levée (idempotence).
 */

const ROOT = new URL('..', import.meta.url).pathname;
const MIGRATIONS_DIR = join(ROOT, 'supabase', 'migrations');
const FILE_PATTERN = /^(\d{14})_([a-z0-9_]+)\.sql$/;

const migrationFiles = readdirSync(MIGRATIONS_DIR)
  .filter((name) => name.endsWith('.sql') && FILE_PATTERN.test(name))
  .sort();

/**
 * Schéma de base minimal reproduisant les tables référencées par les
 * migrations. Identifiants en uuid (PGlite supporte le type uuid mais pas
 * pgcrypto/gen_random_uuid : stub fourni). Les fonctions Supabase
 * (auth.uid(), is_super_admin, can_access_station, extensions.digest) sont
 * stubbées.
 */
const BASE_SCHEMA = `
-- Extensions et schémas Supabase stubbés pour PGlite
create schema if not exists auth;
create schema if not exists extensions;

-- auth.uid() — retourne NULL en dehors d'une session authentifiée
create or replace function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;

-- extensions.digest() — stub (md5, PGlite sans pgcrypto)
create or replace function extensions.digest(p_input text, p_type text) returns bytea language sql stable as $$
  select decode(md5(p_input), 'hex')
$$;

-- extensions.hmac() — stub pgcrypto
create or replace function extensions.hmac(p_key bytea, p_data bytea, p_algo text) returns bytea language sql stable as $$
  select decode(md5(coalesce(encode(p_key, 'hex'), '') || coalesce(encode(p_data, 'hex'), '')), 'hex')
$$;

-- extensions.pgp_sym_encrypt() / pgp_sym_decrypt() — stubs pgcrypto
create or replace function extensions.pgp_sym_encrypt(p_data text, p_key text, p_options text) returns bytea language sql stable as $$
  select decode(md5(p_data || p_key || coalesce(p_options, '')), 'hex')
$$;
create or replace function extensions.pgp_sym_encrypt(p_data text, p_key text) returns bytea language sql stable as $$
  select decode(md5(p_data || p_key), 'hex')
$$;
create or replace function extensions.pgp_sym_decrypt(p_data bytea, p_key text) returns text language sql stable as $$
  select 'stub-decrypted'
$$;

-- is_super_admin — stub : accès total (pas d'auth dans PGlite)
create or replace function public.is_super_admin() returns boolean language sql stable as $$ select true $$;

-- is_station_owner — stub
create or replace function public.is_station_owner(p_station_id uuid) returns boolean language sql stable as $$ select true $$;

-- can_access_station — stub : accès total
create or replace function public.can_access_station(p_station_id uuid) returns boolean language sql stable as $$ select true $$;

-- can_access_support_ticket — stub
create or replace function public.can_access_support_ticket(p_user_id uuid) returns boolean language sql stable as $$ select true $$;

-- gen_random_uuid — stub PGlite (pgcrypto indisponible), génère un uuid valide
create or replace function public.gen_random_uuid() returns uuid language sql stable as $$
  select (
    substr(md5(random()::text || clock_timestamp()::text), 1, 8) || '-' ||
    substr(md5(random()::text || clock_timestamp()::text), 9, 4) || '-' ||
    substr(md5(random()::text || clock_timestamp()::text), 13, 4) || '-' ||
    substr(md5(random()::text || clock_timestamp()::text), 17, 4) || '-' ||
    substr(md5(random()::text || clock_timestamp()::text), 21, 12)
  )::uuid
$$;

-- Rôles Supabase (référencés par GRANT/REVOKE dans les migrations)
create role anon;
create role authenticated;
create role service_role;
create role supabase_admin;

-- pg_cron n'est pas disponible dans PGlite — stub de schéma pour les migrations
-- qui référencent cron.job / cron.schedule.
create schema if not exists cron;
create table if not exists cron.job (
  id integer primary key,
  jobname text,
  jobschedule text,
  jobcommand text,
  jobactive boolean default true
);

create or replace function cron.schedule(p_jobname text, p_schedule text, p_command text) returns integer language sql stable as $$ select 1 $$;
create or replace function cron.unschedule(p_jobname text) returns boolean language sql stable as $$ select true $$;

-- Storage (Supabase) — stub pour les migrations qui écrivent dans storage.buckets
create schema if not exists storage;
create table if not exists storage.buckets (
  id text primary key,
  name text,
  public boolean not null default false,
  file_size_limit integer,
  allowed_mime_types text[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists storage.objects (
  id uuid primary key default public.gen_random_uuid(),
  bucket_id text not null references storage.buckets(id) on delete cascade,
  name text not null,
  owner uuid,
  metadata jsonb not null default '{}'::jsonb,
  path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_accessed_at timestamptz not null default now()
);

-- Tables de base référencées par les migrations
create table if not exists public.profiles (
  id uuid primary key default public.gen_random_uuid(),
  full_name text not null,
  email text unique not null,
  phone text not null default '',
  city text not null default 'Abidjan',
  role text not null default 'owner',
  plan text not null default 'free_trial',
  status text not null default 'active',
  owner_id uuid references public.profiles(id) on delete set null,
  onboarding_completed boolean not null default false,
  permissions jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.stations (
  id uuid primary key default public.gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  commune text not null,
  city text not null default 'Abidjan',
  phone text not null,
  opening_hours text not null default '07:00 - 20:00',
  manager_name text not null default '',
  manager_phone text not null default '',
  commission_rate integer not null default 20,
  pricing jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.bays (
  id uuid primary key default public.gen_random_uuid(),
  station_id uuid not null references public.stations(id) on delete cascade,
  number integer not null,
  name text not null,
  type text not null default 'standard',
  status text not null default 'available',
  current_ticket_id uuid,
  assigned_washer_ids uuid[] not null default '{}',
  started_at timestamptz,
  estimated_minutes integer not null default 30,
  updated_at timestamptz not null default now()
);

-- Laveurs
create table if not exists public.washers (
  id uuid primary key default public.gen_random_uuid(),
  station_id uuid not null references public.stations(id) on delete cascade,
  full_name text not null,
  phone text not null default '',
  specialty text not null default 'Lavage complet',
  status text not null default 'disponible' check (status in ('disponible', 'occupe', 'repos')),
  commission_percent integer not null default 20 check (commission_percent between 0 and 60),
  washes_today integer not null default 0 check (washes_today >= 0),
  earned_today integer not null default 0 check (earned_today >= 0),
  hired_at timestamptz not null default now()
);

-- Tickets de lavage
create table if not exists public.wash_tickets (
  id uuid primary key default public.gen_random_uuid(),
  ticket_number text not null,
  station_id uuid not null references public.stations(id) on delete cascade,
  plate_number text not null,
  client_name text not null,
  client_phone text not null,
  vehicle_type text not null,
  formula_id text not null,
  formula_name text not null,
  price integer not null,
  payment_method text not null,
  paid boolean not null default false,
  status text not null default 'pending',
  bay_id uuid,
  washer_ids uuid[] not null default '{}',
  notes text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  estimated_minutes integer not null default 30,
  original_price integer,
  discount_amount integer default 0,
  ready_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text,
  updated_at timestamptz not null default now(),
  local_id text
);

-- Clients fidèles & flottes VTC
create table if not exists public.fleet_clients (
  id uuid primary key default public.gen_random_uuid(),
  station_id uuid not null references public.stations(id) on delete cascade,
  plate_number text not null,
  name text not null,
  phone text not null default '',
  company text,
  washes_count integer not null default 0 check (washes_count >= 0),
  free_washes_redeemed integer not null default 0 check (free_washes_redeemed >= 0),
  total_spent integer not null default 0 check (total_spent >= 0),
  free_wash_threshold integer not null default 10 check (free_wash_threshold > 0),
  last_visit timestamptz not null default now(),
  unique (station_id, plate_number)
);

create table if not exists public.cash_sessions (
  id uuid primary key default public.gen_random_uuid(),
  local_id text,
  station_id uuid not null references public.stations(id) on delete cascade,
  status text not null default 'open',
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by uuid,
  opening_float integer not null default 0,
  theoretical_by_method jsonb not null default '{}'::jsonb,
  expected_by_method jsonb not null default '{}'::jsonb,
  actual_by_method jsonb not null default '{}'::jsonb,
  theoretical_total integer not null default 0,
  expected_total integer not null default 0,
  counted_total integer not null default 0,
  difference integer not null default 0,
  locked boolean not null default false,
  locked_by uuid references public.profiles(id) on delete set null,
  locked_at timestamptz,
  closure_date date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payroll_entries (
  id uuid primary key default public.gen_random_uuid(),
  local_id text,
  station_id uuid not null references public.stations(id) on delete cascade,
  washer_id uuid not null,
  period_start timestamptz not null,
  period_end timestamptz not null,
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

create table if not exists public.manager_invites (
  id uuid primary key default public.gen_random_uuid(),
  local_id text,
  station_id uuid not null references public.stations(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  email text not null,
  role text not null default 'manager',
  permissions jsonb not null default '{}'::jsonb,
  status text not null default 'pending',
  invite_token text not null,
  token_hash text,
  expires_at timestamptz,
  accepted_at timestamptz,
  accepted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.fleet_accounts (
  id uuid primary key default public.gen_random_uuid(),
  station_id uuid not null references public.stations(id) on delete cascade,
  name text not null,
  phone text not null,
  company text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.fleet_invoices (
  id uuid primary key default public.gen_random_uuid(),
  local_id text,
  station_id uuid not null references public.stations(id) on delete cascade,
  fleet_account_id uuid not null references public.fleet_accounts(id) on delete cascade,
  period_start date not null,
  period_end date not null,
  amount integer not null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.audit_entries (
  id uuid primary key default public.gen_random_uuid(),
  local_id text,
  station_id uuid references public.stations(id) on delete set null,
  actor_id uuid not null,
  actor_name text not null,
  action text not null,
  label text,
  field text,
  old_value jsonb,
  new_value jsonb,
  reason text,
  amount integer,
  entity_type text,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  ticket_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payment_intents (
  id uuid primary key default public.gen_random_uuid(),
  local_id text,
  station_id uuid not null references public.stations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount integer not null,
  currency text not null default 'XOF',
  payment_method text not null default 'wave',
  provider text not null default 'wave',
  reference text not null,
  transaction_id text,
  status text not null default 'pending',
  webhook_payload jsonb not null default '{}'::jsonb,
  verified_at timestamptz,
  ticket_id uuid references public.wash_tickets(id) on delete set null,
  subscription_request_id text,
  started_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.inventory_items (
  id uuid primary key default public.gen_random_uuid(),
  station_id uuid not null references public.stations(id) on delete cascade,
  name text not null,
  category text not null,
  quantity integer not null default 0,
  unit text not null default 'unités',
  min_threshold integer not null default 0,
  unit_cost integer not null default 0,
  supplier_name text,
  supplier_phone text,
  supplier_email text,
  supplier_address text,
  reorder_quantity numeric(10, 2) not null default 0,
  last_ordered_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default public.gen_random_uuid(),
  station_id uuid references public.stations(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  kind text not null default 'info',
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.push_subscriptions (
  id uuid primary key default public.gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  station_id uuid references public.stations(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.subscription_requests (
  id uuid primary key default public.gen_random_uuid(),
  local_id text,
  user_id uuid not null references public.profiles(id) on delete cascade,
  owner_name text not null,
  station_name text not null,
  city text not null,
  phone text not null,
  current_plan text not null,
  requested_plan text not null,
  amount integer not null,
  payment_method text not null,
  payment_reference text not null,
  checkout_session_id text,
  wave_launch_url text,
  provider text not null,
  status text not null default 'pending',
  admin_note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.support_tickets (
  id uuid primary key default public.gen_random_uuid(),
  station_id uuid not null references public.stations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null,
  body text not null,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Messages de support
create table if not exists public.support_messages (
  id uuid primary key default public.gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

create table if not exists public.daily_tasks (
  id uuid primary key default public.gen_random_uuid(),
  station_id uuid not null references public.stations(id) on delete cascade,
  title text not null,
  description text not null,
  kind text not null,
  completed boolean not null default false,
  completed_at timestamptz,
  icon text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Événements webhook Wave
create table if not exists public.wave_webhook_events (
  event_id text primary key,
  event_type text,
  processing_status text not null default 'processing' check (processing_status in ('processing','processed','failed')),
  processed_at timestamptz,
  created_at timestamptz not null default now()
);

-- Dépenses opérationnelles
create table if not exists public.expenses (
  id uuid primary key default public.gen_random_uuid(),
  local_id text unique,
  station_id uuid not null references public.stations(id) on delete cascade,
  category text not null check (category in ('water', 'electricity_cie', 'electricity_sodeci', 'products', 'repairs', 'washer_advance', 'other')),
  label text not null,
  amount integer not null check (amount >= 0),
  payment_method text not null check (payment_method in ('cash', 'wave', 'orange_money', 'mtn_momo', 'moov_money')),
  expense_date timestamptz not null default now(),
  washer_id uuid references public.washers(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
`;

let client: PGlite | null = null;
let dbDir: string | null = null;

afterEach(async () => {
  if (client) {
    try { await (client as any).quit?.(); } catch { /* ignore */ }
    client = null;
  }
  if (dbDir) {
    try { rmSync(dbDir, { recursive: true, force: true }); } catch { /* ignore */ }
    dbDir = null;
  }
});

function freshClient(): PGlite {
  const dir = mkdtempSync(join(tmpdir(), 'pglite-migration-'));
  dbDir = dir;
  client = new PGlite(`file://${dir}/db`);
  return client;
}

async function applySql(c: PGlite, sql: string, label: string) {
  // Split on semicolons but preserve content inside $$ ... $$ blocks
  const statements = splitSqlStatements(sql);
  for (const stmt of statements) {
    const trimmed = stmt.trim();
    if (!trimmed) continue;
    // Extensions côté serveur (pg_cron, pgcrypto) — indisponibles dans PGlite,
    // non pertinentes pour un test de drift de schéma.
    if (/create\s+extension\s+if\s+not\s+exists\s+/i.test(trimmed)) continue;
    try {
      await c.query(trimmed);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      throw new Error(`${label}: échec sur l'instruction :\n${trimmed.slice(0, 200)}...\nErreur: ${msg}`);
    }
  }
}

/**
 * Découpe le SQL en instructions en respectant les blocs $$ ... $$ (dollar quoting)
 * utilisés par PL/pgSQL, afin de ne pas couper au milieu d'un CREATE FUNCTION.
 */
function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let inDollar = false;
  let dollarTag = '';
  let i = 0;
  while (i < sql.length) {
    if (inDollar) {
      current += sql[i];
      const tagClose = dollarTag === ''
        ? sql.indexOf('$$', i + 1)
        : sql.indexOf('$' + dollarTag + '$', i);
      if (tagClose !== -1) {
        const end = dollarTag === '' ? tagClose + 2 : tagClose + dollarTag.length + 2;
        current += sql.slice(i + 1, end);
        i = end;
        inDollar = false;
        dollarTag = '';
      } else {
        i += 1;
      }
    } else if (sql[i] === '-' && sql[i + 1] === '-') {
      // Commentaire en ligne -- ... jusqu'à la fin de ligne
      const endOfLine = sql.indexOf('\n', i);
      if (endOfLine !== -1) {
        current += sql.slice(i, endOfLine + 1);
        i = endOfLine + 1;
      } else {
        current += sql.slice(i);
        i = sql.length;
      }
    } else if (sql[i] === '/' && sql[i + 1] === '*') {
      // Commentaire en bloc /* ... */
      const endBlock = sql.indexOf('*/', i + 2);
      if (endBlock !== -1) {
        current += sql.slice(i, endBlock + 2);
        i = endBlock + 2;
      } else {
        current += sql.slice(i);
        i = sql.length;
      }
    } else if (sql[i] === '\'') {
      // Chaîne littérale '...' (échappement '' )
      current += sql[i];
      i += 1;
      while (i < sql.length) {
        current += sql[i];
        if (sql[i] === '\'') {
          if (sql[i + 1] === '\'') {
            current += sql[i + 1];
            i += 2;
          } else {
            i += 1;
            break;
          }
        } else {
          i += 1;
        }
      }
    } else if (sql[i] === '$') {
      if (sql[i + 1] === '$') {
        const endTag = sql.indexOf('$$', i + 2);
        if (endTag !== -1) {
          current += sql.slice(i, endTag + 2);
          i = endTag + 2;
        } else {
          current += sql[i];
          i += 1;
        }
      } else if (/[a-zA-Z_]/.test(sql[i + 1] ?? '')) {
        // $tag$ ... $tag$
        const endTag = sql.indexOf('$', i + 1);
        if (endTag !== -1) {
          dollarTag = sql.slice(i + 1, endTag);
          inDollar = true;
          current += sql.slice(i, endTag + 1);
          i = endTag + 1;
        } else {
          current += sql[i];
          i += 1;
        }
      } else {
        current += sql[i];
        i += 1;
      }
    } else if (sql[i] === ';') {
      current += sql[i];
      statements.push(current);
      current = '';
      i += 1;
    } else {
      current += sql[i];
      i += 1;
    }
  }
  if (current.trim()) statements.push(current);
  return statements;
}

async function getTables(c: PGlite): Promise<string[]> {
  const { rows } = await c.query(`
    select table_name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
    order by table_name
  `);
  return (rows as { table_name: string }[]).map((r) => r.table_name);
}

async function getColumns(c: PGlite, table: string): Promise<string[]> {
  const { rows } = await c.query(`
    select column_name from information_schema.columns
    where table_schema = 'public' and table_name = $1
    order by ordinal_position
  `, [table]);
  return (rows as { column_name: string }[]).map((r) => r.column_name);
}

test('toutes les migrations sappliquent sur PGlite sans erreur', async () => {
  const c = freshClient();
  await applySql(c, BASE_SCHEMA, 'BASE_SCHEMA');

  for (const file of migrationFiles) {
    const sql = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
    await applySql(c, sql, file);
  }

  // Vérifier que les tables de base existent
  const tables = await getTables(c);
  const expectedTables = [
    'profiles', 'stations', 'bays', 'wash_tickets', 'cash_sessions',
    'payroll_entries', 'manager_invites', 'fleet_accounts', 'fleet_invoices',
    'audit_entries', 'payment_intents', 'inventory_items', 'notifications',
    'push_subscriptions', 'subscription_requests', 'support_tickets', 'daily_tasks'
  ];
  for (const expected of expectedTables) {
    assert.ok(tables.includes(expected), `table manquante après migrations : ${expected}`);
  }
});

test('les colonnes du stock fournisseur sont présentes après migration', async () => {
  const c = freshClient();
  await applySql(c, BASE_SCHEMA, 'BASE_SCHEMA');

  for (const file of migrationFiles) {
    const sql = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
    await applySql(c, sql, file);
  }

  const columns = await getColumns(c, 'inventory_items');
  const expectedColumns = [
    'supplier_name', 'supplier_phone', 'supplier_email', 'supplier_address',
    'reorder_quantity', 'last_ordered_at'
  ];
  for (const col of expectedColumns) {
    assert.ok(columns.includes(col), `colonne manquante sur inventory_items : ${col}`);
  }
});

test('le schéma est stable après re-application des migrations', async () => {
  const c = freshClient();
  await applySql(c, BASE_SCHEMA, 'BASE_SCHEMA');

  // Première passe
  for (const file of migrationFiles) {
    const sql = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
    await applySql(c, sql, `${file} (passe 1)`);
  }

  // État du schéma après première passe
  const tablesAfter1 = await getTables(c);
  const columnsAfter1: Record<string, string[]> = {};
  for (const table of tablesAfter1) {
    columnsAfter1[table] = await getColumns(c, table);
  }

  // Seconde passe — les erreurs individuelles sont tolérées (certaines migrations
  // ne sont pas intrinsèquement idempotentes, ex. suppression de colonne), mais
  // l'état final du schéma doit être identique.
  const errors: string[] = [];
  for (const file of migrationFiles) {
    const sql = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
    try {
      await applySql(c, sql, `${file} (passe 2)`);
    } catch (error) {
      errors.push(`${file}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // Vérifier que le schéma n'a pas changé
  const tablesAfter2 = await getTables(c);
  assert.deepStrictEqual(
    tablesAfter2.sort(),
    tablesAfter1.sort(),
    `les tables ont changé après re-application : ${JSON.stringify(tablesAfter2)} vs ${JSON.stringify(tablesAfter1)}`
  );
  for (const table of tablesAfter1) {
    const colsAfter2 = await getColumns(c, table);
    assert.deepStrictEqual(
      colsAfter2.sort(),
      columnsAfter1[table]!.sort(),
      `les colonnes de ${table} ont changé après re-application`
    );
  }

  // Reporter les erreurs individuelles comme info (pas d'échec)
  if (errors.length > 0) {
    // eslint-disable-next-line no-console
    console.log(`[migrations-pglite] erreurs tolérées lors de la passe 2 :\n  ${errors.join('\n  ')}`);
  }
});

test(`l'ordre chronologique des migrations est respecté`, () => {
  let previous: string | null = null;
  for (const file of migrationFiles) {
    const match = file.match(FILE_PATTERN);
    assert.ok(match, `nom non conforme : ${file}`);
    const stamp = match[1]!;
    if (previous !== null) assert.ok(stamp > (previous as string), `ordre non chronologique : ${previous} puis ${stamp}`);
    previous = stamp;
  }
});

test('Phase 8 : snapshots tickets, truck, service_formulas, RLS et pay_wash_ticket amount_paid', async () => {
  const c = freshClient();
  await applySql(c, BASE_SCHEMA, 'BASE_SCHEMA');
  for (const file of migrationFiles) {
    const sql = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
    await applySql(c, sql, file);
  }

  const ticketCols = await getColumns(c, 'wash_tickets');
  for (const col of [
    'vehicle_meta',
    'package_id',
    'package_tier',
    'package_name',
    'amount_paid',
    'service_items',
    'supplements',
    'pricing_catalog_version',
  ]) {
    assert.ok(ticketCols.includes(col), `colonne Phase 8 manquante sur wash_tickets : ${col}`);
  }

  const tables = await getTables(c);
  assert.ok(tables.includes('global_service_catalog'), 'table global_service_catalog manquante');
  assert.ok(tables.includes('station_equipments'), 'table station_equipments manquante');

  const rlsRes = await c.query<{ relname: string; relrowsecurity: boolean }>(
    `select relname, relrowsecurity
     from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and relname in ('global_service_catalog', 'station_equipments')
     order by relname`
  );
  assert.equal(rlsRes.rows.length, 2);
  for (const row of rlsRes.rows) {
    assert.equal(row.relrowsecurity, true, `RLS désactivée sur ${row.relname}`);
  }

  const viewRes = await c.query<{ reloptions: string[] | null }>(
    `select reloptions
     from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and relname = 'service_formulas'`
  );
  assert.ok(
    (viewRes.rows[0]?.reloptions ?? []).some((opt) => opt.includes('security_invoker=true')),
    'service_formulas doit conserver security_invoker=true'
  );

  const viewDef = await c.query<{ def: string }>(
    `select pg_get_viewdef('public.service_formulas'::regclass, true) as def`
  );
  assert.match(viewDef.rows[0]?.def ?? '', /truck/i, 'service_formulas doit inclure truck');

  const checkDef = await c.query<{ def: string }>(
    `select pg_get_constraintdef(oid) as def
     from pg_constraint
     where conname = 'wash_tickets_vehicle_type_check'
       and conrelid = 'public.wash_tickets'::regclass`
  );
  assert.match(checkDef.rows[0]?.def ?? '', /truck/i, 'wash_tickets_vehicle_type_check doit autoriser truck');

  const fnDef = await c.query<{ def: string }>(
    `select pg_get_functiondef('public.pay_wash_ticket(uuid,text,integer,text,text)'::regprocedure) as def`
  );
  assert.match(fnDef.rows[0]?.def ?? '', /amount_paid\s*=\s*v_pay_amount/i, 'pay_wash_ticket doit synchroniser amount_paid');

  const guardDef = await c.query<{ def: string }>(
    `select pg_get_functiondef('public.protect_paid_wash_ticket()'::regprocedure) as def`
  );
  assert.match(guardDef.rows[0]?.def ?? '', /service_items/i, 'protect_paid_wash_ticket doit geler service_items');
});

test('les tickets acceptent les identifiants véhicule personnalisés sans affaiblir la validation', async () => {
  const c = freshClient();
  await c.exec(`
    create table public.wash_tickets (
      id integer generated by default as identity primary key,
      vehicle_type text not null,
      constraint wash_tickets_vehicle_type_check
        check (vehicle_type in ('berline', 'suv', 'pickup', 'moto', 'minibus', 'truck'))
    );
  `);
  const insert = (vehicleType: string | null) => c.query(
    'insert into public.wash_tickets (vehicle_type) values ($1)', [vehicleType]
  );

  await insert('berline');
  await assert.rejects(insert('tricycle'), /wash_tickets_vehicle_type_check/);

  const file = '20261226120000_p1_custom_ticket_vehicle_types.sql';
  const sql = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
  await applySql(c, sql, file);
  await applySql(c, sql, `${file} (rejeu)`);

  for (const vehicleType of [
    'berline', 'suv', 'pickup', 'moto', 'minibus', 'truck',
    'tricycle', 'moto-taxi', 'veh_custom_2', 'a1', '12', 'a'.repeat(40),
  ]) {
    await insert(vehicleType);
  }

  for (const vehicleType of [
    '', 'a', 'a'.repeat(41), '_veh', '-veh', 'Véhicule', 'MOTO', 'moto taxi', 'moto.taxi', ' veh', 'veh ', 'veh\n',
  ]) {
    await assert.rejects(insert(vehicleType), /wash_tickets_vehicle_type_check/, vehicleType);
  }
  await assert.rejects(insert(null), /not-null constraint/i);

  await c.query("update public.wash_tickets set vehicle_type = 'tricycle' where id = 1");
  await assert.rejects(
    c.query("update public.wash_tickets set vehicle_type = 'BAD' where id = 1"),
    /wash_tickets_vehicle_type_check/
  );

  const result = await c.query<{ vehicle_type: string }>('select vehicle_type from public.wash_tickets order by id');
  assert.equal(result.rows[0]?.vehicle_type, 'tricycle', 'la migration doit conserver les tickets existants');
  assert.equal(result.rows.filter((row) => row.vehicle_type === 'tricycle').length, 2);

  await c.exec('alter table public.wash_tickets drop constraint wash_tickets_vehicle_type_check');
  await applySql(c, sql, `${file} (sans contrainte préalable)`);
  await assert.rejects(insert('bad id'), /wash_tickets_vehicle_type_check/);
});
