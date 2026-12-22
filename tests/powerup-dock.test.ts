import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_POWERUP_PREFS,
  getPowerUpActions,
  loadPowerUpPrefs,
  savePowerUpPrefs,
} from '../src/components/PowerUpDock';
import { PLANS } from '../src/constants';
import type { UserAccount } from '../src/types';

function makeUser(overrides: Partial<UserAccount> = {}): UserAccount {
  return {
    id: overrides.id ?? 'usr_owner_1',
    fullName: overrides.fullName ?? 'Propriétaire Test',
    email: overrides.email ?? 'owner@test.ci',
    phone: overrides.phone ?? '+2250700000000',
    role: overrides.role ?? 'owner',
    plan: overrides.plan ?? 'pro',
    status: overrides.status ?? 'active',
    createdAt: overrides.createdAt ?? '2026-12-22T00:00:00.000Z',
    city: overrides.city ?? 'Abidjan',
    onboardingCompleted: true,
    ...overrides,
  };
}

test('getPowerUpActions exposes all common owner shortcuts on full plan', () => {
  const actions = getPowerUpActions(makeUser({ role: 'owner', plan: 'pro' }), PLANS.pro);
  const ids = actions.map((a) => a.id);

  assert.ok(ids.includes('new_ticket'));
  assert.ok(ids.includes('scan'));
  assert.ok(ids.includes('bays'));
  assert.ok(ids.includes('tickets'));
  assert.ok(ids.includes('cash'));
  assert.ok(ids.includes('pricing'));
  assert.ok(ids.includes('loyalty'));
  assert.ok(ids.includes('team'));
  assert.ok(ids.includes('sync'));
});

test('getPowerUpActions hides restricted tabs for limited manager permissions', () => {
  const cashier = makeUser({
    role: 'cashier',
    plan: 'pro',
    permissions: {
      canManagePricing: false,
      canManageTeam: false,
      canCloseCash: false,
      canAccessCash: false,
      canViewProfit: false,
      canDeleteTickets: false,
      canApplyDiscounts: false,
      canCollectPayments: true,
    },
  });

  const actions = getPowerUpActions(cashier, PLANS.pro);
  const ids = actions.map((a) => a.id);

  assert.ok(ids.includes('new_ticket'));
  assert.ok(ids.includes('scan'));
  assert.ok(ids.includes('tickets'));
  assert.ok(ids.includes('sync'));
  assert.equal(ids.includes('pricing'), false);
  assert.equal(ids.includes('team'), false);
  assert.equal(ids.includes('cash'), false);
});

test('loadPowerUpPrefs and savePowerUpPrefs persist per-owner visibility safely', () => {
  const memory = new Map<string, string>();
  const originalWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => {
        memory.set(key, value);
      },
    },
  };

  try {
    assert.deepEqual(loadPowerUpPrefs('owner_a'), DEFAULT_POWERUP_PREFS);
    savePowerUpPrefs('owner_a', { visible: false, expanded: false });
    savePowerUpPrefs('owner_b', { visible: true, expanded: true });

    assert.deepEqual(loadPowerUpPrefs('owner_a'), { visible: false, expanded: false });
    assert.deepEqual(loadPowerUpPrefs('owner_b'), { visible: true, expanded: true });

    memory.set('lavepro_powerup_prefs_v1:owner_c', '{invalid-json');
    assert.deepEqual(loadPowerUpPrefs('owner_c'), DEFAULT_POWERUP_PREFS);
  } finally {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  }
});
