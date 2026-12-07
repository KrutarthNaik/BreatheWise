import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';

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

describe('BreatheWise Stability Regression Suite', () => {
  const mockLocalStorage = createMemoryStorage();
  const mockSessionStorage = createMemoryStorage();
  const originalFetch = globalThis.fetch;

  let server: Server;
  let baseUrl = '';

  let isConfiguredApiKey: typeof import('../src/gemini.js').isConfiguredApiKey;
  let parseGeminiJson: typeof import('../src/gemini.js').parseGeminiJson;
  let getStoredProfile: typeof import('../../client/src/services/storage.js').getStoredProfile;
  let saveStoredProfile: typeof import('../../client/src/services/storage.js').saveStoredProfile;
  let sanitizeHouseholdProfile: typeof import('../../client/src/services/storage.js').sanitizeHouseholdProfile;
  let getStoredImpactLogs: typeof import('../../client/src/services/storage.js').getStoredImpactLogs;
  let computeImpactSummary: typeof import('../../client/src/services/storage.js').computeImpactSummary;
  let getRoutineCompleted: typeof import('../../client/src/services/storage.js').getRoutineCompleted;
  let toggleRoutineItem: typeof import('../../client/src/services/storage.js').toggleRoutineItem;
  let getGuideAcknowledged: typeof import('../../client/src/services/storage.js').getGuideAcknowledged;
  let fetchAirQuality: typeof import('../../client/src/services/openMeteo.js').fetchAirQuality;
  let getStaleCachedAirQuality: typeof import('../../client/src/services/openMeteo.js').getStaleCachedAirQuality;
  let getFallbackAirQuality: typeof import('../../client/src/services/openMeteo.js').getFallbackAirQuality;
  let searchLocations: typeof import('../../client/src/services/openMeteo.js').searchLocations;
  let resolveApiBaseUrl: typeof import('../../client/src/services/api.js').resolveApiBaseUrl;
  let generateLocalGroundedRoutine: typeof import('../../client/src/services/api.js').generateLocalGroundedRoutine;
  let fetchPersonalizedRoutine: typeof import('../../client/src/services/api.js').fetchPersonalizedRoutine;
  let formatTimeAgo: typeof import('../../client/src/utils/formatters.js').formatTimeAgo;
  let formatAQILabel: typeof import('../../client/src/utils/formatters.js').formatAQILabel;
  let getAQIBand: typeof import('../../client/src/utils/aqiBand.js').getAQIBand;

  before(async () => {
    process.env.NODE_ENV = 'test';
    (globalThis as any).localStorage = mockLocalStorage;
    (globalThis as any).sessionStorage = mockSessionStorage;

    const indexMod = await import('../src/index.js');
    const geminiMod = await import('../src/gemini.js');
    isConfiguredApiKey = geminiMod.isConfiguredApiKey;
    parseGeminiJson = geminiMod.parseGeminiJson;

    const storageMod = await import('../../client/src/services/storage.js');
    getStoredProfile = storageMod.getStoredProfile;
    saveStoredProfile = storageMod.saveStoredProfile;
    sanitizeHouseholdProfile = storageMod.sanitizeHouseholdProfile;
    getStoredImpactLogs = storageMod.getStoredImpactLogs;
    computeImpactSummary = storageMod.computeImpactSummary;
    getRoutineCompleted = storageMod.getRoutineCompleted;
    toggleRoutineItem = storageMod.toggleRoutineItem;
    getGuideAcknowledged = storageMod.getGuideAcknowledged;

    const openMeteoMod = await import('../../client/src/services/openMeteo.js');
    fetchAirQuality = openMeteoMod.fetchAirQuality;
    getStaleCachedAirQuality = openMeteoMod.getStaleCachedAirQuality;
    getFallbackAirQuality = openMeteoMod.getFallbackAirQuality;
    searchLocations = openMeteoMod.searchLocations;

    const apiMod = await import('../../client/src/services/api.js');
    resolveApiBaseUrl = apiMod.resolveApiBaseUrl;
    generateLocalGroundedRoutine = apiMod.generateLocalGroundedRoutine;
    fetchPersonalizedRoutine = apiMod.fetchPersonalizedRoutine;

    const formattersMod = await import('../../client/src/utils/formatters.js');
    formatTimeAgo = formattersMod.formatTimeAgo;
    formatAQILabel = formattersMod.formatAQILabel;

    const aqiBandMod = await import('../../client/src/utils/aqiBand.js');
    getAQIBand = aqiBandMod.getAQIBand;

    await new Promise<void>((resolve) => {
      server = indexMod.app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  describe('storage.ts corrupted localStorage recovery', () => {
    it('recovers safely from null, array, malformed JSON, and invalid field types', () => {
      mockLocalStorage.clear();
      mockLocalStorage.setItem('breathewise_household_profile', 'null');
      assert.equal(getStoredProfile().cityName, 'Delhi');

      mockLocalStorage.setItem('breathewise_household_profile', '{broken json');
      assert.equal(getStoredProfile().adults, 2);

      mockLocalStorage.setItem(
        'breathewise_household_profile',
        JSON.stringify({
          cityName: '   ',
          latitude: 999,
          longitude: 'bad',
          adults: -5,
          commuteMode: 'jetpack',
          roomSizeSqft: -100,
          hasAirPurifier: true,
          purifierCount: 0,
        })
      );
      const recovered = getStoredProfile();
      assert.equal(recovered.cityName, 'Delhi');
      assert.equal(recovered.latitude, 28.6139);
      assert.equal(recovered.longitude, 77.209);
      assert.equal(recovered.adults, 1);
      assert.equal(recovered.commuteMode, 'metro_bus');
      assert.equal(recovered.roomSizeSqft, undefined);
      assert.equal(recovered.purifierCount, 1);

      const sanitized = sanitizeHouseholdProfile({
        cityName: 'Mumbai',
        latitude: 0,
        longitude: 0,
        roomSizeSqft: 240,
      });
      assert.equal(sanitized.latitude, 0);
      assert.equal(sanitized.longitude, 0);
      assert.equal(sanitized.roomSizeSqft, 240);
      saveStoredProfile(sanitized);
      assert.equal(getStoredProfile().cityName, 'Mumbai');
    });

    it('recovers safely from corrupted impact logs, completion maps, and checklist maps', () => {
      mockLocalStorage.clear();
      mockLocalStorage.setItem('breathewise_impact_logs', JSON.stringify({ not: 'an array' }));
      assert.deepEqual(getStoredImpactLogs(), []);

      mockLocalStorage.setItem(
        'breathewise_impact_logs',
        JSON.stringify([null, { title: '' }, { id: 'ok-1', title: 'Wore N95 mask', category: 'personal_exposure_reduction' }])
      );
      mockLocalStorage.setItem('breathewise_impact_completed', 'null');
      const logs = getStoredImpactLogs();
      assert.equal(logs.length, 1);
      assert.equal(logs[0].isCompleted, false);

      const summary = computeImpactSummary([null as any, ...logs]);
      assert.equal(summary.exposureAvoidedEvents, 1);
      assert.equal(summary.n95HoursLogged, 2);

      mockLocalStorage.setItem('bw_guide_acknowledged', '[]');
      assert.deepEqual(getGuideAcknowledged(), {});

      const now = new Date();
      const localDayKey = `bw_routine_completed_${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
        now.getDate()
      ).padStart(2, '0')}`;
      mockLocalStorage.setItem(localDayKey, 'null');
      assert.deepEqual(getRoutineCompleted(), {});
      const toggled = toggleRoutineItem('Morning-0');
      assert.equal(toggled['Morning-0'], true);
    });
  });

  describe('openMeteo.ts validation, timeouts, and stale cache', () => {
    it('rejects invalid coordinates and preserves zero coordinates in fallback dataset', async () => {
      await assert.rejects(() => fetchAirQuality(Number.NaN, 77.2, 'Bad'), /Invalid geographic coordinates/);
      const eqFallback = getFallbackAirQuality('Quito', 0, 0, 'Ecuador');
      assert.equal(eqFallback.latitude, 0);
      assert.equal(eqFallback.longitude, 0);
      assert.equal(eqFallback.isFallback, true);
    });

    it('throws on malformed responses or missing PM2.5 rather than fabricating 0 ug/m3', async () => {
      mockSessionStorage.clear();
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ current: { pm2_5: null }, hourly: { time: [], pm2_5: [null] } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })) as typeof fetch;

      await assert.rejects(
        () => fetchAirQuality(12.345, 67.89, 'TestCity', 'IN', { forceRefresh: true }),
        /missing or invalid PM2\.5/
      );

      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ error: true, reason: 'Invalid parameter' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })) as typeof fetch;

      await assert.rejects(
        () => fetchAirQuality(12.345, 67.89, 'TestCity', 'IN', { forceRefresh: true }),
        /invalid response/
      );
    });

    it('normalizes AbortError timeouts cleanly and handles corrupted + expired sessionStorage cache', async () => {
      mockSessionStorage.clear();
      mockSessionStorage.setItem('bw_aq_28.614_77.209', '{corrupted');
      assert.equal(getStaleCachedAirQuality(28.6139, 77.209), null);
      assert.equal(mockSessionStorage.getItem('bw_aq_28.614_77.209'), null);

      const validData = getFallbackAirQuality('Delhi', 28.6139, 77.209);
      validData.isFallback = false;
      mockSessionStorage.setItem(
        'bw_aq_28.614_77.209',
        JSON.stringify({ cachedAt: Date.now() - 20 * 60 * 1000, data: validData })
      );
      const stale = getStaleCachedAirQuality(28.6139, 77.209);
      assert.ok(stale);
      assert.equal(stale.isStale, true);
      assert.equal(stale.isCached, true);

      globalThis.fetch = (async () => {
        throw new DOMException('Aborted', 'AbortError');
      }) as typeof fetch;

      await assert.rejects(
        () => fetchAirQuality(28.6139, 77.209, 'Delhi', 'India', { forceRefresh: true }),
        /timed out/
      );
      await assert.rejects(() => searchLocations('Delhi', { throwOnError: true }), /timed out/);
    });
  });

  describe('api.ts and utils edge cases', () => {
    it('normalizes VITE_API_URL without /api/api duplication and formats midnight forecast windows', () => {
      assert.equal(resolveApiBaseUrl('https://api.example.com/'), 'https://api.example.com');
      assert.equal(resolveApiBaseUrl('https://api.example.com/api/'), 'https://api.example.com');
      assert.equal(resolveApiBaseUrl('   '), '');

      const aq = getFallbackAirQuality('Delhi', 28.6, 77.2);
      aq.current.pm2_5 = 200;
      aq.hourly.time = ['2026-12-07T23:00', '2026-12-08T00:00'];
      aq.hourly.pm2_5 = [90, 140];
      const routine = generateLocalGroundedRoutine(sanitizeHouseholdProfile({ cityName: 'Delhi' }), aq);
      assert.ok(routine.slots.morning.saferTimeWindow?.includes('11:00 PM–12:00 AM'));
      assert.ok(!routine.slots.afternoon.commuteAdvice.toLowerCase().includes('safest'));
    });

    it('falls back to local grounded routine when advisor API returns malformed JSON', async () => {
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ routine: { broken: true } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })) as typeof fetch;

      const profile = sanitizeHouseholdProfile({ cityName: 'Lucknow' });
      const aq = getFallbackAirQuality('Lucknow', 26.8, 80.9);
      const routine = await fetchPersonalizedRoutine({ profile, airQuality: aq });
      assert.equal(routine.location, 'Lucknow');
      assert.ok(routine.slots.morning.actionChecklist.length > 0);
    });

    it('handles invalid dates and invalid PM2.5 values in formatters and aqiBand', () => {
      assert.equal(formatTimeAgo('not-a-date'), 'Recently');
      assert.equal(formatAQILabel(''), 'Unknown');
      assert.equal(getAQIBand(Number.NaN).category, 'Moderate');
      assert.ok(!getAQIBand(25).summary.toLowerCase().includes('satisfactory'));
    });
  });

  describe('backend Gemini config and Express routes', () => {
    it('rejects placeholder Gemini keys and parses fenced JSON safely', () => {
      assert.equal(isConfiguredApiKey(''), false);
      assert.equal(isConfiguredApiKey('your_gemini_api_key_here'), false);
      assert.equal(isConfiguredApiKey('placeholder'), false);
      assert.equal(isConfiguredApiKey('AIzaSyExampleRealKeyValue'), true);

      const parsed = parseGeminiJson('```json\n{"summary":"ok"}\n```');
      assert.equal(parsed.summary, 'ok');
    });

    it('returns 400 JSON on malformed JSON request bodies and handles missing airQuality safely', async () => {
      globalThis.fetch = originalFetch;

      const badJsonRes = await originalFetch(`${baseUrl}/api/assistant/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{invalid-json',
      });
      assert.equal(badJsonRes.status, 400);
      const badJsonBody = (await badJsonRes.json()) as any;
      assert.equal(badJsonBody.error, 'Invalid JSON request body.');

      const emptyChatRes = await originalFetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', content: 123 }] }),
      });
      assert.equal(emptyChatRes.status, 400);

      const assistantRes = await originalFetch(`${baseUrl}/api/assistant/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'Should I jog outside?',
          profile: { cityName: 'Quito' },
          airQuality: { latitude: 0, longitude: 0, current: {} },
        }),
      });
      assert.equal(assistantRes.status, 200);
      const assistantBody = (await assistantRes.json()) as any;
      assert.equal(assistantBody.demoMode, true);
      assert.ok(assistantBody.summary.toLowerCase().includes('unavailable'));

      const routineRes = await originalFetch(`${baseUrl}/api/advisor/routine`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile: { cityName: 'Quito' } }),
      });
      assert.equal(routineRes.status, 200);
      const routineBody = (await routineRes.json()) as any;
      assert.equal(routineBody.routine.location, 'Quito');
      assert.ok(routineBody.routine.overallAdvisory.toLowerCase().includes('unavailable'));
    });
  });
});
