import type { LegalSection } from '../lib/publicRoutes';

export const OWNER_TABS = [
  'dashboard',
  'bays',
  'tickets',
  'loyalty',
  'team',
  'payroll',
  'attendance',
  'performance',
  'pricing',
  'finance',
  'cash',
  'fleets',
  'reports',
  'subscription',
  'support',
  'audit',
  'settings',
] as const;

export type OwnerTab = (typeof OWNER_TABS)[number];
export type WebmasterTab = 'console' | 'audit' | 'dashboard' | 'clients' | 'payments' | 'support' | 'access' | 'password' | 'seasonal' | 'catalog';
export type WebmasterPath = '/webmaster' | `/webmaster/${Exclude<WebmasterTab, 'console'>}`;

export type AppRoute =
  | { name: 'home'; path: '/' }
  | { name: 'login'; path: '/login' }
  | { name: 'register'; path: '/register' }
  | { name: 'reset-password'; path: '/reset-password' }
  | { name: 'verify-email'; path: '/verify-email' }
  | { name: 'invite'; path: `/invite/${string}`; token: string }
  | { name: 'legal'; path: '/legal'; section: LegalSection }
  | { name: 'webmaster'; path: WebmasterPath; tab: WebmasterTab }
  | { name: 'app'; path: `/app/${OwnerTab}`; tab: OwnerTab }
  | { name: 'not-found'; path: string };

export interface RouterLocation {
  /** Raw hash is retained for Supabase callback compatibility. */
  hash: string;
  path: string;
  route: AppRoute;
}

export function isOwnerTab(value: string | undefined): value is OwnerTab {
  return Boolean(value && (OWNER_TABS as readonly string[]).includes(value));
}

function legalSection(value: string | null): LegalSection {
  if (value === 'cgu' || value === 'privacy') return value;
  return 'legal';
}

/** Parse the application hash without reading browser globals. */
export function parseRouteHash(hash: string): AppRoute {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const queryStart = raw.indexOf('?');
  const path = (queryStart >= 0 ? raw.slice(0, queryStart) : raw) || '/';
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const query = queryStart >= 0 ? new URLSearchParams(raw.slice(queryStart + 1)) : new URLSearchParams();
  const segments = normalized.split('/').filter(Boolean);

  if (normalized === '/' || normalized === '/landing') return { name: 'home', path: '/' };
  if (normalized === '/login') return { name: 'login', path: '/login' };
  if (normalized === '/register') return { name: 'register', path: '/register' };
  if (normalized === '/reset-password') return { name: 'reset-password', path: '/reset-password' };
  if (normalized === '/verify-email') return { name: 'verify-email', path: '/verify-email' };
  if (normalized === '/cgu') return { name: 'legal', path: '/legal', section: 'cgu' };
  if (normalized === '/confidentialite' || normalized === '/privacy') {
    return { name: 'legal', path: '/legal', section: 'privacy' };
  }
  if (normalized === '/mentions-legales') return { name: 'legal', path: '/legal', section: 'legal' };
  if (normalized === '/legal') {
    return { name: 'legal', path: '/legal', section: legalSection(query.get('section')) };
  }
  if (segments[0] === 'invite' && segments[1]) {
    try {
      const token = decodeURIComponent(segments[1]);
      return { name: 'invite', path: `/invite/${segments[1]}`, token };
    } catch {
      return { name: 'not-found', path: normalized };
    }
  }
  if (segments[0] === 'webmaster') {
    const requestedTab = segments[1] as WebmasterTab;
    const tabs: WebmasterTab[] = ['audit', 'dashboard', 'clients', 'payments', 'support', 'access', 'password', 'seasonal', 'catalog'];
    const tab = tabs.includes(requestedTab) ? requestedTab : 'console';
    return {
      name: 'webmaster',
      path: (tab === 'console' ? '/webmaster' : `/webmaster/${tab}`) as WebmasterPath,
      tab,
    };
  }
  if (segments[0] === 'app' && isOwnerTab(segments[1]) && segments.length === 2) {
    return { name: 'app', path: `/app/${segments[1]}`, tab: segments[1] };
  }
  // Short deep links such as #/tickets are supported as well as #/app/tickets.
  if (segments.length === 1 && isOwnerTab(segments[0])) {
    return { name: 'app', path: `/app/${segments[0]}`, tab: segments[0] };
  }
  return { name: 'not-found', path: normalized };
}

export function parseRouterLocation(hash: string): RouterLocation {
  const path = (hash.startsWith('#') ? hash.slice(1) : hash).split('?')[0] || '/';
  return { hash, path: path.startsWith('/') ? path : `/${path}`, route: parseRouteHash(hash) };
}

export function toHash(to: string): string {
  const path = to.startsWith('#') ? to.slice(1) : to;
  const normalized = path.startsWith('/') ? path : `/${path || ''}`;
  return `#${normalized || '/'}`;
}
