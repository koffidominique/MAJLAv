// @ts-nocheck
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const OWNER = '11111111-1111-4111-8111-111111111111';
const ADMIN = '22222222-2222-4222-8222-222222222222';
const OWNER_RATE = '33333333-3333-4333-8333-333333333333';
const OWNER_EXPIRY = '44444444-4444-4444-8444-444444444444';
const STATION = '55555555-5555-4555-8555-555555555555';
const MANAGER = '66666666-6666-4666-8666-666666666666';

const baseSchema = `
create schema auth;
create schema vault;
-- Mirror the real Supabase Vault API: decrypted_secrets is a view, not a function.
create view vault.decrypted_secrets as
  select 'cash_subscription_reference_server'::text as name,
         '12345678901234567890123456789012'::text as decrypted_secret;
create role authenticated;
create role anon;
create role service_role;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null, email text unique not null, phone text not null default '', city text not null default 'Abidjan',
  role text not null default 'owner', plan text not null default 'free_trial', status text not null default 'active',
  trial_starts_at timestamptz default now(), trial_ends_at timestamptz default (now() + interval '5 days'),
  owner_id uuid references public.profiles(id) on delete set null, onboarding_completed boolean not null default false,
  permissions jsonb, created_at timestamptz not null default now()
);
create table public.stations (
  id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null, commune text not null, city text not null default 'Abidjan', phone text not null default '',
  created_at timestamptz not null default now()
);
create table public.subscription_requests (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
  current_plan text not null, requested_plan text not null, amount integer not null, payment_method text not null,
  payment_reference text not null, status text not null default 'pending', admin_note text,
  created_at timestamptz not null default now(), reviewed_at timestamptz, local_id text unique,
  updated_at timestamptz not null default now(), checkout_session_id text, wave_launch_url text, provider text default 'manual'
);
create table public.notifications (
  id uuid primary key default gen_random_uuid(), station_id uuid references public.stations(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade, title text not null, body text not null,
  kind text not null default 'info', data jsonb not null default '{}'::jsonb, read_at timestamptz,
  created_at timestamptz not null default now(), constraint notifications_recipient_check check (station_id is not null or user_id is not null)
);
create table public.support_tickets (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null, priority text not null default 'normal', status text not null default 'open',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), local_id text unique
);
create table public.support_messages (
  id uuid primary key default gen_random_uuid(), ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), local_id text unique
);
create table public.audit_entries (
  id uuid primary key default gen_random_uuid(), local_id text unique,
  station_id uuid not null references public.stations(id) on delete cascade, ticket_id uuid,
  actor_id uuid references public.profiles(id) on delete set null, actor_name text not null, action text not null,
  label text not null, field text, old_value jsonb, new_value jsonb, reason text, amount integer,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  entity_type text, entity_id text, metadata jsonb not null default '{}'::jsonb
);
create or replace function public.prevent_audit_log_mutation() returns trigger language plpgsql as $$
begin raise exception 'immutable'; return null; end $$;
create or replace function public.p1_audit_immutable() returns trigger language plpgsql as $$
begin raise exception 'immutable p1'; return null; end $$;
create or replace function public.p2_touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at=now(); return new; end $$;
create or replace function public.p1_prepare_audit_entry() returns trigger language plpgsql as $$
begin
  if new.entity_type is null then new.entity_type=case when new.ticket_id is not null then 'wash_ticket' else 'station' end; end if;
  new.entity_id=coalesce(new.entity_id,new.ticket_id::text,new.station_id::text,new.id::text);
  new.metadata=coalesce(new.metadata,'{}'::jsonb); return new;
end $$;
create trigger trg_p1_prepare_audit before insert on public.audit_entries
  for each row execute function public.p1_prepare_audit_entry();
create trigger trg_audit_entries_immutable before update or delete on public.audit_entries
  for each row execute function public.prevent_audit_log_mutation();
create trigger trg_p1_audit_immutable before update or delete on public.audit_entries
  for each row execute function public.p1_audit_immutable();
create trigger trg_p2_touch before update on public.audit_entries
  for each row execute function public.p2_touch_updated_at();
create or replace function public.is_super_admin() returns boolean language sql stable security definer set search_path=public,pg_catalog,pg_temp as $$
  select auth.uid() is not null and exists (select 1 from public.profiles p where p.id=auth.uid() and p.role='super_admin')
$$;
create or replace function public.can_access_support_ticket(ticket_user_id uuid)
returns boolean language sql stable security definer set search_path=public,pg_catalog,pg_temp as $$
  select exists (
    select 1 from public.profiles current_profile
    where current_profile.id = auth.uid()
      and (
        current_profile.role = 'super_admin'
        or current_profile.id = ticket_user_id
        or current_profile.owner_id = ticket_user_id
        or (current_profile.owner_id is not null and exists (
          select 1 from public.profiles ticket_profile
          where ticket_profile.id = ticket_user_id and ticket_profile.owner_id = current_profile.owner_id
        ))
        or exists (
          select 1 from public.profiles ticket_profile
          where ticket_profile.id = ticket_user_id and ticket_profile.owner_id = current_profile.id
        )
      )
  );
$$;
create or replace function public.protect_profile_security_fields() returns trigger language plpgsql as $$ begin return new; end $$;
create trigger trg_protect_profile before update on public.profiles for each row execute function public.protect_profile_security_fields();
alter table public.profiles enable row level security;
alter table public.subscription_requests enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_entries enable row level security;
`;

async function asUser(db, id) {
  await db.query(`select set_config('app.user_id', $1, false)`, [id ?? '']);
}

async function scalar(db, text, params = []) {
  const result = await db.query(text, params);
  return result.rows[0]?.[Object.keys(result.rows[0] ?? {})[0]];
}

test('PostgreSQL cash workflow : migration, protection, expiration et activation atomique', async () => {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.waitReady;
  try {
    await db.exec(baseSchema);
    await db.exec(readFileSync('supabase/migrations/20261219210000_cash_subscription_workflow.sql', 'utf8'));
    await db.exec(`
      insert into auth.users(id,email) values
        ('${OWNER}','owner@example.ci'), ('${ADMIN}','admin@example.ci'),
        ('${OWNER_RATE}','rate@example.ci'), ('${OWNER_EXPIRY}','expiry@example.ci');
      insert into public.profiles(id,full_name,email,role,plan,status) values
        ('${OWNER}','Owner','owner@example.ci','owner','free_trial','active'),
        ('${ADMIN}','Admin','admin@example.ci','super_admin','pro','active'),
        ('${OWNER_RATE}','Rate','rate@example.ci','owner','free_trial','active'),
        ('${OWNER_EXPIRY}','Expiry','expiry@example.ci','owner','free_trial','active');
      update public.profiles set phone='0700000000' where id='${OWNER}';
      insert into public.stations(id,owner_id,name,commune) values ('${STATION}','${OWNER}','Station','Cocody');
      insert into public.subscription_requests(user_id,current_plan,requested_plan,amount,payment_method,payment_reference,status,local_id,provider)
      values ('${OWNER}','free_trial','pro',25000,'cash','CSH-legacy','pending','legacy-1','cash');
      insert into public.cash_subscription_references(request_id,owner_id,reference,requested_plan,amount,issued_by,expires_at)
      select id,user_id,'0123456789',requested_plan,amount,'${ADMIN}',now()+interval '1 hour'
      from public.subscription_requests where local_id='legacy-1';
      insert into public.subscription_admin_messages(request_id,owner_id,kind,title,body,payload)
      select id,'${OWNER}','cash_reference_issued','Ancien code','Code 0123456789',
        '{"reference":"0123456789","nested":{"code_digest":"abc"}}'::jsonb
      from public.subscription_requests where local_id='legacy-1';
      insert into public.notifications(user_id,title,body,kind,data) values
        ('${OWNER}','Code 0123456789','Code 0123456789','subscription_reference',
         '{"nested":{"code":"0123456789"}}'::jsonb);
      insert into public.audit_entries(station_id,actor_id,actor_name,action,label,old_value,new_value,reason,metadata)
      values ('${STATION}','${OWNER}','Owner','cash_reference_issued','Ancien code 0123456789',
        '{"nested":{"code":"0123456789"}}'::jsonb,'{"reference":"0123456789"}'::jsonb,
        '0123456789','{"safe":"keep","nested":{"request_digest":"abc"}}'::jsonb);
      select set_config('app.cash_reference_secret','',false);
    `);

    const migration = readFileSync('supabase/migrations/20261219230000_cash_reference_security.sql', 'utf8');
    await db.exec(migration);
    await db.exec(migration); // incremental and idempotent, including trigger restoration

    const columns = await db.query(`select column_name from information_schema.columns where table_schema='public' and table_name='cash_subscription_references'`);
    assert.equal(columns.rows.some((row) => row.column_name === 'reference'), false);
    assert.equal(columns.rows.some((row) => row.column_name === 'owner_revealed_at'), false);
    assert.equal(await scalar(db, `select length(public.cash_reference_server_secret()) as length`), 32);
    const auditTriggers = await db.query(`select tgname from pg_trigger where tgrelid='public.audit_entries'::regclass and not tgisinternal order by tgname`);
    assert.deepEqual(auditTriggers.rows.map((row) => row.tgname), ['trg_audit_entries_immutable', 'trg_cash_audit_guard', 'trg_p1_prepare_audit']);
    assert.equal(await scalar(db, `select to_regprocedure('public.record_cash_reference_transmission(uuid,text)') is null as removed`), true);
    assert.equal(await scalar(db, `select to_regprocedure('public.reveal_cash_subscription_reference(uuid)') is null as removed`), true);
    assert.equal(await scalar(db, `select public.cash_text_has_sensitive_code('Code 0123456789', true) as result`), true);
    assert.equal(await scalar(db, `select public.cash_text_has_sensitive_code('Référence demande: CSH-0123456789ABCDEF0123456789ABCDEF', true) as result`), false);
    assert.equal(await scalar(db, `select public.cash_text_has_sensitive_code('reference_id=12345678-1234-1234-1234-0123456789AB', true) as result`), false);
    const protectedRow = (await db.query(`select code_digest,request_digest,code_ciphertext from public.cash_subscription_references`)).rows[0];
    assert.match(protectedRow.code_digest, /^[0-9a-f]{64}$/);
    assert.match(protectedRow.request_digest, /^[0-9a-f]{64}$/);
    assert.ok(protectedRow.code_ciphertext);
    assert.equal(protectedRow.code_ciphertext.includes('0123456789'), false);
    const durableSecrets = await db.query(`
      select
        (select coalesce(string_agg(body || title || payload::text, ' '), '') from public.subscription_admin_messages) as messages,
        (select coalesce(string_agg(body || title || data::text, ' '), '') from public.notifications) as notifications,
        (select coalesce(string_agg(label || coalesce(reason,'') || coalesce(old_value::text,'') || coalesce(new_value::text,'') || metadata::text, ' '), '') from public.audit_entries) as audit
    `);
    for (const value of Object.values(durableSecrets.rows[0])) assert.equal(String(value).includes('0123456789'), false);
    assert.deepEqual((await db.query(`select plan,amount,trial_days from public.cash_plan_catalog order by plan`)).rows, [
      { plan: 'pro', amount: 25000, trial_days: 5 },
      { plan: 'starter', amount: 10000, trial_days: 5 },
    ]);

    // Leading zeroes survive the legacy conversion and redemption.
    await asUser(db, OWNER);
    const legacyActivation = await scalar(db, `select public.redeem_cash_subscription_reference('0123456789') as result`);
    assert.equal(legacyActivation.ok, true);
    assert.equal(legacyActivation.plan, 'pro');
    assert.equal(await scalar(db, `select plan from public.profiles where id='${OWNER}'`), 'pro');
    assert.equal(await scalar(db, `select status from public.subscription_requests where local_id='legacy-1'`), 'approved');

    // The browser supplies only plan/localId; PostgreSQL supplies the price.
    const requested = await scalar(db, `select public.request_cash_subscription('starter','req-server-2') as result`);
    const requestId = requested.request.id;
    assert.equal(requested.request.amount, 10000);
    assert.equal(await scalar(db, `select body like '%0700000000%' as has_phone from public.subscription_admin_messages where request_id=$1 and kind='cash_subscription_request'`, [requestId]), true);
    await assert.rejects(
      db.query(`insert into public.subscription_admin_messages(request_id,owner_id,kind,title,body,payload)
        select id,user_id,'cash_reference_issued','Code','Code 0123456789','{}'::jsonb
        from public.subscription_requests where id=$1`, [requestId]),
      /code de validation/,
    );
    await assert.rejects(
      db.query(`insert into public.subscription_admin_messages(request_id,owner_id,kind,title,body,payload)
        select id,user_id,'cash_reference_issued','Code','Message','{"nested":{"code":"0123456789"}}'::jsonb
        from public.subscription_requests where id=$1`, [requestId]),
      /référence sensible/,
    );
    await asUser(db, ADMIN);
    await assert.rejects(
      db.query(`select public.review_subscription_request($1,'approved',null)`, [requestId]),
      /cash-reference-transmission/,
    );

    // Issuance returns metadata only. The clear code is returned by the
    // service_role operation solely when the server is about to transmit it.
    await asUser(db, null);
    const issued = await scalar(db, `select public.cash_reference_server_operation($1,'test','${ADMIN}',true) as result`, [requestId]);
    assert.equal(issued.reference, undefined);
    assert.equal(issued.delivery_status, 'generated');
    const transmitOperation = await scalar(db, `select public.cash_reference_server_operation($1,null,'${ADMIN}',false) as result`, [requestId]);
    const clearCode = transmitOperation.reference;
    assert.match(clearCode, /^[0-9]{10}$/);
    await db.query(`select public.record_cash_reference_provider_transmission($1,'sms','${ADMIN}','provider-test')`, [requestId]);
    assert.equal(await scalar(db, `select delivery_status from public.cash_subscription_references where request_id=$1`, [requestId]), 'communicated');
    assert.equal(await scalar(db, `select (metadata->>'owner_id') = $1 from public.audit_entries where action='cash_reference_transmitted' and metadata->>'request_id'=$2`, [OWNER, requestId]), true);
    await asUser(db, OWNER);
    const activated = await scalar(db, `select public.redeem_cash_subscription_reference($1) as result`, [clearCode]);
    assert.equal(activated.ok, true);
    assert.equal(activated.plan, 'starter');
    const duplicate = await scalar(db, `select public.redeem_cash_subscription_reference($1) as result`, [clearCode]);
    assert.equal(duplicate.duplicate, true);

    // Five failures are durable; the sixth attempt is rate limited.
    await asUser(db, OWNER_RATE);
    for (let index = 0; index < 5; index += 1) {
      const failure = await scalar(db, `select public.redeem_cash_subscription_reference('0000000000') as result`);
      assert.equal(failure.ok, false);
    }
    const limited = await scalar(db, `select public.redeem_cash_subscription_reference('0000000000') as result`);
    assert.equal(limited.error_code, 'rate_limited');
    assert.equal(await scalar(db, `select count(*)::int from public.cash_subscription_attempts where owner_id='${OWNER_RATE}'`), 5);

    // Expiration is persisted, and a revoked replacement cannot be redeemed.
    await asUser(db, OWNER_EXPIRY);
    const expiryRequest = await scalar(db, `select public.request_cash_subscription('pro','req-expiry') as result`);
    const expiryRequestId = expiryRequest.request.id;
    await asUser(db, null);
    const expiryIssue = await scalar(db, `select public.cash_reference_server_operation($1,null,'${ADMIN}',true) as result`, [expiryRequestId]);
    assert.equal(expiryIssue.reference, undefined);
    const expiryCode = (await scalar(db, `select public.cash_reference_server_operation($1,null,'${ADMIN}',false) as result`, [expiryRequestId])).reference;
    const expiryReferenceId = await scalar(db, `select id from public.cash_subscription_references where request_id=$1`, [expiryRequestId]);
    await db.query(`update public.cash_subscription_references set expires_at=now()-interval '1 second', issued_at=now()-interval '2 hours' where id=$1`, [expiryReferenceId]);
    assert.ok(await scalar(db, `select public.expire_cash_subscription_references() as result`) >= 1);
    assert.ok(await scalar(db, `select expired_at is not null from public.cash_subscription_references where id=$1`, [expiryReferenceId]));
    await asUser(db, OWNER_EXPIRY);
    assert.equal((await scalar(db, `select public.redeem_cash_subscription_reference($1) as result`, [expiryCode])).error_code, 'expired');
    await asUser(db, null);
    const replacementIssue = await scalar(db, `select public.cash_reference_server_operation($1,null,'${ADMIN}',true) as result`, [expiryRequestId]);
    assert.equal(replacementIssue.reference, undefined);
    const replacementCode = (await scalar(db, `select public.cash_reference_server_operation($1,null,'${ADMIN}',false) as result`, [expiryRequestId])).reference;
    const replacementId = await scalar(db, `select id from public.cash_subscription_references where request_id=$1 and expired_at is null order by issued_at desc limit 1`, [expiryRequestId]);
    await asUser(db, ADMIN);
    await db.query(`select public.revoke_cash_subscription_reference($1)`, [replacementId]);
    await asUser(db, OWNER_EXPIRY);
    assert.equal((await scalar(db, `select public.redeem_cash_subscription_reference($1) as result`, [replacementCode])).error_code, 'revoked');

    // A second Owner receives only their own durable messages. The Webmaster
    // can read the network inbox; protected reference rows remain inaccessible.
    await asUser(db, OWNER_RATE);
    await scalar(db, `select public.request_cash_subscription('pro','req-rls-other') as result`);
    await asUser(db, null);
    await db.exec('set role authenticated');
    await asUser(db, OWNER);
    const ownerMessages = await db.query(`select distinct owner_id from public.subscription_admin_messages`);
    assert.deepEqual(ownerMessages.rows, [{ owner_id: OWNER }]);
    await asUser(db, OWNER_RATE);
    const otherMessages = await db.query(`select distinct owner_id from public.subscription_admin_messages`);
    assert.deepEqual(otherMessages.rows, [{ owner_id: OWNER_RATE }]);
    await asUser(db, ADMIN);
    const adminMessages = await db.query(`select count(*)::int as count from public.subscription_admin_messages`);
    assert.ok(adminMessages.rows[0].count >= 2);
    await asUser(db, OWNER);
    await assert.rejects(db.query(`select * from public.cash_subscription_references`));
    await assert.rejects(db.query(`select public.cash_reference_server_operation($1,null,$2,true)`, [requestId, ADMIN]));
    await db.exec('reset role');
    await asUser(db, null);

    const providerReferenceId = await scalar(db, `select id from public.cash_subscription_references where request_id=$1 limit 1`, [requestId]);
    await assert.rejects(
      db.query(`insert into public.cash_subscription_transmissions(reference_id,request_id,owner_id,channel,mode)
        values ($1,$2,$3,'counter','provider')`, [providerReferenceId, requestId, OWNER]),
      /cash_subscription_transmissions_channel_check/,
    );
    await assert.rejects(
      db.query(`update public.audit_entries set label=label where id=(select id from public.audit_entries limit 1)`),
      /immuables/,
    );

    // The actual Edge Function uses service_role, not the database owner.
    // Exercise that privilege boundary and verify that issuance still returns
    // metadata only while the server-only transmit operation returns a code.
    await asUser(db, OWNER);
    const serviceRequest = await scalar(db, `select public.request_cash_subscription('pro','req-service-role') as result`);
    const serviceRequestId = serviceRequest.request.id;
    await asUser(db, null);
    await db.exec('set role service_role');
    const serviceIssued = await scalar(db, `select public.cash_reference_server_operation($1,null,'${ADMIN}',true) as result`, [serviceRequestId]);
    assert.equal(serviceIssued.reference, undefined);
    assert.equal(serviceIssued.delivery_status, 'generated');
    const serviceCode = (await scalar(db, `select public.cash_reference_server_operation($1,null,'${ADMIN}',false) as result`, [serviceRequestId])).reference;
    assert.match(serviceCode, /^[0-9]{10}$/);
    await db.query(`select public.record_cash_reference_provider_transmission($1,'sms','${ADMIN}','provider-test')`, [serviceRequestId]);
    await db.exec('reset role');
    assert.equal(await scalar(db, `select delivery_status from public.cash_subscription_references where request_id=$1`, [serviceRequestId]), 'communicated');
    await asUser(db, OWNER);
    assert.equal((await scalar(db, `select public.redeem_cash_subscription_reference($1) as result`, [serviceCode])).plan, 'pro');

    assert.equal(/Math\.random\s*\(/.test(migration), false);
    assert.match(migration, /v_value < 250/);
  } finally {
    await db.close();
  }
});

test('PostgreSQL cash chat : fil Owner/Super admin unique et code refusé', async () => {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.waitReady;
  try {
    await db.exec(baseSchema);
    await db.exec(readFileSync('supabase/migrations/20261219210000_cash_subscription_workflow.sql', 'utf8'));
    await db.exec(readFileSync('supabase/migrations/20261219230000_cash_reference_security.sql', 'utf8'));
    const chatMigration = readFileSync('supabase/migrations/20261219235900_owner_superadmin_cash_chat.sql', 'utf8');
    await db.exec(chatMigration);
    await db.exec(`
      insert into auth.users(id,email) values
        ('${OWNER}','chat-owner@example.ci'), ('${ADMIN}','chat-admin@example.ci'),
        ('${MANAGER}','chat-manager@example.ci');
      insert into public.profiles(id,full_name,email,role,plan,status,phone) values
        ('${OWNER}','Owner Chat','chat-owner@example.ci','owner','free_trial','active','0700000000'),
        ('${ADMIN}','Admin Chat','chat-admin@example.ci','super_admin','pro','active','');
      insert into public.profiles(id,full_name,email,role,plan,status,phone,owner_id) values
        ('${MANAGER}','Manager Chat','chat-manager@example.ci','cashier','free_trial','active','', '${OWNER}');
      insert into public.stations(id,owner_id,name,commune) values
        ('${STATION}','${OWNER}','Station Chat','Cocody');
    `);

    await asUser(db, OWNER);
    const requested = await scalar(db, `select public.request_cash_subscription('pro','req-chat-1') as result`);
    const requestId = requested.request.id;
    const chat = (await db.query(`
      select t.id,t.user_id,t.subscription_request_id,m.sender_id,m.body
      from public.support_tickets t
      join public.support_messages m on m.ticket_id=t.id
      where t.subscription_request_id=$1
    `, [requestId])).rows[0];
    assert.equal(chat.user_id, OWNER);
    assert.equal(chat.subscription_request_id, requestId);
    assert.equal(chat.sender_id, OWNER);
    assert.equal(chat.body.includes('0700000000'), false);
    assert.equal(chat.body.includes('0123456789'), false);
    assert.equal(await scalar(db, `select public.cash_support_text_has_sensitive_code('Code 0482 917365') as result`), true);
    assert.equal(await scalar(db, `select public.cash_support_text_has_sensitive_code('Code 0482-917365') as result`), true);
    assert.equal(await scalar(db, `select public.cash_support_text_has_sensitive_code('Téléphone 07 00 00 00 00') as result`), false);
    assert.equal(await scalar(db, `select count(*)::int from public.support_tickets where subscription_request_id=$1`, [requestId]), 1);
    assert.equal(await scalar(db, `select count(*)::int from public.support_messages where ticket_id=$1`, [chat.id]), 1);

    // The factory and migration are idempotent; retries cannot duplicate the
    // private conversation or its initial message.
    await asUser(db, null);
    await scalar(db, `select public.create_owner_superadmin_cash_chat($1) as result`, [requestId]);
    await db.exec(chatMigration);
    assert.equal(await scalar(db, `select count(*)::int from public.support_tickets where subscription_request_id=$1`, [requestId]), 1);
    assert.equal(await scalar(db, `select count(*)::int from public.support_messages where ticket_id=$1`, [chat.id]), 1);

    // Reproduce the authenticated role and enable the real RLS boundary. The
    // initial rows were created by the database owner, as in the RPC trigger.
    await asUser(db, null);
    await db.exec(`
      grant usage on schema public to authenticated;
      grant select, insert, update, delete on public.support_tickets, public.support_messages to authenticated;
      grant execute on function public.can_access_support_ticket(uuid),
        public.can_access_cash_support_ticket(uuid, uuid), public.is_super_admin() to authenticated;
      alter table public.support_tickets enable row level security;
      alter table public.support_messages enable row level security;
    `);

    await asUser(db, ADMIN);
    await db.exec('set role authenticated');
    await db.query(`insert into public.support_messages(ticket_id,sender_id,body,local_id)
      values ($1,$2,'Bonjour, je vous réponds dans ce chat.','chat-admin-reply')`, [chat.id, ADMIN]);
    await db.exec('reset role');
    await asUser(db, OWNER);
    await db.exec('set role authenticated');
    await db.query(`insert into public.support_messages(ticket_id,sender_id,body,local_id)
      values ($1,$2,'Merci, je réponds dans le même fil.','chat-owner-reply')`, [chat.id, OWNER]);
    assert.deepEqual(
      (await db.query(`select sender_id from public.support_messages where ticket_id=$1 order by created_at`, [chat.id])).rows.map((row) => row.sender_id),
      [OWNER, ADMIN, OWNER],
    );

    // The owner can append, but cannot rewrite the thread or remove messages.
    await db.query(`update public.support_tickets set status='resolved' where id=$1`, [chat.id]);
    await db.query(`delete from public.support_messages where ticket_id=$1`, [chat.id]);
    await assert.rejects(
      db.query(`insert into public.support_messages(ticket_id,sender_id,body,local_id)
        values ($1,$2,'Code 0123456789','chat-code-attempt')`, [chat.id, OWNER]),
      /code de validation/,
    );
    await assert.rejects(
      db.query(`insert into public.support_tickets(user_id,subject,priority,status,local_id)
        values ($1,'Code 0123456789','normal','open','chat-subject-code')`, [OWNER]),
      /code de validation/,
    );

    // A cashier attached to the same owner has no access to this private chat.
    await db.exec('reset role');
    await asUser(db, MANAGER);
    await db.exec('set role authenticated');
    assert.equal((await db.query(`select id from public.support_messages where ticket_id=$1`, [chat.id])).rows.length, 0);
    await assert.rejects(
      db.query(`insert into public.support_messages(ticket_id,sender_id,body,local_id)
        values ($1,$2,'Je ne dois pas voir ce fil','chat-manager-attempt')`, [chat.id, MANAGER]),
    );

    // The super admin can moderate the ticket status and append a reply.
    await db.exec('reset role');
    await asUser(db, ADMIN);
    await db.exec('set role authenticated');
    await db.query(`update public.support_tickets set status='in_progress' where id=$1`, [chat.id]);
    await db.exec('reset role');
    await asUser(db, null);
    assert.equal(await scalar(db, `select count(*)::int from public.support_messages where ticket_id=$1`, [chat.id]), 3);
    assert.equal(await scalar(db, `select status from public.support_tickets where id=$1`, [chat.id]), 'in_progress');

    const durableBody = await scalar(db, `select body from public.subscription_admin_messages
      where request_id=$1 and kind='cash_subscription_request'`, [requestId]);
    assert.equal(durableBody.includes('0700000000'), false);
    assert.equal(durableBody.includes('CSH-'), false);
  } finally {
    await db.close();
  }
});
