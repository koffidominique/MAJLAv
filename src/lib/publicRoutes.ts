export type LegalSection = 'cgu' | 'privacy' | 'legal';

/** Return the route portion of a hash URL, without its query string. */
export function normalizeHashRoute(hash: string): string {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const route = raw.split('?')[0] ?? '';
  return route.replace(/^\/+|\/+$/g, '');
}

/** The public shop is also the logged-out home page. */
export function isLandingRoute(hash: string): boolean {
  const route = normalizeHashRoute(hash);
  return route === '' || route === 'landing';
}

export function getAuthRoute(hash: string): 'login' | 'register' | null {
  const route = normalizeHashRoute(hash);
  if (route === 'login') return 'login';
  if (route === 'register') return 'register';
  return null;
}

/** Registration only offers the free trial; ignore legacy paid-plan links. */
export function getRequestedPlan(_hash: string): 'free_trial' {
  return 'free_trial';
}

/** Legal pages have stable URLs so they can be shared and opened directly. */
export function getLegalSection(hash: string): LegalSection | null {
  const route = normalizeHashRoute(hash);
  if (route === 'cgu') return 'cgu';
  if (route === 'confidentialite' || route === 'privacy') return 'privacy';
  if (route === 'mentions-legales' || route === 'legal-mentions') return 'legal';
  if (route !== 'legal') return null;

  const queryStart = hash.indexOf('?');
  const section = queryStart >= 0
    ? new URLSearchParams(hash.slice(queryStart + 1)).get('section')
    : null;
  if (section === 'cgu' || section === 'privacy' || section === 'legal') return section;
  return 'legal';
}
