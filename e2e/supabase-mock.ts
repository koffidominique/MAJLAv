import type { Page, Route } from '@playwright/test';

/**
 * Interception réseau Supabase pour les tests E2E : auth (token/user/signup),
 * REST (toutes les tables) et Realtime (WebSocket fermé) sont servis en local,
 * aucune requête ne quitte le navigateur. Les POST/PATCH/DELETE mutent
 * l'état en mémoire, ce qui rend les parcours créations réalistes.
 */

export interface E2EUser {
  id: string;
  email: string;
  fullName: string;
}

export interface MockOptions {
  user?: E2EUser;
  /** Lignes REST par table — mutables : les INSERT y sont ajoutés. */
  tables?: Record<string, Record<string, unknown>[]>;
  /** La connexion échoue (400 invalid credentials). */
  loginFails?: boolean;
}

export const DEFAULT_USER: E2EUser = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'owner@e2e.ci',
  fullName: 'Owner E2E',
};

export const STATION_ID = '33333333-3333-4333-8333-333333333333';

const nowIso = () => new Date().toISOString();

function b64url(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function buildJwt(userId: string): string {
  const issuedAt = Math.floor(Date.now() / 1000);
  const header = b64url({ alg: 'HS256', typ: 'JWT' });
  const payload = b64url({
    sub: userId,
    aud: 'authenticated',
    role: 'authenticated',
    email: `${userId}@e2e.local`,
    phone: '',
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: {},
    iat: issuedAt,
    exp: issuedAt + 3600,
    iss: 'supabase',
    session_id: 'e2e-session',
  });
  return `${header}.${payload}.e2e-signature`;
}

function authUser(user: E2EUser): Record<string, unknown> {
  const ts = nowIso();
  return {
    id: user.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: user.email,
    email_confirmed_at: ts,
    phone: '',
    confirmed_at: ts,
    last_sign_in_at: ts,
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: { full_name: user.fullName },
    identities: [
      {
        identity_id: user.id,
        id: user.id,
        user_id: user.id,
        provider: 'email',
        created_at: ts,
        updated_at: ts,
        email: user.email,
      },
    ],
    created_at: ts,
    updated_at: ts,
    is_anonymous: false,
  };
}

function sessionResponse(user: E2EUser): Record<string, unknown> {
  return {
    access_token: buildJwt(user.id),
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: 'e2e-refresh-token',
    user: authUser(user),
  };
}

/** Ligne profiles minimale : rôle owner, onboarding selon le scénario. */
export function profileRow(user: E2EUser, onboardingCompleted: boolean): Record<string, unknown> {
  return {
    id: user.id,
    full_name: user.fullName,
    email: user.email,
    phone: '+225 07 00 00 00 00',
    role: 'owner',
    plan: 'free_trial',
    status: 'active',
    trial_starts_at: null,
    trial_ends_at: null,
    created_at: '2026-01-01T00:00:00.000Z',
    city: 'Abidjan',
    owner_id: null,
    onboarding_completed: onboardingCompleted,
    permissions: null,
  };
}

/** Ligne stations minimal pour un propriétaire. */
export function stationRow(ownerId: string): Record<string, unknown> {
  return {
    id: STATION_ID,
    owner_id: ownerId,
    name: 'Station E2E',
    commune: 'Cocody',
    city: 'Abidjan',
    phone: '+225 07 00 00 00 00',
    opening_hours: '07:00 - 20:00',
    manager_name: 'Owner E2E',
    manager_phone: null,
    commission_rate: 15,
    pricing: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: null,
  };
}

function tableFromUrl(url: URL): string {
  const marker = '/rest/v1/';
  const index = url.pathname.indexOf(marker);
  return url.pathname.slice(index + marker.length).split('?')[0] ?? '';
}

async function handleRest(route: Route, tables: Record<string, Record<string, unknown>[]>) {
  const request = route.request();
  const url = new URL(request.url());
  const table = tableFromUrl(url);
  const rows = tables[table] ?? (tables[table] = []);
  const method = request.method();
  const prefer = request.headers()['prefer'] ?? '';
  const wantsRepresentation = prefer.includes('return=representation');

  if (method === 'GET') {
    const accept = request.headers()['accept'] ?? '';
    if (accept.includes('vnd.pgrst.object+json')) {
      if (rows.length === 0) {
        // Comportement PostgREST réel pour maybeSingle() sans ligne.
        await route.fulfill({
          status: 406,
          json: {
            code: 'PGRST116',
            details: null,
            hint: null,
            message: 'JSON object requested, multiple (or no) rows returned',
          },
        });
        return;
      }
      await route.fulfill({ json: rows[0] });
      return;
    }
    await route.fulfill({ json: rows });
    return;
  }

  if (method === 'POST') {
    const body = request.postDataJSON() as Record<string, unknown> | Record<string, unknown>[];
    const inserted = Array.isArray(body) ? body : [body];
    for (const row of inserted) rows.push(row);
    await route.fulfill({ status: 201, ...(wantsRepresentation ? { json: inserted } : {}) });
    return;
  }

  if (method === 'PATCH' || method === 'PUT') {
    const body = request.postDataJSON() as Record<string, unknown> | null;
    if (body && !Array.isArray(body)) {
      const idMatch = url.search.match(/id=eq\.([^&]+)/);
      const targets = idMatch
        ? rows.filter((row) => row.id === idMatch[1])
        : rows;
      for (const row of targets) Object.assign(row, body);
      await route.fulfill({
        status: 200,
        ...(wantsRepresentation ? { json: targets } : {}),
      });
      return;
    }
    await route.fulfill({ status: 204 });
    return;
  }

  if (method === 'DELETE') {
    const idMatch = url.search.match(/id=eq\.([^&]+)/);
    let removed: Record<string, unknown>[] = rows;
    if (idMatch) {
      removed = rows.filter((row) => row.id === idMatch[1]);
      tables[table] = rows.filter((row) => row.id !== idMatch[1]);
    } else {
      tables[table] = [];
    }
    await route.fulfill({
      status: 200,
      ...(wantsRepresentation ? { json: removed } : {}),
    });
    return;
  }

  await route.fulfill({ status: 204 });
}

/** Installe toutes les interceptions Supabase sur la page. */
export async function mockSupabase(page: Page, options: MockOptions = {}): Promise<void> {
  const user = options.user ?? DEFAULT_USER;
  const tables = options.tables ?? {};

  // Génériques d'abord (les routes enregistrées après ont la priorité).
  await page.route('**/functions/v1/**', (route) => route.fulfill({ json: {} }));
  await page.route('**/rest/v1/**', (route) => handleRest(route, tables));

  // Auth — enregistrées en dernier : priorité sur les génériques.
  await page.route('**/auth/v1/token*', async (route) => {
    if (options.loginFails) {
      await route.fulfill({
        status: 400,
        json: {
          error: 'invalid_grant',
          error_description: 'Invalid login credentials',
        },
      });
      return;
    }
    await route.fulfill({ json: sessionResponse(user) });
  });
  await page.route('**/auth/v1/signup*', (route) => route.fulfill({ json: authUser(user) }));
  await page.route('**/auth/v1/user*', (route) => route.fulfill({ json: authUser(user) }));
  await page.route('**/auth/v1/logout*', (route) => route.fulfill({ json: {} }));
  await page.route('**/auth/v1/verify*', (route) => route.fulfill({ json: {} }));
  await page.route('**/auth/v1/recover*', (route) => route.fulfill({ json: {} }));
  await page.route('**/auth/v1/otp*', (route) => route.fulfill({ json: {} }));

  // Realtime : WebSocket fermé immédiatement (aucun temps réel en E2E).
  await page.routeWebSocket(/supabase/i, (socket) => socket.close());
}

/** Remplit et soumet le formulaire de connexion. */
export async function loginAs(page: Page, user: E2EUser = DEFAULT_USER): Promise<void> {
  await page.getByPlaceholder('ex. seydou@etoilelavage.ci').fill(user.email);
  await page.getByPlaceholder('Votre mot de passe').fill('mot-de-passe-e2e');
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
}
