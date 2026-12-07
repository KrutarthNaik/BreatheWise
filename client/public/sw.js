self.__BW_BUILD_MANIFEST__ = { version: 'dev', assets: [] };
try {
  importScripts('/sw-manifest.js');
} catch (_err) {
  // Dev mode or manifest unavailable: core shell assets still cache cleanly
}

const CACHE_PREFIX = 'breathewise-shell-';
const BUILD_VERSION = (self.__BW_BUILD_MANIFEST__ && self.__BW_BUILD_MANIFEST__.version) || 'v1';
const CACHE_NAME = `${CACHE_PREFIX}${BUILD_VERSION}`;

const CORE_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon.svg',
  '/sw-manifest.js',
];

const BUILT_ASSETS = Array.isArray(self.__BW_BUILD_MANIFEST__ && self.__BW_BUILD_MANIFEST__.assets)
  ? self.__BW_BUILD_MANIFEST__.assets
  : [];

const PRECACHE_URLS = Array.from(new Set([...CORE_SHELL_ASSETS, ...BUILT_ASSETS]));
const STATIC_ASSET_RE = /\.(?:js|css|png|svg|ico|webmanifest|woff2?|ttf)$/i;
const SENSITIVE_QUERY_RE = /(?:^|[?&])(api_?key|token|secret|auth|password)=/i;

self.addEventListener('install', (event) => {
  const isFreshInstall = !self.registration || !self.registration.active;
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        PRECACHE_URLS.map(async (url) => {
          try {
            const response = await fetch(url, { cache: 'reload' });
            if (response && response.ok) {
              await cache.put(url, response);
            }
          } catch (_err) {
            // Ignore individual precache failures so install remains resilient
          }
        })
      );
      if (isFreshInstall) {
        await self.skipWaiting();
      }
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isCacheableStaticResponse(response) {
  if (!response || response.status !== 200 || response.type !== 'basic') {
    return false;
  }
  const cacheControl = (response.headers.get('Cache-Control') || '').toLowerCase();
  return !cacheControl.includes('no-store') && !cacheControl.includes('private');
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  if (request.headers && request.headers.get('Authorization')) {
    return;
  }

  let url;
  try {
    url = new URL(request.url);
  } catch (_err) {
    return;
  }

  // Never cache cross-origin APIs (Open-Meteo, Nominatim, Gemini, remote backend)
  if (url.origin !== self.location.origin) {
    return;
  }

  if (SENSITIVE_QUERY_RE.test(url.search)) {
    return;
  }

  // Never cache API endpoints, AI responses, or sw.js itself
  if (
    url.pathname === '/api' ||
    url.pathname.startsWith('/api/') ||
    url.pathname === '/sw.js'
  ) {
    return;
  }

  if (url.pathname === '/sw-manifest.js') {
    event.respondWith(
      fetch(request).catch(() => caches.match('/sw-manifest.js'))
    );
    return;
  }

  const acceptHeader = request.headers ? request.headers.get('Accept') || '' : '';
  const isNavigation = request.mode === 'navigate' || acceptHeader.includes('text/html');

  if (isNavigation) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isCacheableStaticResponse(response)) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy)).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cachedHtml = (await caches.match('/index.html')) || (await caches.match('/'));
          if (cachedHtml) return cachedHtml;
          return new Response('BreatheWise is offline and the cached app shell is unavailable.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        })
    );
    return;
  }

  if (STATIC_ASSET_RE.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (isCacheableStaticResponse(response)) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        });
      })
    );
  }
});
