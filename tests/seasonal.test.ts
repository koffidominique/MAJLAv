import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { getCampaignStatusLabel, isCampaignWithinWindow, localDateTimeToIso, resolveActiveCampaign } from '../src/features/seasonal-experience/date-helpers';
import { detectDeviceCapabilities, getParticleCount } from '../src/features/seasonal-experience/device-capabilities';
import { SEASONAL_PRESETS } from '../src/features/seasonal-experience/presets';
import type { SeasonalCampaign, SeasonalEventType, SeasonalPreset } from '../src/features/seasonal-experience/types';
import { normalizeCampaign, parseRpcCampaign } from '../src/features/seasonal-experience/validation';

const ROOT = new URL('..', import.meta.url).pathname;
const MIGRATION_PATH = join(ROOT, 'supabase', 'migrations', '20261221180000_seasonal_experience.sql');
const CLIENT_MIGRATION_PATH = join(ROOT, 'supabase', 'migrations', '20261221191926_seasonal_client_surface.sql');
const MIGRATION = readFileSync(MIGRATION_PATH, 'utf8');
const CLIENT_MIGRATION = readFileSync(CLIENT_MIGRATION_PATH, 'utf8');

function createCampaign(options: Partial<SeasonalCampaign> & { eventType: SeasonalEventType; animationPreset: SeasonalPreset }): SeasonalCampaign {
  const { eventType, animationPreset, ...overrides } = options;
  const preset = SEASONAL_PRESETS[animationPreset];
  return {
    id: options.id ?? options.slug ?? eventType,
    slug: options.slug ?? eventType,
    name: options.name ?? eventType,
    description: null,
    enabled: true,
    status: 'scheduled',
    startAt: eventType === 'christmas' ? '2026-12-21T00:00:00.000Z' : '2026-12-28T00:00:00.000Z',
    endAt: eventType === 'christmas' ? '2026-12-28T00:00:00.000Z' : null,
    timezone: 'Africa/Abidjan',
    priority: 0,
    intensity: 'balanced',
    targetSurfaces: ['client', 'professional'],
    deviceTargets: ['desktop', 'tablet', 'mobile'],
    settings: structuredClone(preset.settings),
    ...overrides,
    eventType,
    animationPreset,
  };
}

const christmas = createCampaign({ eventType: 'christmas', animationPreset: 'christmas-premium', slug: 'christmas-2026', priority: 100 });
const newYear = createCampaign({ eventType: 'new_year', animationPreset: 'new-year-2027-premium', slug: 'new-year-2027', priority: 90 });

test('date boundaries honor the Abidjan/UTC schedule for Christmas', () => {
  assert.equal(isCampaignWithinWindow(christmas, Date.parse('2026-12-20T23:59:00Z')), false);
  assert.equal(isCampaignWithinWindow(christmas, Date.parse('2026-12-21T00:00:00Z')), true);
  assert.equal(isCampaignWithinWindow(christmas, Date.parse('2026-12-27T23:59:59Z')), true);
  assert.equal(isCampaignWithinWindow(christmas, Date.parse('2026-12-28T00:00:00Z')), false);
  assert.equal(getCampaignStatusLabel(christmas, Date.parse('2026-12-28T00:00:00Z')), 'Expirée');
});

test('New Year takes over exactly at the Christmas end and remains active without an end date', () => {
  const switchAt = Date.parse('2026-12-28T00:00:00Z');
  assert.equal(isCampaignWithinWindow(christmas, switchAt), false);
  assert.equal(isCampaignWithinWindow(newYear, switchAt), true);
  assert.equal(isCampaignWithinWindow(newYear, Date.parse('2026-12-31T23:59:59Z')), true);
  assert.equal(isCampaignWithinWindow(newYear, Date.parse('2027-01-01T00:00:00Z')), true);
  assert.equal(isCampaignWithinWindow(newYear, Date.parse('2030-01-01T00:00:00Z')), true);
});

test('only one compatible campaign is resolved, using priority and deterministic tie breakers', () => {
  const overlap = createCampaign({
    eventType: 'custom', animationPreset: 'generic-premium', slug: 'custom-high-priority',
    startAt: '2026-12-22T00:00:00Z', endAt: '2026-12-30T00:00:00Z', priority: 150,
  });
  assert.equal(resolveActiveCampaign([christmas, newYear], { globalEnabled: true, now: Date.parse('2026-12-25T12:00:00Z') })?.slug, christmas.slug);
  assert.equal(resolveActiveCampaign([christmas, overlap], { globalEnabled: true, now: Date.parse('2026-12-25T12:00:00Z') })?.slug, overlap.slug);
  assert.equal(resolveActiveCampaign([christmas], { globalEnabled: false, now: Date.parse('2026-12-25T12:00:00Z') }), null);
  assert.equal(resolveActiveCampaign([christmas], { globalEnabled: true, suspendedUntil: '2026-12-26T00:00:00Z', now: Date.parse('2026-12-25T12:00:00Z') }), null);
});

test('schedule datetime fields use the selected timezone and reject nonexistent wall times', () => {
  assert.equal(localDateTimeToIso('2026-12-21T00:00', 'Africa/Abidjan'), '2026-12-21T00:00:00.000Z');
  assert.equal(localDateTimeToIso('2026-12-21T00:00', 'America/New_York'), '2026-12-21T05:00:00.000Z');
  assert.equal(localDateTimeToIso('2026-03-08T02:30', 'America/New_York'), null);
  assert.equal(localDateTimeToIso('not-a-date', 'Africa/Abidjan'), null);
});

test('campaign validation rejects unsafe ranges and bounds the effects', () => {
  const invalid = normalizeCampaign({
    ...christmas,
    endAt: '2026-12-20T00:00:00Z',
    intensity: 'unbounded',
    animationPreset: 'some-code-injection',
    targetSurfaces: [],
  });
  assert.equal(invalid.campaign, null);
  assert.ok(invalid.errors.length >= 3);

  const safe = normalizeCampaign({
    ...newYear,
    settings: {
      ...newYear.settings,
      particleCount: 10_000,
      welcomeDurationSeconds: 10_000,
      fallSpeed: 100,
      newYearSequence: { ...newYear.settings.newYearSequence, durationSeconds: 1000 },
    },
  }).campaign;
  assert.ok(safe);
  assert.equal(safe.settings.particleCount, 72);
  assert.equal(safe.settings.welcomeDurationSeconds, 30);
  assert.equal(safe.settings.fallSpeed, 1.5);
  assert.equal(safe.settings.newYearSequence.durationSeconds, 30);
});

test('RPC campaign parser ignores unknown presets and accepts the safe public fields', () => {
  const parsed = parseRpcCampaign({
    ...christmas,
    event_type: 'christmas',
    start_at: christmas.startAt,
    end_at: christmas.endAt,
    animation_preset: 'christmas-premium',
    target_surfaces: ['professional'],
    device_targets: ['mobile'],
  });
  assert.equal(parsed?.slug, christmas.slug);
  assert.equal(parsed?.targetSurfaces[0], 'professional');
  assert.equal(parseRpcCampaign({ ...christmas, animation_preset: 'run arbitrary code' }), null);
});

test('public client runtime reads only campaigns targeting its surface', () => {
  assert.match(CLIENT_MIGRATION, /get_seasonal_campaign\(p_surface text default 'professional'\)/i);
  assert.match(CLIENT_MIGRATION, /c\.target_surfaces \? p_surface/i);
  assert.match(CLIENT_MIGRATION, /grant execute on function public\.get_seasonal_campaign\(text\) to anon, authenticated/i);
});

test('particle budget respects intensity, device limits and reduced motion', () => {
  const capabilities = detectDeviceCapabilities();
  assert.equal(getParticleCount(christmas, { ...capabilities, surface: 'mobile', maxParticles: 12, lowPower: false }, false), 12);
  assert.equal(getParticleCount(christmas, capabilities, true), 0);
  const subtle = { ...christmas, intensity: 'subtle' as const };
  assert.ok(getParticleCount(subtle, capabilities, false) < getParticleCount(christmas, capabilities, false));
});

test('migration keeps admin writes protected and runtime reads time-filtered', () => {
  assert.match(MIGRATION, /alter table public\.seasonal_campaigns enable row level security/i);
  assert.match(MIGRATION, /seasonal_campaigns_super_admin_all[\s\S]*?public\.is_super_admin\(\)[\s\S]*?p\.status = 'active'/i);
  assert.match(MIGRATION, /revoke all on public\.seasonal_campaigns from public, anon, authenticated/i);
  assert.match(MIGRATION, /create or replace function public\.get_seasonal_campaign\(\)[\s\S]*?security definer/i);
  assert.match(MIGRATION, /c\.start_at <= now\(\)[\s\S]*?now\(\) < c\.end_at/i);
  assert.match(MIGRATION, /on conflict \(slug\) do nothing/i);
  assert.match(MIGRATION, /2026-12-21T00:00:00\+00:00/i);
  assert.match(MIGRATION, /2026-12-28T00:00:00\+00:00/i);
});
