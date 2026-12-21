// @ts-nocheck
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const USER = '10000000-0000-4000-8000-000000000001';
const ADMIN = '20000000-0000-4000-8000-000000000002';
const INACTIVE_ADMIN = '30000000-0000-4000-8000-000000000003';
const SEASONAL_MIGRATION = readFileSync('supabase/migrations/20261221180000_seasonal_experience.sql', 'utf8');
const SEASONAL_CLIENT_MIGRATION = readFileSync('supabase/migrations/20261221191926_seasonal_client_surface.sql', 'utf8');

async function setup() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.waitReady;
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('app.user_id', true), '')::uuid
    $$;
    create table public.profiles (
      id uuid primary key,
      role text not null,
      status text not null
    );
    create function public.is_super_admin() returns boolean language sql stable security definer set search_path = public, pg_temp as $$
      select auth.uid() is not null and exists (
        select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin'
      )
    $$;
    insert into public.profiles(id, role, status) values
      ('${USER}', 'owner', 'active'),
      ('${ADMIN}', 'super_admin', 'active'),
      ('${INACTIVE_ADMIN}', 'super_admin', 'disabled');
    grant select on public.profiles to authenticated;
  `);
  await db.exec(SEASONAL_MIGRATION);
  await db.exec(SEASONAL_MIGRATION);
  await db.exec(SEASONAL_CLIENT_MIGRATION);
  await db.exec(`
    update public.seasonal_campaigns set enabled = false;
    insert into public.seasonal_campaigns (
      slug, name, event_type, enabled, status, start_at, end_at, timezone, priority,
      animation_preset, intensity, target_surfaces, device_targets, settings
    ) values
      (
        'test-active', 'Test active', 'custom', true, 'published', now() - interval '1 hour', now() + interval '1 hour',
        'Africa/Abidjan', 10, 'generic-premium', 'subtle', '["professional"]', '["desktop"]',
        '{"welcomeMessage":"test","particleCount":8}'
      ),
      (
        'test-client', 'Test client', 'custom', true, 'published', now() - interval '1 hour', now() + interval '1 hour',
        'Africa/Abidjan', 9, 'generic-premium', 'subtle', '["client"]', '["desktop"]',
        '{"welcomeMessage":"client","particleCount":8}'
      );
  `);
  return db;
}

async function asUser(db, id) {
  await db.query('select set_config($1, $2, false)', ['app.user_id', id]);
}

test('seasonal RLS restricts direct table access to active SuperAdmins; runtime RPC is sanitized', async () => {
  const db = await setup();
  try {
    await asUser(db, USER);
    await db.exec('set role authenticated');
    const ordinaryCampaigns = await db.query('select id from public.seasonal_campaigns');
    const ordinarySettings = await db.query('select singleton from public.seasonal_experience_settings');
    assert.equal(ordinaryCampaigns.rows.length, 0);
    assert.equal(ordinarySettings.rows.length, 0);
    await assert.rejects(
      db.query(`insert into public.seasonal_campaigns (slug, name, event_type, start_at, animation_preset) values ('forbidden', 'Forbidden', 'custom', now(), 'generic-premium')`),
      /row-level security/i,
    );
    const ordinarySettingsUpdate = await db.query('update public.seasonal_experience_settings set global_enabled = false where singleton = true returning singleton');
    assert.equal(ordinarySettingsUpdate.rows.length, 0);

    const publicConfig = await db.query('select public.get_seasonal_campaign() as campaign');
    const campaign = publicConfig.rows[0].campaign;
    assert.equal(campaign.slug, 'test-active');
    assert.equal(campaign.created_by, undefined);
    assert.equal(campaign.updated_by, undefined);

    await db.exec('reset role');
    await asUser(db, ADMIN);
    await db.exec('set role authenticated');
    const adminCampaigns = await db.query('select id from public.seasonal_campaigns');
    assert.equal(adminCampaigns.rows.length, 4);
    await db.exec('reset role');
    await asUser(db, INACTIVE_ADMIN);
    await db.exec('set role authenticated');
    const inactiveAdminCampaigns = await db.query('select id from public.seasonal_campaigns');
    assert.equal(inactiveAdminCampaigns.rows.length, 0);
    await db.exec('reset role');

    await db.exec('update public.seasonal_experience_settings set global_enabled = false where singleton = true');
    await asUser(db, USER);
    await db.exec('set role authenticated');
    const disabledConfig = await db.query('select public.get_seasonal_campaign() as campaign');
    assert.equal(disabledConfig.rows[0].campaign, null);
    await db.exec('reset role');
    await db.exec('update public.seasonal_experience_settings set global_enabled = true where singleton = true');

    await db.exec('set role anon');
    await assert.rejects(db.query('select id from public.seasonal_campaigns'), /permission denied/i);
    const clientCampaign = await db.query("select public.get_seasonal_campaign('client') as campaign");
    assert.equal(clientCampaign.rows[0].campaign.slug, 'test-client');
    const professionalCampaign = await db.query('select public.get_seasonal_campaign() as campaign');
    assert.equal(professionalCampaign.rows[0].campaign.slug, 'test-active');
  } finally {
    await db.close();
  }
});
