import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

function createSwVmHarness(distDir: string, options?: { hasActiveWorker?: boolean }) {
  const cacheStore = new Map<string, Map<string, Response>>();
  const listeners = new Map<string, Array<(event: any) => void>>();
  let skipWaitingCalls = 0;
  let claimsCalls = 0;
  let isOnline = true;
  const networkCalls: string[] = [];

  const getKey = (reqOrUrl: Request | string): string => {
    const raw = typeof reqOrUrl === 'string' ? reqOrUrl : reqOrUrl.url;
    try {
      const u = new URL(raw, 'https://breathewise.local');
      if (u.origin === 'https://breathewise.local') {
        return u.pathname + u.search;
      }
      return u.href;
    } catch {
      return raw;
    }
  };

  const cachesApi = {
    async open(name: string) {
      if (!cacheStore.has(name)) {
        cacheStore.set(name, new Map());
      }
      const bucket = cacheStore.get(name)!;
      return {
        async put(req: Request | string, res: Response) {
          bucket.set(getKey(req), res.clone());
        },
        async match(req: Request | string) {
          const hit = bucket.get(getKey(req));
          return hit ? hit.clone() : undefined;
        },
      };
    },
    async match(req: Request | string) {
      const key = getKey(req);
      for (const bucket of cacheStore.values()) {
        const hit = bucket.get(key);
        if (hit) return hit.clone();
      }
      return undefined;
    },
    async keys() {
      return Array.from(cacheStore.keys());
    },
    async delete(name: string) {
      return cacheStore.delete(name);
    },
  };

  const makeMockResponse = (body: string, contentType: string, status = 200): Response => {
    const res = new Response(body, { status, headers: { 'Content-Type': contentType } });
    Object.defineProperty(res, 'type', { value: 'basic' });
    return res;
  };

  const swFetch = async (input: Request | string) => {
    const rawUrl = typeof input === 'string' ? input : input.url;
    const url = new URL(rawUrl, 'https://breathewise.local');
    networkCalls.push(url.href);
    if (!isOnline) {
      throw new TypeError('NetworkError when attempting to fetch resource.');
    }
    if (url.origin !== 'https://breathewise.local') {
      return makeMockResponse('{"current":{"pm2_5":140}}', 'application/json');
    }
    if (url.pathname.startsWith('/api/')) {
      return makeMockResponse('{"ok":true}', 'application/json');
    }
    const relPath = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\//, '');
    const fullPath = path.join(distDir, relPath);
    if (!fs.existsSync(fullPath)) {
      return makeMockResponse('Not Found', 'text/plain', 404);
    }
    const content = fs.readFileSync(fullPath);
    const ext = path.extname(fullPath);
    const mime =
      ext === '.html'
        ? 'text/html'
        : ext === '.js'
        ? 'application/javascript'
        : ext === '.css'
        ? 'text/css'
        : ext === '.svg'
        ? 'image/svg+xml'
        : ext === '.png'
        ? 'image/png'
        : 'application/octet-stream';
    const res = new Response(content, { status: 200, headers: { 'Content-Type': mime } });
    Object.defineProperty(res, 'type', { value: 'basic' });
    return res;
  };

  const swGlobal: any = {
    location: { origin: 'https://breathewise.local' },
    registration: { active: options?.hasActiveWorker ? {} : null },
    caches: cachesApi,
    fetch: swFetch,
    Response,
    Request,
    URL,
    Promise,
    Set,
    Array,
    clients: {
      async claim() {
        claimsCalls += 1;
      },
    },
    skipWaiting: async () => {
      skipWaitingCalls += 1;
    },
    importScripts(scriptPath: string) {
      const target = path.join(distDir, scriptPath.replace(/^\//, ''));
      const code = fs.readFileSync(target, 'utf8');
      vm.runInContext(code, context);
    },
    addEventListener(type: string, handler: (event: any) => void) {
      const list = listeners.get(type) || [];
      list.push(handler);
      listeners.set(type, list);
    },
  };
  swGlobal.self = swGlobal;

  const context = vm.createContext(swGlobal);
  const swSource = fs.readFileSync(path.join(distDir, 'sw.js'), 'utf8');
  vm.runInContext(swSource, context);

  const dispatchExtendable = async (type: string, extra: Record<string, any> = {}) => {
    const promises: Promise<any>[] = [];
    const handlers = listeners.get(type) || [];
    for (const h of handlers) {
      h({
        ...extra,
        waitUntil(p: Promise<any>) {
          promises.push(Promise.resolve(p));
        },
      });
    }
    await Promise.all(promises);
  };

  const dispatchFetch = async (requestLike: {
    url: string;
    method?: string;
    mode?: string;
    headers?: Record<string, string>;
  }): Promise<Response | undefined> => {
    let responded: Promise<Response> | undefined;
    const headers = new Headers(requestLike.headers || {});
    const handlers = listeners.get('fetch') || [];
    for (const h of handlers) {
      h({
        request: {
          url: requestLike.url,
          method: requestLike.method || 'GET',
          mode: requestLike.mode || 'cors',
          headers,
        },
        respondWith(p: Promise<Response> | Response) {
          responded = Promise.resolve(p);
        },
      });
    }
    return responded;
  };

  return {
    cacheStore,
    networkCalls,
    setOnline(online: boolean) {
      isOnline = online;
    },
    getSkipWaitingCalls: () => skipWaitingCalls,
    getClaimsCalls: () => claimsCalls,
    dispatchInstall: () => dispatchExtendable('install'),
    dispatchActivate: () => dispatchExtendable('activate'),
    dispatchMessage: (data: any) => {
      for (const h of listeners.get('message') || []) {
        h({ data });
      }
    },
    dispatchFetch,
  };
}

describe('BreatheWise Offline-First PWA Suite', () => {
  const distDir = path.resolve(__dirname, '../../client/dist');
  const mockLocalStorage = createMemoryStorage();
  const mockSessionStorage = createMemoryStorage();
  const originalFetch = globalThis.fetch;
  const originalNavigator = globalThis.navigator;

  const setNavigatorOnline = (online: boolean) => {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        onLine: online,
      },
    });
  };

  beforeEach(() => {
    (globalThis as any).localStorage = mockLocalStorage;
    (globalThis as any).sessionStorage = mockSessionStorage;
    mockLocalStorage.clear();
    mockSessionStorage.clear();
    setNavigatorOnline(true);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: originalNavigator,
    });
  });

  it('emits valid PWA manifest, icons, HTML link tags, and build sw-manifest', () => {
    const manifestPath = path.join(distDir, 'manifest.webmanifest');
    const htmlPath = path.join(distDir, 'index.html');
    const icon192Path = path.join(distDir, 'icons/icon-192.png');
    const icon512Path = path.join(distDir, 'icons/icon-512.png');
    const swManifestPath = path.join(distDir, 'sw-manifest.js');

    assert.ok(fs.existsSync(manifestPath), 'manifest.webmanifest should exist in client/dist');
    assert.ok(fs.existsSync(swManifestPath), 'sw-manifest.js should be emitted by Vite build');

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    assert.equal(manifest.short_name, 'BreatheWise');
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.start_url, '/');
    assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3);

    const html = fs.readFileSync(htmlPath, 'utf8');
    assert.ok(html.includes('href="/manifest.webmanifest"'));
    assert.ok(html.includes('name="theme-color"'));

    const png192 = fs.readFileSync(icon192Path);
    const png512 = fs.readFileSync(icon512Path);
    assert.deepEqual(png192.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    assert.equal(png192.readUInt32BE(16), 192);
    assert.equal(png192.readUInt32BE(20), 192);
    assert.equal(png512.readUInt32BE(16), 512);
    assert.equal(png512.readUInt32BE(20), 512);
  });

  it('precaches app shell on first online visit, serves offline routes, and excludes API/AI/credentials', async () => {
    const sw = createSwVmHarness(distDir, { hasActiveWorker: false });
    await sw.cacheStore.set('breathewise-shell-old-v0', new Map());

    await sw.dispatchInstall();
    await sw.dispatchActivate();

    assert.equal(sw.getSkipWaitingCalls(), 1, 'fresh install may activate immediately');
    assert.equal(sw.getClaimsCalls(), 1);
    assert.equal(sw.cacheStore.has('breathewise-shell-old-v0'), false, 'old shell caches must be cleaned up');

    const activeCacheEntries = Array.from(sw.cacheStore.values())[0];
    assert.ok(activeCacheEntries.has('/index.html'));
    assert.ok(activeCacheEntries.has('/manifest.webmanifest'));
    const assetKeys = Array.from(activeCacheEntries.keys());
    const jsAsset = assetKeys.find((k) => k.startsWith('/assets/') && k.endsWith('.js'));
    const cssAsset = assetKeys.find((k) => k.startsWith('/assets/') && k.endsWith('.css'));
    assert.ok(jsAsset, 'hashed JS bundle must be precached');
    assert.ok(cssAsset, 'hashed CSS bundle must be precached');

    // Switch offline and verify app shell + assets still load from SW cache
    sw.setOnline(false);

    const navResponse = await sw.dispatchFetch({
      url: 'https://breathewise.local/',
      method: 'GET',
      mode: 'navigate',
      headers: { Accept: 'text/html' },
    });
    assert.ok(navResponse);
    assert.equal(navResponse.status, 200);
    const navHtml = await navResponse.text();
    assert.ok(navHtml.includes('BreatheWise'));

    const jsResponse = await sw.dispatchFetch({
      url: `https://breathewise.local${jsAsset}`,
      method: 'GET',
    });
    assert.ok(jsResponse);
    assert.equal(jsResponse.status, 200);

    // Ensure API requests, cross-origin requests, and Authorization requests are never intercepted/cached
    const apiPost = await sw.dispatchFetch({
      url: 'https://breathewise.local/api/assistant/chat',
      method: 'POST',
    });
    assert.equal(apiPost, undefined);

    const apiGet = await sw.dispatchFetch({
      url: 'https://breathewise.local/api/health',
      method: 'GET',
    });
    assert.equal(apiGet, undefined);

    const crossOrigin = await sw.dispatchFetch({
      url: 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=28.6&longitude=77.2',
      method: 'GET',
    });
    assert.equal(crossOrigin, undefined);

    const authHeaderReq = await sw.dispatchFetch({
      url: 'https://breathewise.local/manifest.webmanifest',
      method: 'GET',
      headers: { Authorization: 'Bearer secret-token' },
    });
    assert.equal(authHeaderReq, undefined);
  });

  it('defers skipWaiting on SW updates until user triggers SKIP_WAITING', async () => {
    const sw = createSwVmHarness(distDir, { hasActiveWorker: true });
    await sw.dispatchInstall();
    assert.equal(sw.getSkipWaitingCalls(), 0, 'update must not forcibly take over mid-session');

    sw.dispatchMessage({ type: 'SKIP_WAITING' });
    assert.equal(sw.getSkipWaitingCalls(), 1, 'explicit SKIP_WAITING triggers activation');
  });

  it('persists last retrieved air-quality & forecast across restarts and labels cached/expired data offline', async () => {
    const openMeteoMod = await import('../../client/src/services/openMeteo.js');
    openMeteoMod.clearAirQualityMemoryCache();

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          current: {
            time: '2026-12-07T16:00',
            pm2_5: 168.4,
            pm10: 274.2,
            nitrogen_dioxide: 62.1,
            ozone: 31.5,
            sulphur_dioxide: 18.0,
            european_aqi: 88,
            us_aqi: 218,
          },
          hourly: {
            time: ['2026-12-07T16:00', '2026-12-07T17:00'],
            pm2_5: [168.4, 152.0],
            pm10: [274.2, 240.0],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    const live = await openMeteoMod.fetchAirQuality(28.6139, 77.209, 'Delhi', 'India', { forceRefresh: true });
    assert.equal(live.isFallback, false);
    assert.equal(live.isCached, false);
    assert.equal(live.current.pm2_5, 168.4);

    // Demo Scenario must NOT overwrite persisted real AQ data
    const demo = openMeteoMod.getFallbackAirQuality('Delhi', 28.6139, 77.209);
    assert.equal(demo.isFallback, true);

    // Simulate full browser restart (memory cache cleared + sessionStorage cleared) while offline
    openMeteoMod.clearAirQualityMemoryCache();
    mockSessionStorage.clear();
    setNavigatorOnline(false);

    const restored = openMeteoMod.getPersistedAirQuality(28.6139, 77.209);
    assert.ok(restored);
    assert.equal(restored.isFallback, false);
    assert.equal(restored.isCached, true);
    assert.equal(restored.isStale, false);
    assert.equal(restored.current.pm2_5, 168.4);
    assert.deepEqual(restored.hourly.pm2_5, [168.4, 152]);

    // Backdate persisted timestamp by 20 minutes and confirm it becomes expired (isStale: true)
    const rawMap = JSON.parse(mockLocalStorage.getItem('bw_aq_persistent_v1') || '{}');
    const key = Object.keys(rawMap)[0];
    rawMap[key].cachedAt = Date.now() - 20 * 60 * 1000;
    mockLocalStorage.setItem('bw_aq_persistent_v1', JSON.stringify(rawMap));

    const lastRaw = JSON.parse(mockLocalStorage.getItem('bw_aq_last_success_v1') || '{}');
    lastRaw.cachedAt = Date.now() - 20 * 60 * 1000;
    mockLocalStorage.setItem('bw_aq_last_success_v1', JSON.stringify(lastRaw));

    openMeteoMod.clearAirQualityMemoryCache();
    const expired = openMeteoMod.getPersistedAirQuality(28.6139, 77.209);
    assert.ok(expired);
    assert.equal(expired.isStale, true);
    assert.equal(expired.isCached, true);
    assert.ok((expired.cacheAgeMinutes ?? 0) >= 20);

    const lastSuccess = openMeteoMod.getLastSuccessfulAirQuality();
    assert.ok(lastSuccess);
    assert.equal(lastSuccess.isStale, true);
    assert.equal(lastSuccess.data.city, 'Delhi');
  });

  it('reuses deterministic assistant & routine fallbacks offline and deduplicates concurrent refreshes', async () => {
    const openMeteoMod = await import('../../client/src/services/openMeteo.js');
    const apiMod = await import('../../client/src/services/api.js');
    const storageMod = await import('../../client/src/services/storage.js');

    openMeteoMod.clearAirQualityMemoryCache();
    setNavigatorOnline(false);

    let fetchCalls = 0;
    globalThis.fetch = (async () => {
      fetchCalls += 1;
      return new Response(
        JSON.stringify({
          current: { time: '2026-12-07T16:00', pm2_5: 112.5, pm10: 190.0 },
          hourly: { time: ['2026-12-07T16:00'], pm2_5: [112.5], pm10: [190.0] },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const profile = storageMod.getStoredProfile();
    const aq = openMeteoMod.getFallbackAirQuality('Delhi', 28.6139, 77.209);

    const assistantReply = await apiMod.sendAssistantChat({
      message: 'Which mask protects on a two-wheeler?',
      profile,
      airQuality: aq,
    });
    assert.equal(assistantReply.demoMode, true);
    assert.ok(assistantReply.summary.includes('N95'));

    const routineReply = await apiMod.fetchPersonalizedRoutine({ profile, airQuality: aq });
    assert.equal(routineReply.location, profile.cityName);

    const offlineCities = await openMeteoMod.searchLocations('Mum');
    assert.ok(offlineCities.some((c) => c.name === 'Mumbai'));
    assert.equal(fetchCalls, 0, 'offline fallbacks must make zero network calls');

    // Reconnect and fire 3 concurrent forceRefresh requests -> deduplicated to 1 fetch
    setNavigatorOnline(true);
    const [r1, r2, r3] = await Promise.all([
      openMeteoMod.fetchAirQuality(19.076, 72.8777, 'Mumbai', 'India', { forceRefresh: true }),
      openMeteoMod.fetchAirQuality(19.076, 72.8777, 'Mumbai', 'India', { forceRefresh: true }),
      openMeteoMod.fetchAirQuality(19.076, 72.8777, 'Mumbai', 'India', { forceRefresh: true }),
    ]);

    assert.equal(fetchCalls, 1, 'concurrent forceRefresh calls for same coords must deduplicate');
    assert.equal(r1.current.pm2_5, 112.5);
    assert.equal(r2.current.pm2_5, 112.5);
    assert.equal(r3.current.pm2_5, 112.5);
  });
});
