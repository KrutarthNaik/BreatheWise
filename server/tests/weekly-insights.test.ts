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

describe('Weekly Clean-Air Insights & History Suite', () => {
  const mockLocalStorage = createMemoryStorage();
  const mockSessionStorage = createMemoryStorage();

  let React: typeof import('react');
  let renderToStaticMarkup: typeof import('react-dom/server').renderToStaticMarkup;
  let storageMod: typeof import('../../client/src/services/storage.js');
  let openMeteoMod: typeof import('../../client/src/services/openMeteo.js');
  let insightsMod: typeof import('../../client/src/utils/weeklyInsights.js');
  let WeeklyInsightsPanel: typeof import('../../client/src/components/impact/WeeklyInsightsPanel.js').WeeklyInsightsPanel;
  let ImpactTracker: typeof import('../../client/src/components/impact/ImpactTracker.js').ImpactTracker;

  before(async () => {
    (globalThis as any).localStorage = mockLocalStorage;
    (globalThis as any).sessionStorage = mockSessionStorage;
    const clientRequire = createRequire(path.resolve(__dirname, '../../client/package.json'));
    React = clientRequire('react');
    renderToStaticMarkup = clientRequire('react-dom/server').renderToStaticMarkup;

    storageMod = await import('../../client/src/services/storage.js');
    openMeteoMod = await import('../../client/src/services/openMeteo.js');
    insightsMod = await import('../../client/src/utils/weeklyInsights.js');
    WeeklyInsightsPanel = (await import('../../client/src/components/impact/WeeklyInsightsPanel.js'))
      .WeeklyInsightsPanel;
    ImpactTracker = (await import('../../client/src/components/impact/ImpactTracker.js')).ImpactTracker;
  });

  beforeEach(() => {
    mockLocalStorage.clear();
    mockSessionStorage.clear();
  });

  function makeLiveAQ(pm25: number, nowDate: Date, overrides?: Partial<import('../../client/src/types/airQuality.js').AirQualityData>) {
    return {
      city: 'Delhi NCR',
      stateCountry: 'India',
      latitude: 28.6139,
      longitude: 77.209,
      current: {
        time: nowDate.toISOString().slice(0, 16),
        pm2_5: pm25,
        pm10: Math.round(pm25 * 1.6),
      },
      hourly: {
        time: [nowDate.toISOString().slice(0, 16)],
        pm2_5: [pm25],
        pm10: [Math.round(pm25 * 1.6)],
      },
      source: 'Open-Meteo Air Quality API (Copernicus CAMS & NOAA GFS)',
      dataSourceNotice: 'Modeled dispersion estimate',
      gridResolution: '~11 km',
      lastUpdated: '10:00 AM',
      retrievalTimestamp: 'Dec 8 at 10:00 AM',
      isCached: false,
      cacheAgeMinutes: 0,
      isStale: false,
      fetchedAtMs: nowDate.getTime(),
      isFallback: false,
      ...overrides,
    };
  }

  it('groups live observations by calendar day and excludes simulated/stale data', () => {
    const day1Morning = new Date(2026, 11, 8, 8, 30);
    const day1Evening = new Date(2026, 11, 8, 20, 0);

    storageMod.recordDailyPollutionObservation(makeLiveAQ(100, day1Morning), { now: day1Morning });
    storageMod.recordDailyPollutionObservation(makeLiveAQ(140, day1Evening), { now: day1Evening });

    // Simulated demo data and stale cached data MUST be excluded
    const simulated = openMeteoMod.getFallbackAirQuality('Delhi NCR', 28.6, 77.2);
    storageMod.recordDailyPollutionObservation(simulated, { now: day1Evening });
    storageMod.recordDailyPollutionObservation(
      makeLiveAQ(450, day1Evening, { isStale: true }),
      { now: day1Evening }
    );

    const stored = storageMod.getStoredDailyObservations(day1Evening);
    assert.equal(stored.length, 1);
    assert.equal(stored[0].dateKey, '2026-12-08');
    assert.equal(stored[0].sampleCount, 2);
    assert.equal(stored[0].minPm25, 100);
    assert.equal(stored[0].maxPm25, 140);
    assert.equal(stored[0].meanPm25, 120);
    assert.equal(stored[0].firstObservedAt, day1Morning.toISOString());
    assert.equal(stored[0].lastObservedAt, day1Evening.toISOString());
    assert.ok(stored[0].source.includes('Open-Meteo'));
  });

  it('keeps missing days null, separates dual ledgers, and requires >=3 days per week for PM2.5 comparisons', () => {
    const refDate = new Date(2026, 11, 14, 12, 0); // Dec 14, 2026
    // Record 3 days in current week (Dec 10, 12, 14) and only 2 days in prior week (Dec 2, 5)
    const obsCurrentIncompletePrev = [
      { d: new Date(2026, 11, 2, 10), pm25: 150 },
      { d: new Date(2026, 11, 5, 10), pm25: 130 },
      { d: new Date(2026, 11, 10, 10), pm25: 90 },
      { d: new Date(2026, 11, 12, 10), pm25: 110 },
      { d: new Date(2026, 11, 14, 10), pm25: 70 },
    ];
    for (const item of obsCurrentIncompletePrev) {
      storageMod.recordDailyPollutionObservation(makeLiveAQ(item.pm25, item.d), { now: item.d });
    }

    const observations = storageMod.getStoredDailyObservations(refDate);
    const logs = [
      // Untouched seed log -> must be excluded from active 7-day counts
      {
        id: 'seed-1',
        timestamp: '08:00 AM',
        category: 'personal_exposure_reduction' as const,
        title: 'Seed mask',
        description: 'seed',
        estimatedMetric: 'seed',
        badge: 'Personal Shield',
        isCompleted: false,
        impactType: 'qualitative' as const,
      },
      {
        id: 'u-1',
        timestamp: '09:00 AM',
        recordedDateKey: '2026-12-10',
        category: 'personal_exposure_reduction' as const,
        title: 'Ran bedroom HEPA purifier',
        description: 'HEPA',
        estimatedMetric: 'Filtered indoor sleep zone',
        badge: 'Personal Shield',
        isCompleted: true,
        completedAt: new Date(2026, 11, 10, 9, 0).toISOString(),
        impactType: 'qualitative' as const,
      },
      {
        id: 'u-2',
        timestamp: '10:00 AM',
        recordedDateKey: '2026-12-12',
        category: 'community_emission_reduction' as const,
        title: 'Took electric metro instead of solo drive',
        description: 'Transit',
        estimatedMetric: 'Avoided tailpipe trip',
        badge: 'Emission Reduction',
        isCompleted: true,
        completedAt: new Date(2026, 11, 12, 10, 0).toISOString(),
        impactType: 'qualitative' as const,
      },
    ];

    const reportInsufficientPrev = insightsMod.buildWeeklyCleanAirInsights({
      observations,
      impactLogs: logs,
      getRoutineForDate: (dateKey) => (dateKey === '2026-12-14' ? { 'Morning-0': true, 'Evening-0': true } : {}),
      getFamilyForDate: (dateKey) => (dateKey === '2026-12-14' ? { 'children_infants:morning': true } : {}),
      referenceDate: refDate,
    });

    assert.equal(reportInsufficientPrev.currentWeek.recordedObservationDays, 3);
    assert.equal(reportInsufficientPrev.currentWeek.missingObservationDays, 4);
    assert.equal(reportInsufficientPrev.currentWeek.weeklyMeanPm25, 90);
    assert.equal(reportInsufficientPrev.currentWeek.completedPersonalCount, 1);
    assert.equal(reportInsufficientPrev.currentWeek.completedCommunityCount, 1);
    assert.equal(reportInsufficientPrev.currentWeek.checklistCompletionsCount, 3);
    assert.equal(reportInsufficientPrev.currentWeek.activeDaysCount, 3);
    // Missing days must stay null (never interpolated)
    assert.equal(reportInsufficientPrev.currentWeek.days.find((d) => d.dateKey === '2026-12-11')?.meanPm25, null);
    // Prior week has only 2 observed days (<3) -> pollution comparison unavailable
    assert.equal(reportInsufficientPrev.pollutionComparison.available, false);

    // Add 3rd prior-week day -> comparison becomes available
    const day3Prev = new Date(2026, 11, 7, 10);
    storageMod.recordDailyPollutionObservation(makeLiveAQ(140, day3Prev), { now: day3Prev });
    const reportWithComparison = insightsMod.buildWeeklyCleanAirInsights({
      observations: storageMod.getStoredDailyObservations(refDate),
      impactLogs: logs,
      referenceDate: refDate,
    });
    assert.equal(reportWithComparison.pollutionComparison.available, true);
    assert.equal(reportWithComparison.pollutionComparison.direction, 'lower');
    assert.ok(reportWithComparison.pollutionComparison.deltaPm25! < 0);
  });

  it('enforces bounded 30-day retention and cleanly wipes local history on deletion', () => {
    const refDate = new Date(2026, 11, 14, 12, 0);
    const oldObsDate = new Date(2026, 9, 10, 10, 0); // Oct 10 (> 60 days old)
    const recentDate = new Date(2026, 11, 12, 10, 0);

    // Seed an expired routine key & old observation
    mockLocalStorage.setItem('bw_routine_completed_2026-10-10', JSON.stringify({ 'Morning-0': true }));
    mockLocalStorage.setItem('bw_routine_completed_2026-12-12', JSON.stringify({ 'Morning-0': true }));
    storageMod.recordDailyPollutionObservation(makeLiveAQ(200, oldObsDate), { now: oldObsDate });
    storageMod.recordDailyPollutionObservation(makeLiveAQ(95, recentDate), { now: refDate });

    const retained = storageMod.getStoredDailyObservations(refDate);
    assert.equal(retained.some((o) => o.dateKey === '2026-10-10'), false);
    assert.equal(mockLocalStorage.getItem('bw_routine_completed_2026-10-10'), null);
    assert.ok(mockLocalStorage.getItem('bw_routine_completed_2026-12-12'));

    // Delete all local history cleanly
    storageMod.clearWeeklyCleanAirHistory({ includeImpactLogs: true });
    assert.deepEqual(storageMod.getStoredDailyObservations(refDate), []);
    assert.equal(mockLocalStorage.getItem('bw_routine_completed_2026-12-12'), null);
    assert.deepEqual(storageMod.getStoredImpactLogs(), []);
  });

  it('exports RFC4180 formula-safe CSV history and renders WeeklyInsightsPanel / ImpactTracker SSR', () => {
    const refDate = new Date(2026, 11, 14, 12, 0);
    storageMod.recordDailyPollutionObservation(makeLiveAQ(115, refDate), { now: refDate });
    const logs = storageMod.addImpactLog({
      category: 'community_emission_reduction',
      title: '=SUM(A1), Metro Commute',
      description: 'Avoided solo car',
      estimatedMetric: 'Avoided tailpipe trip',
      badge: 'Emission Reduction',
      impactType: 'qualitative',
    });

    const observations = storageMod.getStoredDailyObservations(refDate);
    const csv = insightsMod.buildWeeklyHistoryCsv({
      observations,
      impactLogs: logs,
      referenceDate: refDate,
    });

    assert.ok(csv.startsWith('record_type,date,timestamp_iso,city,ledger_category'));
    assert.ok(csv.includes('pollution_observation,2026-12-14'));
    assert.ok(csv.includes('community_emission_reduction'));
    // Formula prefix neutralized cleanly
    assert.ok(csv.includes('"\'=SUM(A1), Metro Commute"'));

    const panelHtml = renderToStaticMarkup(
      React.createElement(WeeklyInsightsPanel, {
        logs,
        refreshToken: refDate.getTime(),
      })
    );
    assert.ok(panelHtml.includes('Weekly Clean-Air Insights (Last 7 Days)'));
    assert.ok(panelHtml.includes('Personal Shield (7d)'));
    assert.ok(panelHtml.includes('Emission Choices (7d)'));
    assert.ok(panelHtml.includes('Export CSV'));
    assert.ok(panelHtml.includes('Delete Local History'));
    assert.ok(panelHtml.includes('Does not estimate avoided health outcomes'));

    const trackerHtml = renderToStaticMarkup(
      React.createElement(ImpactTracker, {
        logs,
        onLogsUpdated: () => {},
        airQualityFetchedAt: refDate.getTime(),
      })
    );
    assert.ok(trackerHtml.includes('Weekly Clean-Air Insights (Last 7 Days)'));
    assert.ok(trackerHtml.includes('A. Personal Exposure Reductions'));
    assert.ok(trackerHtml.includes('B. Community Emission Reductions'));
  });
});
