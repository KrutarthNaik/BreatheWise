import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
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

describe('BreatheWise Functional & Responsive Verification Suite (Through Prompt 4.1)', () => {
  const mockLocalStorage = createMemoryStorage();
  const mockSessionStorage = createMemoryStorage();
  const originalFetch = globalThis.fetch;

  let server: Server;
  let baseUrl = '';

  let React: typeof import('react');
  let renderToStaticMarkup: typeof import('react-dom/server').renderToStaticMarkup;

  let Header: typeof import('../../client/src/components/common/Header.js').Header;
  let DisclaimerBanner: typeof import('../../client/src/components/common/DisclaimerBanner.js').DisclaimerBanner;
  let SearchLocation: typeof import('../../client/src/components/dashboard/SearchLocation.js').SearchLocation;
  let AQIGaugeCard: typeof import('../../client/src/components/dashboard/AQIGaugeCard.js').AQIGaugeCard;
  let QuickRecommendations: typeof import('../../client/src/components/dashboard/QuickRecommendations.js').QuickRecommendations;
  let HourlyAQIChart: typeof import('../../client/src/components/dashboard/HourlyAQIChart.js').HourlyAQIChart;
  let DailyRoutineCard: typeof import('../../client/src/components/routine/DailyRoutineCard.js').DailyRoutineCard;
  let HouseholdForm: typeof import('../../client/src/components/profile/HouseholdForm.js').HouseholdForm;
  let IndoorGuide: typeof import('../../client/src/components/guide/IndoorGuide.js').IndoorGuide;
  let ImpactTracker: typeof import('../../client/src/components/impact/ImpactTracker.js').ImpactTracker;
  let ChatDrawer: typeof import('../../client/src/components/assistant/ChatDrawer.js').ChatDrawer;
  let NotificationPanel: typeof import('../../client/src/components/alerts/NotificationPanel.js').NotificationPanel;

  let storageMod: typeof import('../../client/src/services/storage.js');
  let openMeteoMod: typeof import('../../client/src/services/openMeteo.js');
  let apiMod: typeof import('../../client/src/services/api.js');
  let alertsMod: typeof import('../../client/src/services/alerts.js');
  let DEFAULT_ALERT_PREFERENCES: typeof import('../../client/src/types/alerts.js').DEFAULT_ALERT_PREFERENCES;

  before(async () => {
    process.env.NODE_ENV = 'test';
    (globalThis as any).localStorage = mockLocalStorage;
    (globalThis as any).sessionStorage = mockSessionStorage;

    const clientRequire = createRequire(path.resolve(__dirname, '../../client/package.json'));
    React = clientRequire('react');
    renderToStaticMarkup = clientRequire('react-dom/server').renderToStaticMarkup;

    const indexMod = await import('../src/index.js');
    storageMod = await import('../../client/src/services/storage.js');
    openMeteoMod = await import('../../client/src/services/openMeteo.js');
    apiMod = await import('../../client/src/services/api.js');
    alertsMod = await import('../../client/src/services/alerts.js');
    DEFAULT_ALERT_PREFERENCES = (await import('../../client/src/types/alerts.js')).DEFAULT_ALERT_PREFERENCES;

    Header = (await import('../../client/src/components/common/Header.js')).Header;
    DisclaimerBanner = (await import('../../client/src/components/common/DisclaimerBanner.js')).DisclaimerBanner;
    SearchLocation = (await import('../../client/src/components/dashboard/SearchLocation.js')).SearchLocation;
    AQIGaugeCard = (await import('../../client/src/components/dashboard/AQIGaugeCard.js')).AQIGaugeCard;
    QuickRecommendations = (await import('../../client/src/components/dashboard/QuickRecommendations.js')).QuickRecommendations;
    HourlyAQIChart = (await import('../../client/src/components/dashboard/HourlyAQIChart.js')).HourlyAQIChart;
    DailyRoutineCard = (await import('../../client/src/components/routine/DailyRoutineCard.js')).DailyRoutineCard;
    HouseholdForm = (await import('../../client/src/components/profile/HouseholdForm.js')).HouseholdForm;
    IndoorGuide = (await import('../../client/src/components/guide/IndoorGuide.js')).IndoorGuide;
    ImpactTracker = (await import('../../client/src/components/impact/ImpactTracker.js')).ImpactTracker;
    ChatDrawer = (await import('../../client/src/components/assistant/ChatDrawer.js')).ChatDrawer;
    NotificationPanel = (await import('../../client/src/components/alerts/NotificationPanel.js')).NotificationPanel;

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

  beforeEach(() => {
    mockLocalStorage.clear();
    mockSessionStorage.clear();
    openMeteoMod.clearAirQualityMemoryCache();
    globalThis.fetch = originalFetch;
  });

  after(async () => {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  function buildRealisticModelAQ() {
    const now = new Date();
    const pastTimes = Array.from({ length: 24 }, (_, i) =>
      new Date(now.getTime() - (23 - i) * 3600 * 1000).toISOString().slice(0, 16)
    );
    const futureTimes = Array.from({ length: 24 }, (_, i) =>
      new Date(now.getTime() + i * 3600 * 1000).toISOString().slice(0, 16)
    );

    return {
      city: 'Mumbai',
      stateCountry: 'India',
      latitude: 19.076,
      longitude: 72.8777,
      current: {
        time: now.toISOString().slice(0, 16),
        pm2_5: 84,
        pm10: 145,
        nitrogen_dioxide: 52,
        ozone: 48,
        sulphur_dioxide: 21,
        carbon_monoxide: 1400,
        european_aqi: 68,
        us_aqi: 165,
      },
      hourly: {
        time: futureTimes,
        pm2_5: [84, 92, 118, 130, 110, 88, 62, 54, 48, 52, 68, 90, 105, 115, 120, 110, 95, 85, 80, 75, 70, 68, 66, 65],
        pm10: Array(24).fill(145),
        nitrogen_dioxide: Array(24).fill(52),
        ozone: Array(24).fill(48),
      },
      trailingHourly: {
        time: pastTimes,
        pm2_5: Array(24).fill(80),
        pm10: Array(24).fill(140),
        nitrogen_dioxide: Array(24).fill(50),
        ozone: Array(24).fill(44),
        sulphur_dioxide: Array(24).fill(20),
        carbon_monoxide: Array(24).fill(1200),
        ammonia: Array(24).fill(110),
      },
      officialStation: {
        available: false as const,
        providerId: 'cpcb_caaqms' as const,
        providerName: 'CPCB CAAQMS Official Ground Network',
        unavailableReason: 'No authorized public CPCB station API feed is configured.',
      },
      source: 'Open-Meteo Air Quality API (Copernicus Atmosphere Monitoring Service - CAMS & NOAA GFS)',
      dataSourceNotice:
        'Atmospheric dispersion model data. NOT an official CPCB ground monitoring station reading.',
      gridResolution: '~11 km atmospheric model grid resolution',
      lastUpdated: '10:00 AM',
      retrievalTimestamp: 'Dec 8 at 10:00 AM',
      isCached: false,
      cacheAgeMinutes: 0,
      isStale: false,
      fetchedAtMs: now.getTime(),
      isFallback: false,
    };
  }

  it('verifies Header 3-row structure, DisclaimerBanner, SearchLocation Delhi preset matching, Dashboard cards & NAQI/EPA/EAQI labeling', () => {
    const disclaimerHtml = renderToStaticMarkup(React.createElement(DisclaimerBanner));
    assert.ok(disclaimerHtml.includes('Scientific Notice'));
    assert.ok(disclaimerHtml.includes('aria-expanded="false"'));
    assert.ok(disclaimerHtml.includes('aria-label="Dismiss scientific notice"'));

    const headerHtml = renderToStaticMarkup(
      React.createElement(Header, {
        activeTab: 'dashboard',
        setActiveTab: () => {},
        cityName: 'Delhi',
        onOpenAssistant: () => {},
        isOffline: false,
        lastUpdatedLabel: 'Dec 8 at 10:00 AM',
        canInstall: true,
        onInstallApp: () => {},
        updateAvailable: false,
        unreadAlertCount: 2,
        onOpenAlerts: () => {},
      })
    );
    assert.ok(headerHtml.includes('BreatheWise'));
    assert.ok(headerHtml.includes('Local-First PWA'));
    assert.ok(headerHtml.includes('Install App'));
    assert.ok(headerHtml.includes('Open pollution alerts (2 unread)'));
    assert.ok(headerHtml.includes('aria-label="Primary navigation"'));
    assert.ok(headerHtml.includes('aria-controls="mobile-nav-menu"'));
    assert.ok(headerHtml.includes('aria-label="Location and data status"'));
    assert.ok(headerHtml.includes('Online'));

    const searchHtml = renderToStaticMarkup(
      React.createElement(SearchLocation, {
        currentCity: 'Delhi',
        onSelectLocation: () => {},
        onLoadDemoSimulation: () => {},
        isDemoActive: false,
      })
    );
    assert.ok(
      searchHtml.includes('aria-pressed="true"') &&
        searchHtml.includes('bg-bw-accent-soft border-teal-300 text-bw-accent-strong font-bold'),
      'Initial Delhi profile must highlight the Delhi NCR preset pill'
    );

    const modelAq = buildRealisticModelAQ();
    const naqiHtml = renderToStaticMarkup(
      React.createElement(AQIGaugeCard, {
        data: modelAq,
        aqiStandard: 'india_naqi',
        onRefresh: () => {},
      })
    );
    assert.ok(naqiHtml.includes('role="tablist"'));
    assert.ok(naqiHtml.includes('Modeled Estimate (Open-Meteo CAMS &amp; GFS — Not Official CPCB Sensor)'));
    assert.ok(naqiHtml.includes('Official Ground-Station Status (CPCB CAAQMS):'));
    assert.ok(naqiHtml.includes('Unavailable'));
    assert.ok(naqiHtml.includes('µg/m³'));

    const usHtml = renderToStaticMarkup(
      React.createElement(AQIGaugeCard, {
        data: modelAq,
        aqiStandard: 'us_epa',
      })
    );
    assert.ok(usHtml.includes('id="aqi-panel-us_epa"'));
    assert.ok(usHtml.includes('165'));

    const euHtml = renderToStaticMarkup(
      React.createElement(AQIGaugeCard, {
        data: modelAq,
        aqiStandard: 'eu_eaqi',
      })
    );
    assert.ok(euHtml.includes('id="aqi-panel-eu_eaqi"'));
    assert.ok(euHtml.includes('68'));

    const staleAq = { ...modelAq, isCached: true, isStale: true, cacheAgeMinutes: 25 };
    const staleHtml = renderToStaticMarkup(
      React.createElement(AQIGaugeCard, {
        data: staleAq,
        isOffline: true,
        aqiStandard: 'india_naqi',
      })
    );
    assert.ok(staleHtml.includes('EXPIRED CACHED MODEL DATA (NOT LIVE)'));
    assert.ok(staleHtml.includes('Expired Cache (25m ago)'));

    const quickHtml = renderToStaticMarkup(React.createElement(QuickRecommendations, { data: modelAq }));
    assert.ok(quickHtml.includes('Respirator &amp; Mask Protocol'));
    assert.ok(quickHtml.includes('Indoor Air Filtration'));

    const chartHtml = renderToStaticMarkup(React.createElement(HourlyAQIChart, { hourly: modelAq.hourly }));
    assert.ok(chartHtml.includes('aria-live="polite"'));
    assert.ok(chartHtml.includes('Hourly chart pollutant selector'));

    const emptyChartHtml = renderToStaticMarkup(
      React.createElement(HourlyAQIChart, { hourly: { time: [], pm2_5: [] } })
    );
    assert.ok(emptyChartHtml.includes('Hourly forecast data is unavailable'));
  });

  it('verifies Household Profile persistence -> Routine Planner, Indoor Guide, and Impact Tracker dual ledgers', () => {
    const updatedProfile = storageMod.sanitizeHouseholdProfile({
      cityName: 'Lucknow',
      latitude: 26.8467,
      longitude: 80.9462,
      adults: 3,
      hasChildren: true,
      hasElderly: false,
      hasAsthmaOrRespiratory: true,
      commuteMode: 'two_wheeler',
      commuteTiming: 'early_morning',
      commuteDurationMinutes: 50,
      hasKitchenExhaust: false,
      roomSizeSqft: 250,
      hasAirPurifier: true,
      purifierCount: 2,
      hasHEPAFilter: true,
      hasIncenseBurning: true,
    });
    storageMod.saveStoredProfile(updatedProfile);
    assert.equal(storageMod.getStoredProfile().cityName, 'Lucknow');
    assert.equal(storageMod.getStoredProfile().roomSizeSqft, 250);

    const profileHtml = renderToStaticMarkup(
      React.createElement(HouseholdForm, {
        initialProfile: updatedProfile,
        onProfileUpdated: () => {},
      })
    );
    assert.ok(profileHtml.includes('Recommended CADR: ≥388 CFM'));
    assert.ok(profileHtml.includes('aria-label="Decrease adults"'));

    const aq = buildRealisticModelAQ();
    const routine = apiMod.generateLocalGroundedRoutine(updatedProfile, aq);
    assert.equal(routine.location, 'Lucknow');
    assert.ok(routine.slots.morning.indoorPurifierAdvice.includes('388 CFM'));
    assert.ok(routine.slots.morning.indoorSmokeWarning?.includes('incense'));
    assert.ok(routine.slots.morning.outdoorVulnerabilityAlert?.includes('Early morning commuters'));

    storageMod.toggleRoutineItem('Morning-0');
    const routineHtml = renderToStaticMarkup(
      React.createElement(DailyRoutineCard, {
        routine,
        onRefreshRoutine: () => {},
      })
    );
    assert.ok(routineHtml.includes('Morning Routine'));
    assert.ok(routineHtml.includes('role="checkbox" aria-checked="true"'));
    assert.ok(routineHtml.includes('Lowest forecast PM2.5 window:'));

    storageMod.toggleGuideAcknowledged('ventilation');
    const guideHtml = renderToStaticMarkup(
      React.createElement(IndoorGuide, { profile: updatedProfile, airQuality: aq })
    );
    assert.ok(guideHtml.includes('Indoor Plants Are NOT a Substitute for Real Air Filtration'));
    assert.ok(guideHtml.includes('Waring et al. (2019)'));
    assert.ok(guideHtml.includes('CADR ≥ 388 CFM'));
    assert.ok(guideHtml.includes('Your profile shows no kitchen exhaust'));
    assert.ok(guideHtml.includes('1 / 6 actions applied'));

    // Impact Tracker dual-ledger storage & rendering
    storageMod.clearImpactLogs();
    const afterPersonal = storageMod.addImpactLog({
      category: 'personal_exposure_reduction',
      title: 'Ran HEPA Purifier 8h in Bedroom',
      description: 'Sealed doors overnight',
      estimatedMetric: 'Filtered sleeping breathing zone',
      badge: 'Personal Shield',
      impactType: 'qualitative',
    });
    const afterEmission = storageMod.addImpactLog({
      category: 'community_emission_reduction',
      title: 'Took Electric Metro Instead of Car',
      description: 'Zero direct tailpipe emissions',
      estimatedMetric: 'Avoided urban tailpipe trip',
      badge: 'Emission Reduction',
      impactType: 'qualitative',
    });
    const afterToggle = storageMod.toggleImpactLogCompleted(afterEmission[0].id);
    const summary = storageMod.computeImpactSummary(afterToggle);
    assert.equal(afterPersonal.length, 1);
    assert.equal(afterToggle.length, 2);
    assert.equal(summary.exposureAvoidedEvents, 1);
    assert.equal(summary.emissionsAvoidedEvents, 1);
    assert.equal(summary.purifierHoursLogged, 8);
    assert.equal(summary.activeTransitTrips, 1);
    assert.equal(summary.completedCount, 1);

    const impactHtml = renderToStaticMarkup(
      React.createElement(ImpactTracker, {
        logs: afterToggle,
        onLogsUpdated: () => {},
      })
    );
    assert.ok(impactHtml.includes('A. Personal Exposure Reductions'));
    assert.ok(impactHtml.includes('B. Community Emission Reductions'));
    assert.ok(impactHtml.includes('does NOT reduce the ambient outdoor smog') || impactHtml.includes('does not reduce the ambient outdoor smog'));
  });

  it('verifies backend assistant/advisor/chat endpoints, ChatDrawer rendering, and Demo Simulation -> Real Model transition', async () => {
    const healthRes = await originalFetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as any;
    assert.equal(healthJson.status, 'ok');

    const aq = buildRealisticModelAQ();
    const profile = storageMod.sanitizeHouseholdProfile({ cityName: 'Mumbai', hasChildren: true });

    const plantRes = await originalFetch(`${baseUrl}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'Do indoor snake plants clean winter smog PM2.5?',
        profile,
        airQuality: aq,
      }),
    });
    assert.equal(plantRes.status, 200);
    const plantJson = (await plantRes.json()) as any;
    assert.ok(plantJson.summary.toLowerCase().includes('houseplants'));
    assert.ok(JSON.stringify(plantJson.sources).includes('Waring'));

    const longMsgRes = await originalFetch(`${baseUrl}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'a'.repeat(2001),
        profile,
        airQuality: aq,
      }),
    });
    assert.equal(longMsgRes.status, 400);

    const drawerHtml = renderToStaticMarkup(
      React.createElement(ChatDrawer, {
        isOpen: true,
        onClose: () => {},
        airQuality: aq,
        profile,
      })
    );
    assert.ok(drawerHtml.includes('BreatheWise Clean-Air Advisor'));
    assert.ok(drawerHtml.includes('Personal Shield'));
    assert.ok(drawerHtml.includes('Community Impact'));

    // Severe Smog Simulation -> Alert Generation -> Return to Real Model Data purges simulated alerts cleanly
    const simAq = openMeteoMod.getFallbackAirQuality('Mumbai', 19.076, 72.8777, 'India');
    const simGaugeHtml = renderToStaticMarkup(
      React.createElement(AQIGaugeCard, {
        data: simAq,
        aqiStandard: 'india_naqi',
        onRefresh: () => {},
      })
    );
    assert.ok(simGaugeHtml.includes('SIMULATED SEVERE-WINTER-SMOG DEMO SCENARIO ACTIVE'));
    assert.ok(simGaugeHtml.includes('Switch to Live Air Quality'));

    const realEval = alertsMod.evaluatePollutionAlerts({
      airQuality: aq,
      profile,
      aqiStandard: 'india_naqi',
      preferences: DEFAULT_ALERT_PREFERENCES,
      existingAlerts: [],
      cooldowns: {},
      now: new Date(aq.fetchedAtMs),
    });
    assert.ok(realEval.newAlerts.some((a) => !a.isSimulated));

    const simEval = alertsMod.evaluatePollutionAlerts({
      airQuality: simAq,
      profile,
      aqiStandard: 'india_naqi',
      preferences: DEFAULT_ALERT_PREFERENCES,
      existingAlerts: realEval.alerts,
      cooldowns: realEval.updatedCooldowns,
      now: new Date(),
    });
    assert.ok(simEval.newAlerts.some((a) => a.isSimulated && a.title.startsWith('[SIMULATED DEMO]')));

    const panelHtml = renderToStaticMarkup(
      React.createElement(NotificationPanel, {
        isOpen: true,
        onClose: () => {},
        alerts: simEval.alerts,
        preferences: DEFAULT_ALERT_PREFERENCES,
        browserPermission: 'default',
        onMarkRead: () => {},
        onMarkAllRead: () => {},
        onDismissAlert: () => {},
        onClearAll: () => {},
        onUpdatePreferences: () => {},
        onRequestBrowserPermission: () => {},
      })
    );
    assert.ok(panelHtml.includes('SIMULATED DEMO — Not a real-world warning'));

    // Switching back to real Open-Meteo model data purges simulated alerts & cooldowns while retaining real ones
    const purged = alertsMod.purgeSimulatedAlerts(simEval.alerts, simEval.updatedCooldowns);
    assert.equal(purged.alerts.some((a) => a.isSimulated), false);
    assert.equal(
      purged.alerts.some((a) => !a.isSimulated),
      realEval.alerts.length > 0
    );
    assert.equal(
      Object.keys(purged.cooldowns).some((k) => k.includes(':sim:') || k.endsWith(':sim')),
      false
    );
  });
});
