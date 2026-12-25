const SW_URL = new URL(self.location.href);
const SW_BUILD_ID = SW_URL.searchParams.get('v') || 'dev';
const CACHE_PREFIX = 'bookindex';
const CACHE_NAME = `bookindex-shell-${SW_BUILD_ID}`;
const SHELL_CACHE_NAME = `${CACHE_PREFIX}-shell-${SW_BUILD_ID}`;
const RUNTIME_CACHE_NAME = `${CACHE_PREFIX}-runtime-v1`;
const TILE_CACHE_NAME = `${CACHE_PREFIX}-tiles-v1`;
const MEDIA_CACHE_NAME = `${CACHE_PREFIX}-media-v1`;
const OFFLINE_URL = './index.html';
// Never serve a legacy copy of the unverified semantic-graph consumer.
const RESEARCH_MAP_PATH = new URL('./scripts/viz/research-map.js', self.location.href).pathname;

const MAX_RUNTIME_ENTRIES = 180;
const MAX_TILE_ENTRIES = 1000;
const MAX_MEDIA_ENTRIES = 400;

const TILE_HOSTS = new Set([
  'tile.openstreetmap.org',
  'a.tile.openstreetmap.org',
  'b.tile.openstreetmap.org',
  'c.tile.openstreetmap.org',
  'basemaps.cartocdn.com',
  'server.arcgisonline.com',
  'tile.opentopomap.org',
  'a.tile.opentopomap.org',
  'b.tile.opentopomap.org',
  'c.tile.opentopomap.org',
]);

const EXTERNAL_MEDIA_HOST_SUFFIXES = [
  'wikimedia.org',
  'wikimediausercontent.com',
  'gramoty.ru',
  'inslav.ru',
  'samskrtam.ru',
];

// Match the unversioned requests made by the standalone app under the dev worker.
const DATA_MODULE_ASSETS = [
  './data/modules/manifest.json',
  './data/modules/00-metadata.json',
  './data/modules/10-names.json',
  './data/modules/11-toponyms.json',
  './data/modules/12-ethnonyms.json',
  './data/modules/13-languages.json',
  './data/modules/14-lexicon.json',
  './data/modules/20-lectures.json',
  './data/modules/21-materials.json',
  './data/modules/22-crosswalk.json',
  './data/modules/30-scholar.json',
  './data/modules/99-extra.json',
].map((asset) => SW_BUILD_ID === 'dev' ? asset : `${asset}?v=${SW_BUILD_ID}`);

const SHELL_ASSETS = [
  './index.html',
  './aaz-index.html',
  './404.html',
  './robots.txt',
  './sitemap.xml',
  './manifest.webmanifest',
  './icon-192.svg',
  './icon-512.svg',
  './zaliznyak_portrait.webp',
  './vendor/fuse.basic.min.js',
  './vendor/d3.v7.min.js',
  './vendor/alpinejs.cdn.min.js',
  './vendor/leaflet.css',
  './vendor/leaflet.js',
  ...DATA_MODULE_ASSETS,
];

function isCacheableResponse(response) {
  if (!response) return false;
  if (response.type === 'error') return false;
  if (response.type === 'opaque') return true;
  return response.status >= 200 && response.status < 300;
}

function isTileRequest(request, url) {
  if (!url || !request) return false;
  if (request.destination !== 'image') return false;
  if (TILE_HOSTS.has(url.hostname)) return true;
  if (/\/MapServer\/tile\//i.test(url.pathname)) return true;
  return false;
}

function isExternalAssetRequest(request, url) {
  return false;
}

function isExternalMediaRequest(request, url) {
  if (!url || !request) return false;
  if (isTileRequest(request, url)) return false;
  if (!(request.destination === 'image' || request.destination === 'audio' || request.destination === 'video')) {
    return false;
  }
  return EXTERNAL_MEDIA_HOST_SUFFIXES.some((suffix) => url.hostname === suffix || url.hostname.endsWith(`.${suffix}`));
}

async function matchFromCaches(request, cacheNames) {
  for (const cacheName of cacheNames) {
    const cache = await caches.open(cacheName);
    const hit = await cache.match(request);
    if (hit) return hit;
  }
  return null;
}

async function evictLegacyResearchMap(cacheName) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  await Promise.all(keys.filter((request) => {
    const url = new URL(request.url);
    return url.origin === self.location.origin && url.pathname === RESEARCH_MAP_PATH;
  }).map((request) => cache.delete(request)));
}

async function trimCacheEntries(cacheName, maxEntries) {
  if (!maxEntries || maxEntries <= 0) return;
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  const overflow = keys.length - maxEntries;
  if (overflow <= 0) return;
  await Promise.all(keys.slice(0, overflow).map((key) => cache.delete(key)));
}

async function putInCache(cacheName, request, response, maxEntries = 0) {
  if (!isCacheableResponse(response)) return response;
  try {
    const copy = response.clone();
    const cache = await caches.open(cacheName);
    await cache.put(request, copy);
    if (maxEntries > 0) {
      await trimCacheEntries(cacheName, maxEntries);
    }
  } catch (err) {
    // Ignore cache failures
  }
  return response;
}

function networkFirstNavigate(event) {
  const request = event.request;
  const network = fetch(request);
  // Let the browser consume the response while its copy is cached.
  event.waitUntil(network.then((response) => putInCache(SHELL_CACHE_NAME, request, response)).catch(() => {}));
  return network.catch(async () => {
    const fallback = await matchFromCaches(request, [SHELL_CACHE_NAME, RUNTIME_CACHE_NAME]);
    if (fallback) return fallback;
    const offline = (await caches.match(OFFLINE_URL))
      || await matchFromCaches(OFFLINE_URL, [SHELL_CACHE_NAME, RUNTIME_CACHE_NAME]);
    return offline || Response.error();
  });
}

async function cacheFirst(request, cacheName, maxEntries, fallbackCaches = []) {
  const cached = await matchFromCaches(request, [cacheName, ...fallbackCaches]);
  if (cached) return cached;
  const network = await fetch(request);
  await putInCache(cacheName, request, network, maxEntries);
  return network;
}

async function staleWhileRevalidate(request, cacheName, maxEntries, fallbackCaches = []) {
  const cached = await matchFromCaches(request, [cacheName, ...fallbackCaches]);
  const networkPromise = fetch(request)
    .then((response) => putInCache(cacheName, request, response, maxEntries))
    .catch(() => null);

  if (cached) return { response: cached, refresh: networkPromise };
  const network = await networkPromise;
  return { response: network || Response.error(), refresh: null };
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('message', (event) => {
  const data = event && event.data ? event.data : null;
  if (data && data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL_CACHE_NAME, RUNTIME_CACHE_NAME, TILE_CACHE_NAME, MEDIA_CACHE_NAME]);
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith(`${CACHE_PREFIX}-`) && !keep.has(key))
        .map((key) => caches.delete(key))
    );
    // Preserve other offline assets; evict only review-sensitive map scripts.
    await Promise.all([SHELL_CACHE_NAME, RUNTIME_CACHE_NAME].map((cacheName) =>
      evictLegacyResearchMap(cacheName).catch(() => {})
    ));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (!request || request.method !== 'GET') return;
  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;

  // This consumer is unsafe if loaded from an earlier release. The old
  // runtime cache persists across builds; neither stale nor offline fallback
  // is allowed for this exact script (including old query-string variants).
  if (sameOrigin && url.pathname === RESEARCH_MAP_PATH) {
    event.respondWith(fetch(request, { cache: 'no-store' }).catch(() => Response.error()));
    return;
  }

  if (request.mode === 'navigate' && sameOrigin) {
    event.respondWith(networkFirstNavigate(event));
    return;
  }

  if (sameOrigin) {
    event.respondWith(cacheFirst(request, RUNTIME_CACHE_NAME, MAX_RUNTIME_ENTRIES, [SHELL_CACHE_NAME]).catch(() => Response.error()));
    return;
  }

  if (isExternalAssetRequest(request, url)) {
    event.respondWith((async () => {
      const result = await staleWhileRevalidate(request, RUNTIME_CACHE_NAME, MAX_RUNTIME_ENTRIES);
      if (result.refresh) event.waitUntil(result.refresh);
      return result.response;
    })());
    return;
  }

  if (isTileRequest(request, url)) {
    event.respondWith(cacheFirst(request, TILE_CACHE_NAME, MAX_TILE_ENTRIES).catch(() => Response.error()));
    return;
  }

  if (isExternalMediaRequest(request, url)) {
    event.respondWith((async () => {
      const result = await staleWhileRevalidate(request, MEDIA_CACHE_NAME, MAX_MEDIA_ENTRIES);
      if (result.refresh) event.waitUntil(result.refresh);
      return result.response;
    })());
  }
});
