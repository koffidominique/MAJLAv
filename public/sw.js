const CACHE_NAME = 'lavepro-ci-shell-v6';
const MANIFEST_URL = '/manifest.webmanifest';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
];

async function isValidManifest(response) {
  if (!response || !response.ok || response.redirected) return false;
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html')) return false;
  try {
    const manifest = await response.clone().json();
    return manifest !== null && typeof manifest === 'object' && !Array.isArray(manifest);
  } catch {
    return false;
  }
}

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      const previousManifest = await caches.match(MANIFEST_URL);
      await cache.addAll(STATIC_ASSETS).catch(() => undefined);

      let hasManifest = false;
      try {
        const response = await fetch(MANIFEST_URL, { credentials: 'include' });
        if (await isValidManifest(response)) {
          await cache.put(MANIFEST_URL, response);
          hasManifest = true;
        }
      } catch {
        // Keep a previous valid manifest when the network is unavailable.
      }

      if (!hasManifest && previousManifest && (await isValidManifest(previousManifest))) {
        await cache.put(MANIFEST_URL, previousManifest);
      }
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never cache Supabase API mutations/auth calls or Vite HMR/dev internals
  if (
    url.hostname.endsWith('.supabase.co') ||
    url.hostname.endsWith('.supabase.in') ||
    url.pathname.startsWith('/rest/v1/') ||
    url.pathname.startsWith('/auth/v1/') ||
    url.pathname.startsWith('/functions/v1/') ||
    url.pathname.startsWith('/@vite') ||
    url.pathname.startsWith('/__vite') ||
    url.pathname.includes('hot-update')
  ) {
    return;
  }

  // Keep a valid manifest available offline, but never cache an SSO/HTML response.
  if (url.origin === self.location.origin && url.pathname === MANIFEST_URL) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(MANIFEST_URL);
        try {
          const response = await fetch(request, { credentials: 'include' });
          if (await isValidManifest(response)) {
            await cache.put(MANIFEST_URL, response.clone()).catch(() => undefined);
            return response;
          }
          if (cached && (await isValidManifest(cached))) return cached;
          return response;
        } catch (error) {
          if (cached && (await isValidManifest(cached))) return cached;
          throw error;
        }
      })
    );
    return;
  }

  // Navigation requests: always revalidate the shell when the network is
  // available. Only a network failure may fall back to the cached shell.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((response) => {
          if (response.ok && !response.redirected) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', clone));
          }
          return response;
        })
        .catch(() => caches.match('/index.html').then((cached) => cached || caches.match('/')))
    );
    return;
  }

  // A hashed asset must never be served from an old cache while the network
  // is available. This prevents a previous React bundle from calling the
  // retired cash RPC after a deployment. The cached copy is only an offline
  // fallback, and HTML responses are never stored as JavaScript assets.
  const isSameOrigin = url.origin === self.location.origin;
  const isGoogleFont =
    url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';

  if (isSameOrigin) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        try {
          const response = await fetch(request, { cache: 'no-cache' });
          const contentType = (response.headers.get('content-type') || '').toLowerCase();
          if (response.status === 200 && !contentType.includes('text/html')) {
            await cache.put(request, response.clone()).catch(() => undefined);
          }
          return response;
        } catch (error) {
          const cached = await cache.match(request);
          if (cached) return cached;
          throw error;
        }
      })
    );
    return;
  }

  // Google Fonts can remain stale-while-revalidate; they are not application code.
  if (isGoogleFont) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && (response.status === 200 || response.type === 'opaque')) {
              const clone = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
            }
            return response;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
  }
});


self.addEventListener('push', (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { payload = { body: event.data ? event.data.text() : '' }; }
  const title = payload.title || 'LavePro CI';
  event.waitUntil(self.registration.showNotification(title, {
    body: payload.body || 'Vous avez une nouvelle alerte.',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: payload.tag || 'lavepro-alert',
    data: { url: payload.url || '/' },
  }));
});

function resolveNotificationUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return '/';
  try {
    const resolved = new URL(rawUrl, self.location.origin);
    if (resolved.origin !== self.location.origin) return '/';
    if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') return '/';
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return '/';
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = resolveNotificationUrl(event.notification.data && event.notification.data.url);
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    const existing = clients.find((client) => 'focus' in client);
    if (existing) {
      existing.navigate(target);
      return existing.focus();
    }
    return self.clients.openWindow(target);
  }));
});
