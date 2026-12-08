import { before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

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

describe('Forecast-Driven Dynamic Ventilation Planner Suite', () => {
  const mockLocalStorage = createMemoryStorage();

  let React: typeof import('react');
  let renderToStaticMarkup: typeof import('react-dom/server').renderToStaticMarkup;
  let buildVentilationPlan: typeof import('../../client/src/utils/ventilationPlanner.js').buildVentilationPlan;
  let generateLocalGroundedRoutine: typeof import('../../client/src/services/api.js').generateLocalGroundedRoutine;
  let sanitizeHouseholdProfile: typeof import('../../client/src/services/storage.js').sanitizeHouseholdProfile;
  let DailyRoutineCard: typeof import('../../client/src/components/routine/DailyRoutineCard.js').DailyRoutineCard;
  let IndoorGuide: typeof import('../../client/src/components/guide/IndoorGuide.js').IndoorGuide;

  before(async () => {
    (globalThis as any).localStorage = mockLocalStorage;
    const clientRequire = createRequire(path.resolve(__dirname, '../../client/package.json'));
    React = clientRequire('react');
    renderToStaticMarkup = clientRequire('react-dom/server').renderToStaticMarkup;

    buildVentilationPlan = (await import('../../client/src/utils/ventilationPlanner.js')).buildVentilationPlan;
    generateLocalGroundedRoutine = (await import('../../client/src/services/api.js')).generateLocalGroundedRoutine;
    sanitizeHouseholdProfile = (await import('../../client/src/services/storage.js')).sanitizeHouseholdProfile;
    DailyRoutineCard = (await import('../../client/src/components/routine/DailyRoutineCard.js')).DailyRoutineCard;
    IndoorGuide = (await import('../../client/src/components/guide/IndoorGuide.js')).IndoorGuide;
  });

  beforeEach(() => {
    mockLocalStorage.clear();
  });

  function makeAQ(overrides?: Partial<import('../../client/src/types/airQuality.js').AirQualityData>) {
    const fetchedAtMs = Date.now();
    const times = Array.from({ length: 24 }, (_, h) => `2026-12-08T${String(h).padStart(2, '0')}:00`);
    return {
      city: 'Delhi NCR',
      stateCountry: 'India',
      latitude: 28.6139,
      longitude: 77.209,
      current: {
        time: times[6],
        pm2_5: 135,
        pm10: 210,
        nitrogen_dioxide: 65,
        ozone: 42,
      },
      hourly: {
        time: times,
        pm2_5: Array(24).fill(110),
        pm10: Array(24).fill(180),
        nitrogen_dioxide: Array(24).fill(55),
        ozone: Array(24).fill(50),
      },
      source: 'Open-Meteo Air Quality API',
      dataSourceNotice: 'Modeled atmospheric dispersion estimate, not CPCB ground sensors.',
      gridResolution: '~11 km',
      lastUpdated: '06:00 AM',
      retrievalTimestamp: 'Dec 8 at 06:00 AM',
      isCached: false,
      cacheAgeMinutes: 0,
      isStale: false,
      fetchedAtMs,
      isFallback: false,
      ...overrides,
    };
  }

  it('selects non-midday lower-pollution window dynamically and avoids O3/NO2 spikes', () => {
    const times = Array.from({ length: 24 }, (_, h) => `2026-12-08T${String(h).padStart(2, '0')}:00`);
    const pm25 = Array(24).fill(115);
    const pm10 = Array(24).fill(185);
    const no2 = Array(24).fill(60);
    const ozone = Array(24).fill(45);

    // Hour 13 (1 PM midday) has low PM2.5 (42) BUT severe photochemical O3 spike (155) + high NO2 (125)
    pm25[13] = 42;
    ozone[13] = 155;
    no2[13] = 125;

    // Hours 20..21 (8 PM - 10 PM evening) have clean combined profile (PM2.5 ~48, O3 ~35, NO2 ~40, PM10 ~95)
    pm25[20] = 48;
    pm25[21] = 50;
    pm10[20] = 95;
    pm10[21] = 98;
    no2[20] = 40;
    no2[21] = 42;
    ozone[20] = 35;
    ozone[21] = 36;

    const aq = makeAQ({
      hourly: { time: times, pm2_5: pm25, pm10, nitrogen_dioxide: no2, ozone },
    });
    const profile = sanitizeHouseholdProfile({ cityName: 'Delhi NCR', hasChildren: true });
    const plan = buildVentilationPlan(aq, profile, { now: new Date(aq.fetchedAtMs!) });

    assert.equal(plan.status, 'recommended_window');
    assert.equal(plan.windowLabel, '8:00 PM–10:00 PM');
    assert.equal(plan.targetSlot, 'evening');
    assert.ok(plan.concentrationSummary.includes('PM2.5 ≈ 48 µg/m³'));
    assert.ok(plan.concentrationSummary.includes('O₃ ≈ 35 µg/m³'));
    assert.ok(plan.explanation.includes('Shifted away from 1:00 PM'));
    assert.ok(!plan.headline.includes('1:30 PM'));
    assert.ok(!plan.routineVentilationGuidance.toLowerCase().includes('co2 buildup'));
    assert.ok(plan.dataDisclaimer.includes('not official CPCB'));
  });

  it('enforces stricter thresholds for vulnerable households and warns clearly on severe high-pollution days', () => {
    const times = Array.from({ length: 24 }, (_, h) => `2026-12-08T${String(h).padStart(2, '0')}:00`);
    const borderPm25 = Array(24).fill(140);
    borderPm25[14] = 82;
    borderPm25[15] = 85;
    const aqBorder = makeAQ({
      current: { time: times[6], pm2_5: 130, pm10: 190 },
      hourly: {
        time: times,
        pm2_5: borderPm25,
        pm10: Array(24).fill(140),
        nitrogen_dioxide: Array(24).fill(45),
        ozone: Array(24).fill(50),
      },
    });

    const adultOnly = sanitizeHouseholdProfile({
      cityName: 'Delhi NCR',
      hasChildren: false,
      hasElderly: false,
      hasAsthmaOrRespiratory: false,
    });
    const vulnerable = sanitizeHouseholdProfile({
      cityName: 'Delhi NCR',
      hasChildren: true,
      hasAsthmaOrRespiratory: true,
    });

    const adultPlan = buildVentilationPlan(aqBorder, adultOnly, { now: new Date(aqBorder.fetchedAtMs!) });
    const vulnPlan = buildVentilationPlan(aqBorder, vulnerable, { now: new Date(aqBorder.fetchedAtMs!) });
    assert.equal(adultPlan.status, 'recommended_window');
    assert.equal(vulnPlan.status, 'caution_window');
    assert.ok(vulnPlan.explanation.includes('Stricter thresholds'));

    // Severe winter smog day (all hours >= 165 ug/m3)
    const severePm25 = Array(24).fill(210);
    severePm25[14] = 165;
    const aqSevere = makeAQ({
      current: { time: times[6], pm2_5: 235, pm10: 360 },
      hourly: {
        time: times,
        pm2_5: severePm25,
        pm10: Array(24).fill(310),
        nitrogen_dioxide: Array(24).fill(95),
        ozone: Array(24).fill(45),
      },
    });

    const severePlan = buildVentilationPlan(aqSevere, vulnerable, { now: new Date(aqSevere.fetchedAtMs!) });
    assert.equal(severePlan.status, 'no_suitable_window');
    assert.ok(severePlan.warning?.includes('No suitable routine outdoor ventilation window'));
    assert.ok(severePlan.concentrationSummary.includes('165 µg/m³'));
    assert.ok(severePlan.routineVentilationGuidance.toLowerCase().includes('do not seal occupied rooms indefinitely'));
    assert.ok(!severePlan.routineVentilationGuidance.toLowerCase().includes('completely safe'));
    assert.ok(severePlan.sourceControlGuidance.toLowerCase().includes('kitchen exhaust'));
  });

  it('handles missing hourly forecasts and expired/stale data with conservative fallbacks', () => {
    const profile = sanitizeHouseholdProfile({
      cityName: 'Lucknow',
      hasKitchenExhaust: false,
      hasIncenseBurning: true,
    });

    // Missing hourly forecast
    const missingAq = makeAQ({
      hourly: { time: [], pm2_5: [], pm10: [] },
    });
    const missingPlan = buildVentilationPlan(missingAq, profile, { now: new Date(missingAq.fetchedAtMs!) });
    assert.equal(missingPlan.status, 'fallback_missing');
    assert.equal(missingPlan.windowLabel, null);
    assert.ok(missingPlan.warning?.toLowerCase().includes('missing'));
    assert.ok(missingPlan.sourceControlGuidance.includes('no kitchen exhaust'));
    assert.ok(missingPlan.sourceControlGuidance.includes('incense/agarbatti smoke'));

    // Expired (>15 min old) forecast
    const fetchedMs = new Date('2026-12-08T06:00:00Z').getTime();
    const expiredAq = makeAQ({ fetchedAtMs: fetchedMs, isStale: false });
    const expiredPlan = buildVentilationPlan(expiredAq, profile, {
      now: new Date(fetchedMs + 22 * 60 * 1000),
    });
    assert.equal(expiredPlan.status, 'fallback_stale');
    assert.ok(expiredPlan.warning?.toLowerCase().includes('expired'));

    // Explicit isStale flag
    const stalePlan = buildVentilationPlan(makeAQ({ isStale: true }), profile);
    assert.equal(stalePlan.status, 'fallback_stale');
  });

  it('integrates dynamic ventilation plan cleanly into DailyRoutineCard and IndoorGuide SSR UI', () => {
    const times = Array.from({ length: 24 }, (_, h) => `2026-12-08T${String(h).padStart(2, '0')}:00`);
    const pm25 = Array(24).fill(130);
    pm25[7] = 52; // 7 AM lower-pollution morning window!
    pm25[8] = 54;
    const aq = makeAQ({
      current: { time: times[6], pm2_5: 120, pm10: 170 },
      hourly: {
        time: times,
        pm2_5: pm25,
        pm10: Array(24).fill(140),
        nitrogen_dioxide: Array(24).fill(45),
        ozone: Array(24).fill(40),
      },
    });
    const profile = sanitizeHouseholdProfile({ cityName: 'Mumbai', hasChildren: true });
    const routine = generateLocalGroundedRoutine(profile, aq);

    assert.equal(routine.ventilationPlan?.windowLabel, '7:00 AM–9:00 AM');
    assert.ok(routine.slots.afternoon.ventilationAdvice.includes('Skip fixed midday airing today'));

    const routineHtml = renderToStaticMarkup(
      React.createElement(DailyRoutineCard, {
        routine,
        airQuality: aq,
        profile,
      })
    );
    assert.ok(routineHtml.includes('Forecast-Driven Ventilation Planner'));
    assert.ok(routineHtml.includes('7:00 AM–9:00 AM'));
    assert.ok(routineHtml.includes('Routine Outdoor-Air Ventilation'));
    assert.ok(routineHtml.includes('Source-Control Exhaust (Cooking / Smoke / Fumes)'));
    assert.ok(routineHtml.includes('not official CPCB'));

    const guideHtml = renderToStaticMarkup(React.createElement(IndoorGuide, { profile, airQuality: aq }));
    assert.ok(guideHtml.includes('Forecast-Driven Ventilation &amp; Airing Rules'));
    assert.ok(guideHtml.includes('7:00 AM–9:00 AM'));
    assert.ok(guideHtml.includes('Routine Outdoor-Air Exchange:'));
    assert.ok(guideHtml.includes('Source-Control Exhaust (Immediate Need):'));
  });
});
