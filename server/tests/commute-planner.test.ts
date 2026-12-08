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

describe('Smart Commute Pollution Comparison Planner Suite', () => {
  const mockLocalStorage = createMemoryStorage();

  let React: typeof import('react');
  let renderToStaticMarkup: typeof import('react-dom/server').renderToStaticMarkup;
  let buildCommuteComparisonPlan: typeof import('../../client/src/utils/commutePlanner.js').buildCommuteComparisonPlan;
  let sanitizeHouseholdProfile: typeof import('../../client/src/services/storage.js').sanitizeHouseholdProfile;
  let saveStoredProfile: typeof import('../../client/src/services/storage.js').saveStoredProfile;
  let getStoredProfile: typeof import('../../client/src/services/storage.js').getStoredProfile;
  let generateLocalGroundedRoutine: typeof import('../../client/src/services/api.js').generateLocalGroundedRoutine;
  let SmartCommutePlanner: typeof import('../../client/src/components/routine/SmartCommutePlanner.js').SmartCommutePlanner;
  let DailyRoutineCard: typeof import('../../client/src/components/routine/DailyRoutineCard.js').DailyRoutineCard;
  let HouseholdForm: typeof import('../../client/src/components/profile/HouseholdForm.js').HouseholdForm;

  before(async () => {
    (globalThis as any).localStorage = mockLocalStorage;
    const clientRequire = createRequire(path.resolve(__dirname, '../../client/package.json'));
    React = clientRequire('react');
    renderToStaticMarkup = clientRequire('react-dom/server').renderToStaticMarkup;

    buildCommuteComparisonPlan = (await import('../../client/src/utils/commutePlanner.js')).buildCommuteComparisonPlan;
    const storageMod = await import('../../client/src/services/storage.js');
    sanitizeHouseholdProfile = storageMod.sanitizeHouseholdProfile;
    saveStoredProfile = storageMod.saveStoredProfile;
    getStoredProfile = storageMod.getStoredProfile;
    generateLocalGroundedRoutine = (await import('../../client/src/services/api.js')).generateLocalGroundedRoutine;
    SmartCommutePlanner = (await import('../../client/src/components/routine/SmartCommutePlanner.js')).SmartCommutePlanner;
    DailyRoutineCard = (await import('../../client/src/components/routine/DailyRoutineCard.js')).DailyRoutineCard;
    HouseholdForm = (await import('../../client/src/components/profile/HouseholdForm.js')).HouseholdForm;
  });

  beforeEach(() => {
    mockLocalStorage.clear();
  });

  function buildForecastAQ(startIsoHour: string, pm25Values: number[], extra?: Partial<import('../../client/src/types/airQuality.js').AirQualityData>) {
    const startMs = Date.parse(`${startIsoHour}:00Z`);
    const times = pm25Values.map((_, i) => new Date(startMs + i * 3600 * 1000).toISOString().slice(0, 16));
    return {
      city: 'Delhi NCR',
      stateCountry: 'India',
      latitude: 28.6139,
      longitude: 77.209,
      current: {
        time: times[0],
        pm2_5: pm25Values[0] ?? 100,
        pm10: (pm25Values[0] ?? 100) * 1.5,
      },
      hourly: {
        time: times,
        pm2_5: pm25Values,
        pm10: pm25Values.map((v) => Math.round(v * 1.5)),
        nitrogen_dioxide: pm25Values.map((v) => Math.round(v * 0.5)),
        ozone: Array(pm25Values.length).fill(40),
      },
      source: 'Open-Meteo Air Quality API',
      dataSourceNotice: 'Modeled dispersion estimate, not official CPCB ground sensors.',
      gridResolution: '~11 km',
      lastUpdated: '06:00 AM',
      retrievalTimestamp: 'Dec 8 at 06:00 AM',
      isCached: false,
      cacheAgeMinutes: 0,
      isStale: false,
      fetchedAtMs: Date.now(),
      isFallback: false,
      ...extra,
    };
  }

  it('computes exact piecewise multi-hour Ambient PM2.5-Time Index without invented mode multipliers', () => {
    // Hours 06:00..15:00
    // Index 1 = 07:00 (120), Index 2 = 08:00 (100), Index 3 = 09:00 (60), Index 4 = 10:00 (80)
    const pm25 = [140, 120, 100, 60, 80, 90, 95, 110, 130, 150];
    const aq = buildForecastAQ('2026-12-08T06:00', pm25);

    // 45-min trip starting 08:30 -> 30m at 100 (50.0) + 15m at 60 (15.0) = 65.0 ug/m3*hr
    const twoWheelerProfile = sanitizeHouseholdProfile({
      cityName: 'Delhi NCR',
      commuteMode: 'two_wheeler',
      commuteDurationMinutes: 45,
      preferredDepartureTime: '08:30',
      hasChildren: true,
    });
    const carProfile = sanitizeHouseholdProfile({
      ...twoWheelerProfile,
      commuteMode: 'car_cab',
    });

    const twoWheelerPlan = buildCommuteComparisonPlan(aq, twoWheelerProfile);
    const carPlan = buildCommuteComparisonPlan(aq, carProfile);

    assert.ok(twoWheelerPlan.selectedWindow);
    assert.equal(twoWheelerPlan.selectedWindow.ambientPm25TimeIndex, 65);
    assert.equal(twoWheelerPlan.selectedWindow.meanPm25, 86.7);
    assert.equal(twoWheelerPlan.selectedWindow.spannedHoursCount, 2);
    assert.equal(twoWheelerPlan.selectedWindow.isComparable, true);

    // Must not multiply ambient index by invented mode coefficients; only precautions change
    assert.equal(carPlan.selectedWindow?.ambientPm25TimeIndex, 65);
    assert.ok(twoWheelerPlan.modePrecautions.some((p) => p.includes('N95')));
    assert.ok(carPlan.modePrecautions.some((p) => p.includes('INTERNAL RECIRCULATION')));

    // Multi-hour trip: 150 mins starting 07:45 (07:45 -> 10:15, spanning 4 hours: 07, 08, 09, 10)
    // 15m*120 + 60m*100 + 60m*60 + 15m*80 = 30 + 100 + 60 + 20 = 210 ug/m3*hr
    const longPlan = buildCommuteComparisonPlan(aq, twoWheelerProfile, {
      departureTimeHHMM: '07:45',
      tripDurationMinutes: 150,
    });
    assert.equal(longPlan.selectedWindow?.spannedHoursCount, 4);
    assert.equal(longPlan.selectedWindow?.ambientPm25TimeIndex, 210);
    assert.equal(longPlan.selectedWindow?.isComparable, true);
  });

  it('ranks comparable departure windows cleanly and excludes partial-coverage windows from ranking', () => {
    // 10 hours: 06:00..15:00 (last slot ends at 16:00)
    const pm25 = [180, 160, 150, 130, 50, 45, 70, 90, 110, 20];
    // Hour index 9 (15:00) is 20 ug/m3, so starting at 15:00 for 90 min only covers 60/90 mins -> NOT comparable!
    const aq = buildForecastAQ('2026-12-08T06:00', pm25);
    const profile = sanitizeHouseholdProfile({
      cityName: 'Delhi NCR',
      commuteDurationMinutes: 90,
      preferredDepartureTime: '07:30',
      hasAsthmaOrRespiratory: true,
    });

    const plan = buildCommuteComparisonPlan(aq, profile);
    assert.ok(plan.recommendedWindow);
    // 10:30-12:00 (30m*50 + 60m*45 = 70.0) is lower than 10:00-11:30 (72.5) among shifted candidates
    assert.equal(plan.recommendedWindow.windowRangeLabel, '10:30 AM – 12:00 PM');
    assert.equal(plan.recommendedWindow.rank, 1);
    assert.equal(plan.recommendedWindow.ambientPm25TimeIndex, 70);
    assert.ok(plan.relativeIndexReductionPercent !== null && plan.relativeIndexReductionPercent > 40);
    assert.ok(plan.vulnerabilityAdvisory?.includes('asthma/respiratory history'));

    // Check that partial-coverage late windows (e.g. if evaluated past 14:30) are never given rank #1
    const tailPlan = buildCommuteComparisonPlan(aq, profile, {
      departureTimeHHMM: '15:00',
      tripDurationMinutes: 90,
    });
    assert.equal(tailPlan.selectedWindow?.isComparable, false);
    assert.equal(tailPlan.selectedWindow?.rank, null);
    assert.ok(tailPlan.warning?.includes('partial forecast coverage'));
    assert.equal(tailPlan.recommendedWindow?.rank, 1);
  });

  it('handles midnight transitions accurately with (+1d) formatting', () => {
    // Forecast from 22:00 Day 1 through 03:00 Day 2 (6 hourly buckets)
    // 22:00=180, 23:00=140, 00:00=80, 01:00=60, 02:00=50, 03:00=90
    const aq = buildForecastAQ('2026-12-08T22:00', [180, 140, 80, 60, 50, 90]);
    const profile = sanitizeHouseholdProfile({
      cityName: 'Delhi NCR',
      commuteDurationMinutes: 90,
      preferredDepartureTime: '23:30',
      hasChildren: false,
      hasElderly: false,
      hasAsthmaOrRespiratory: false,
    });

    const plan = buildCommuteComparisonPlan(aq, profile);
    assert.ok(plan.selectedWindow);
    // 23:30 -> 01:00 (+1d): 30m at 140 (70) + 60m at 80 (80) = 150 ug/m3*hr across 2 hours
    assert.equal(plan.selectedWindow.crossesMidnight, true);
    assert.equal(plan.selectedWindow.windowRangeLabel, '11:30 PM – 1:00 AM (+1d)');
    assert.equal(plan.selectedWindow.spannedHoursCount, 2);
    assert.equal(plan.selectedWindow.ambientPm25TimeIndex, 150);
    assert.equal(plan.recommendedWindow?.windowRangeLabel, '1:30 AM – 3:00 AM (+1d)');
    assert.equal(plan.recommendedWindow?.ambientPm25TimeIndex, 80);
  });

  it('handles missing forecasts, stale data, localStorage persistence, and UI rendering cleanly', () => {
    // Missing hourly forecast
    const missingAq = buildForecastAQ('2026-12-08T06:00', []);
    const profile = sanitizeHouseholdProfile({
      cityName: 'Mumbai',
      commuteMode: 'walking_cycling',
      commuteDurationMinutes: 150,
      preferredDepartureTime: '07:15',
    });
    saveStoredProfile(profile);
    const restored = getStoredProfile();
    assert.equal(restored.commuteDurationMinutes, 150);
    assert.equal(restored.preferredDepartureTime, '07:15');
    assert.equal(restored.commuteMode, 'walking_cycling');

    const missingPlan = buildCommuteComparisonPlan(missingAq, restored);
    assert.equal(missingPlan.status, 'insufficient_forecast');
    assert.equal(missingPlan.recommendedWindow, null);
    assert.ok(missingPlan.warning?.toLowerCase().includes('missing') || missingPlan.warning?.toLowerCase().includes('insufficient'));

    // Insufficient horizon (2 hours available for 180-min trip)
    const shortHorizonAq = buildForecastAQ('2026-12-08T06:00', [100, 90]);
    const shortPlan = buildCommuteComparisonPlan(shortHorizonAq, restored, { tripDurationMinutes: 180 });
    assert.equal(shortPlan.status, 'insufficient_forecast');
    assert.equal(shortPlan.recommendedWindow, null);

    // Stale forecast
    const staleAq = buildForecastAQ('2026-12-08T06:00', [100, 90, 80, 70], { isStale: true });
    const stalePlan = buildCommuteComparisonPlan(staleAq, restored, { tripDurationMinutes: 60 });
    assert.equal(stalePlan.status, 'stale_forecast');
    assert.equal(stalePlan.rankedWindows.length, 0);

    // UI SSR verification (SmartCommutePlanner, DailyRoutineCard, HouseholdForm)
    const liveAq = buildForecastAQ('2026-12-08T06:00', [130, 110, 70, 50, 55, 65, 85, 110]);
    const routine = generateLocalGroundedRoutine(restored, liveAq);

    const plannerHtml = renderToStaticMarkup(
      React.createElement(SmartCommutePlanner, {
        airQuality: liveAq,
        profile: restored,
      })
    );
    assert.ok(plannerHtml.includes('Smart Commute Departure Comparison'));
    assert.ok(plannerHtml.includes('µg/m³·hr'));
    assert.ok(plannerHtml.includes('NOT measured personal exposure'));
    assert.ok(plannerHtml.includes('Transportation-Specific Precautions'));

    const routineHtml = renderToStaticMarkup(
      React.createElement(DailyRoutineCard, {
        routine,
        airQuality: liveAq,
        profile: restored,
      })
    );
    assert.ok(routineHtml.includes('Smart Commute Departure Comparison'));

    const formHtml = renderToStaticMarkup(
      React.createElement(HouseholdForm, {
        initialProfile: restored,
        onProfileUpdated: () => {},
      })
    );
    assert.ok(formHtml.includes('Preferred Departure Time'));
    assert.ok(formHtml.includes('value="07:15"'));
  });
});
