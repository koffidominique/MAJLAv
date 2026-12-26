import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  buildAuthCallbackUrl,
  completeAuthCallback,
  prepareAuthCallback,
  sanitizeAuthRoute,
} from '../src/lib/authCallback.ts';
import { mapSupabaseAuthError } from '../src/lib/authErrors.ts';
import {
  getAuthRoute,
  getLegalSection,
  getRequestedPlan,
  isLandingRoute,
} from '../src/lib/publicRoutes.ts';
import { getRouteGuard, hasPlanAccess } from '../src/router/guards.tsx';
import { parseRouteHash } from '../src/router/types.ts';
import type { UserAccount } from '../src/types.ts';

function makeUser(overrides: Partial<UserAccount>): UserAccount {
  return {
    id: 'usr_1',
    fullName: 'Test User',
    email: 'test@lavepro.ci',
    phone: '0700000000',
    city: 'Abidjan',
    role: 'owner',
    plan: 'starter',
    status: 'active',
    onboardingCompleted: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

test('authCallback: sanitizes internal routes, blocks open redirects, and strips tokens', () => {
  assert.equal(sanitizeAuthRoute('/login'), '#/login');
  assert.equal(sanitizeAuthRoute('#/reset-password'), '#/reset-password');
  assert.equal(sanitizeAuthRoute('#/invite/abc-123_def'), '#/invite/abc-123_def');
  assert.equal(sanitizeAuthRoute('https://evil.example/phish'), null);
  assert.equal(sanitizeAuthRoute('//evil.example'), null);
  assert.equal(sanitizeAuthRoute('#/webmaster'), null);

  const callbackUrl = buildAuthCallbackUrl('#/reset-password', 'https://lavepro.ci');
  assert.equal(callbackUrl, 'https://lavepro.ci/?next=%23%2Freset-password');

  const prepared = prepareAuthCallback(
    'https://lavepro.ci/#/reset-password#access_token=secret&refresh_token=refresh'
  );
  assert.equal(prepared.hasAuthCallback, true);
  assert.equal(prepared.target, '#/reset-password');
  assert.ok(prepared.href.includes('next=%23%2Freset-password'));

  const completed = completeAuthCallback(prepared, prepared.href);
  assert.equal(completed.href, 'https://lavepro.ci/#/reset-password');
  assert.equal(completed.error, null);
  assert.ok(!completed.href.includes('access_token'));
  assert.ok(!completed.href.includes('refresh_token'));
});

test('publicRoutes: parses landing, auth, plan, and legal sections safely', () => {
  assert.equal(isLandingRoute(''), true);
  assert.equal(isLandingRoute('#/landing'), true);
  assert.equal(getAuthRoute('#/login'), 'login');
  assert.equal(getAuthRoute('#/register?plan=pro'), 'register');
  assert.equal(getRequestedPlan('#/register?plan=pro'), 'free_trial');
  assert.equal(getRequestedPlan('#/register?plan=starter'), 'free_trial');
  assert.equal(getRequestedPlan('#/register?plan=free_trial'), 'free_trial');
  assert.equal(getRequestedPlan('#/register'), 'free_trial');
  assert.equal(getRequestedPlan('#/register?plan=enterprise'), 'free_trial');
  assert.equal(getLegalSection('#/confidentialite'), 'privacy');
  assert.equal(getLegalSection('#/legal?section=cgu'), 'cgu');
});

test('webmaster routes: exposes seasonal campaign management only through the existing admin route', () => {
  assert.deepEqual(parseRouteHash('#/webmaster/seasonal'), {
    name: 'webmaster',
    path: '/webmaster/seasonal',
    tab: 'seasonal',
  });
  assert.equal(parseRouteHash('#/webmaster/seasonal').name, 'webmaster');
});

test('routeGuards: enforces auth, webmaster, onboarding, and plan restrictions', () => {
  assert.equal(getRouteGuard({ name: 'app', path: '/app/dashboard', tab: 'dashboard' }, null, 0), 'auth');
  assert.equal(
    getRouteGuard({ name: 'webmaster', path: '/webmaster', tab: 'dashboard' }, makeUser({ role: 'owner' }), 1),
    'webmaster'
  );
  assert.equal(
    getRouteGuard({ name: 'webmaster', path: '/webmaster', tab: 'dashboard' }, makeUser({ role: 'super_admin' }), 0),
    null
  );
  assert.equal(
    getRouteGuard({ name: 'app', path: '/app/dashboard', tab: 'dashboard' }, makeUser({ onboardingCompleted: false }), 0),
    'onboarding'
  );
  assert.equal(
    getRouteGuard({ name: 'app', path: '/app/fleets', tab: 'fleets' }, makeUser({ plan: 'starter' }), 1),
    'plan'
  );
  assert.equal(
    getRouteGuard({ name: 'app', path: '/app/fleets', tab: 'fleets' }, makeUser({ plan: 'pro' }), 1),
    null
  );
  assert.equal(hasPlanAccess(makeUser({ plan: 'starter' }), 'loyalty'), false);
  assert.equal(hasPlanAccess(makeUser({ plan: 'starter' }), 'reports'), false);
  assert.equal(hasPlanAccess(makeUser({ plan: 'starter' }), 'payroll'), true);
  assert.equal(hasPlanAccess(makeUser({ plan: 'pro' }), 'loyalty'), true);
  assert.equal(hasPlanAccess(makeUser({ plan: 'pro' }), 'reports'), true);
});

test('mapSupabaseAuthError translates known auth errors to French', () => {
  assert.equal(
    mapSupabaseAuthError('For security purposes, you can only request this after 60 seconds.'),
    'Trop de demandes répétées. Patientez une minute puis réessayez.'
  );
  assert.equal(
    mapSupabaseAuthError('New password should be different from the old password.'),
    'Le nouveau mot de passe doit être différent de l’ancien.'
  );
  assert.equal(
    mapSupabaseAuthError('Invalid login credentials'),
    'E-mail ou mot de passe incorrect.'
  );
  assert.equal(
    mapSupabaseAuthError('User already registered'),
    'Un compte existe déjà avec cette adresse e-mail.'
  );
  assert.equal(
    mapSupabaseAuthError('Invalid Refresh Token: Refresh Token Not Found'),
    'Le lien de réinitialisation a expiré ou n’est plus valide. Demandez un nouveau lien.'
  );
  assert.equal(
    mapSupabaseAuthError('Auth session missing!'),
    'Le lien de réinitialisation a expiré ou n’est plus valide. Demandez un nouveau lien.'
  );
});

test('mapSupabaseAuthError passes unknown messages through unchanged', () => {
  assert.equal(mapSupabaseAuthError('Some brand new Supabase message'), 'Some brand new Supabase message');
  assert.equal(mapSupabaseAuthError(''), '');
});
