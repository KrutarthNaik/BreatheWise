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

describe('Multilingual Support (en/hi/mr) & Accessibility Suite', () => {
  const mockLocalStorage = createMemoryStorage();
  const mockSessionStorage = createMemoryStorage();

  let React: typeof import('react');
  let renderToStaticMarkup: typeof import('react-dom/server').renderToStaticMarkup;
  let storageMod: typeof import('../../client/src/services/storage.js');
  let translationsMod: typeof import('../../client/src/i18n/translations.js');
  let I18nContextMod: typeof import('../../client/src/i18n/I18nContext.js');
  let a11yMod: typeof import('../../client/src/utils/a11y.js');
  let openMeteoMod: typeof import('../../client/src/services/openMeteo.js');
  let apiMod: typeof import('../../client/src/services/api.js');
  let readinessMod: typeof import('../../client/src/utils/readinessScore.js');
  let alertsTypesMod: typeof import('../../client/src/types/alerts.js');
  let profileTypesMod: typeof import('../../client/src/types/profile.js');

  let Header: typeof import('../../client/src/components/common/Header.js').Header;
  let DisclaimerBanner: typeof import('../../client/src/components/common/DisclaimerBanner.js').DisclaimerBanner;
  let SearchLocation: typeof import('../../client/src/components/dashboard/SearchLocation.js').SearchLocation;
  let AQIGaugeCard: typeof import('../../client/src/components/dashboard/AQIGaugeCard.js').AQIGaugeCard;
  let QuickRecommendations: typeof import('../../client/src/components/dashboard/QuickRecommendations.js').QuickRecommendations;
  let HourlyAQIChart: typeof import('../../client/src/components/dashboard/HourlyAQIChart.js').HourlyAQIChart;
  let CleanAirReadinessCard: typeof import('../../client/src/components/dashboard/CleanAirReadinessCard.js').CleanAirReadinessCard;
  let HouseholdForm: typeof import('../../client/src/components/profile/HouseholdForm.js').HouseholdForm;
  let DailyRoutineCard: typeof import('../../client/src/components/routine/DailyRoutineCard.js').DailyRoutineCard;
  let IndoorGuide: typeof import('../../client/src/components/guide/IndoorGuide.js').IndoorGuide;
  let ImpactTracker: typeof import('../../client/src/components/impact/ImpactTracker.js').ImpactTracker;
  let NotificationPanel: typeof import('../../client/src/components/alerts/NotificationPanel.js').NotificationPanel;
  let ChatDrawer: typeof import('../../client/src/components/assistant/ChatDrawer.js').ChatDrawer;

  before(async () => {
    (globalThis as any).localStorage = mockLocalStorage;
    (globalThis as any).sessionStorage = mockSessionStorage;
    const clientRequire = createRequire(path.resolve(__dirname, '../../client/package.json'));
    React = clientRequire('react');
    renderToStaticMarkup = clientRequire('react-dom/server').renderToStaticMarkup;

    storageMod = await import('../../client/src/services/storage.js');
    translationsMod = await import('../../client/src/i18n/translations.js');
    I18nContextMod = await import('../../client/src/i18n/I18nContext.js');
    a11yMod = await import('../../client/src/utils/a11y.js');
    openMeteoMod = await import('../../client/src/services/openMeteo.js');
    apiMod = await import('../../client/src/services/api.js');
    readinessMod = await import('../../client/src/utils/readinessScore.js');
    alertsTypesMod = await import('../../client/src/types/alerts.js');
    profileTypesMod = await import('../../client/src/types/profile.js');

    Header = (await import('../../client/src/components/common/Header.js')).Header;
    DisclaimerBanner = (await import('../../client/src/components/common/DisclaimerBanner.js')).DisclaimerBanner;
    SearchLocation = (await import('../../client/src/components/dashboard/SearchLocation.js')).SearchLocation;
    AQIGaugeCard = (await import('../../client/src/components/dashboard/AQIGaugeCard.js')).AQIGaugeCard;
    QuickRecommendations = (await import('../../client/src/components/dashboard/QuickRecommendations.js')).QuickRecommendations;
    HourlyAQIChart = (await import('../../client/src/components/dashboard/HourlyAQIChart.js')).HourlyAQIChart;
    CleanAirReadinessCard = (await import('../../client/src/components/dashboard/CleanAirReadinessCard.js')).CleanAirReadinessCard;
    HouseholdForm = (await import('../../client/src/components/profile/HouseholdForm.js')).HouseholdForm;
    DailyRoutineCard = (await import('../../client/src/components/routine/DailyRoutineCard.js')).DailyRoutineCard;
    IndoorGuide = (await import('../../client/src/components/guide/IndoorGuide.js')).IndoorGuide;
    ImpactTracker = (await import('../../client/src/components/impact/ImpactTracker.js')).ImpactTracker;
    NotificationPanel = (await import('../../client/src/components/alerts/NotificationPanel.js')).NotificationPanel;
    ChatDrawer = (await import('../../client/src/components/assistant/ChatDrawer.js')).ChatDrawer;
  });

  beforeEach(() => {
    mockLocalStorage.clear();
    mockSessionStorage.clear();
  });

  function renderInLanguage(
    lang: 'en' | 'hi' | 'mr',
    element: React.ReactElement
  ): string {
    return renderToStaticMarkup(
      React.createElement(
        I18nContextMod.I18nProvider,
        { initialLanguage: lang },
        element
      )
    );
  }

  it('persists selected language in localStorage and falls back to English for invalid values', () => {
    assert.equal(storageMod.getStoredLanguage(), 'en');

    storageMod.saveStoredLanguage('hi');
    assert.equal(mockLocalStorage.getItem(storageMod.LANGUAGE_STORAGE_KEY), 'hi');
    assert.equal(storageMod.getStoredLanguage(), 'hi');

    storageMod.saveStoredLanguage('mr');
    assert.equal(storageMod.getStoredLanguage(), 'mr');

    // Invalid or corrupted stored locale must gracefully fall back to 'en'
    mockLocalStorage.setItem(storageMod.LANGUAGE_STORAGE_KEY, 'fr');
    assert.equal(storageMod.getStoredLanguage(), 'en');
  });

  it('falls back to English cleanly for missing or blank translation keys and interpolates parameters', () => {
    const partialDicts = {
      en: {
        ...translationsMod.EN_TRANSLATIONS,
      },
      hi: {
        'nav.dashboard': 'डैशबोर्ड',
        'nav.routine': '   ', // blank entry should trigger English fallback
      },
      mr: {
        // missing keys should trigger English fallback
      },
    };

    assert.equal(
      translationsMod.translate('hi', 'nav.dashboard', undefined, partialDicts),
      'डैशबोर्ड'
    );
    assert.equal(
      translationsMod.translate('hi', 'nav.routine', undefined, partialDicts),
      'Daily Routine'
    );
    assert.equal(
      translationsMod.translate('mr', 'app.offlineLastUpdate', { timestamp: '10:00 AM' }, partialDicts),
      'Last update: 10:00 AM'
    );
  });

  it('preserves scientific units, pollutant symbols, and AQI standards in Hindi and Marathi translations', () => {
    for (const lang of ['hi', 'mr'] as const) {
      const disclaimerSummary = translationsMod.translate(lang, 'disclaimer.summary');
      assert.match(disclaimerSummary, /Open-Meteo/);
      assert.match(disclaimerSummary, /CPCB/);

      const whoGuideline = translationsMod.translate(lang, 'aqi.whoGuideline');
      assert.match(whoGuideline, /WHO/);

      const cadr = translationsMod.translate(lang, 'profile.cadrRecommendation', { cadr: 310 });
      assert.match(cadr, /CADR/);
      assert.match(cadr, /310 CFM/);
      assert.match(cadr, /AHAM AC-1/);

      const mythSource = translationsMod.translate(lang, 'guide.mythSource');
      assert.match(mythSource, /Waring et al\. \(2019\)/);

      const bandCopy = translationsMod.getLocalizedPm25BandCopy(lang, 225, {
        category: 'Severe',
        summary: 'Severe risk',
        maskRecommendation: 'N95',
        purifierRecommendation: 'HEPA',
        outdoorRecommendation: 'Indoors',
      });
      assert.equal(bandCopy.rangeText, '151–250 µg/m³');
      assert.match(bandCopy.maskRecommendation, /N95/);
      assert.match(bandCopy.purifierRecommendation, /HEPA/);
      assert.notEqual(bandCopy.categoryLabel, 'Severe');
    }
  });

  it('renders Header with compact language selector and Hindi/Marathi labels cleanly', () => {
    const props = {
      activeTab: 'dashboard',
      setActiveTab: () => {},
      cityName: 'Delhi NCR',
      onOpenAssistant: () => {},
      lastUpdatedLabel: 'Dec 8 at 10:00 AM',
      onOpenAlerts: () => {},
      unreadAlertCount: 2,
    };

    const htmlEn = renderInLanguage('en', React.createElement(Header, props));
    const htmlHi = renderInLanguage('hi', React.createElement(Header, props));
    const htmlMr = renderInLanguage('mr', React.createElement(Header, props));

    assert.match(htmlEn, /id="header-language-select"/);
    assert.match(htmlEn, /English/);
    assert.match(htmlEn, /हिन्दी/);
    assert.match(htmlEn, /मराठी/);

    assert.match(htmlHi, /डैशबोर्ड/);
    assert.match(htmlHi, /दैनिक दिनचर्या/);
    assert.match(htmlHi, /AI सलाहकार से पूछें/);

    assert.match(htmlMr, /दैनिक दिनचर्या/);
    assert.match(htmlMr, /कुटुंब प्रोफाइल/);
    assert.match(htmlMr, /AI सल्लागाराला विचारा/);
  });

  it('communicates pollution categories via text and range as well as color across en, hi, mr', () => {
    const demoAq = openMeteoMod.getFallbackAirQuality('Delhi NCR', 28.6139, 77.209);
    const profile = { ...profileTypesMod.DEFAULT_HOUSEHOLD_PROFILE, hasChildren: true, hasPets: true };
    const routine = apiMod.generateLocalGroundedRoutine(profile, demoAq);
    const readiness = readinessMod.calculateHouseholdReadiness({
      profile,
      isProfileConfirmed: true,
      guideAcknowledged: { ventilation: true },
      routineCompleted: {},
      impactLogs: [],
    });

    for (const lang of ['hi', 'mr'] as const) {
      const disclaimerHtml = renderInLanguage(lang, React.createElement(DisclaimerBanner));
      const aqiHtml = renderInLanguage(lang, React.createElement(AQIGaugeCard, { data: demoAq }));
      const quickHtml = renderInLanguage(lang, React.createElement(QuickRecommendations, { data: demoAq }));
      const chartHtml = renderInLanguage(lang, React.createElement(HourlyAQIChart, { hourly: demoAq.hourly }));
      const readinessHtml = renderInLanguage(
        lang,
        React.createElement(CleanAirReadinessCard, { report: readiness })
      );
      const routineHtml = renderInLanguage(
        lang,
        React.createElement(DailyRoutineCard, { routine, airQuality: demoAq, profile })
      );
      const guideHtml = renderInLanguage(
        lang,
        React.createElement(IndoorGuide, { profile, airQuality: demoAq })
      );
      const impactHtml = renderInLanguage(
        lang,
        React.createElement(ImpactTracker, { logs: [], onLogsUpdated: () => {} })
      );

      // Must preserve scientific units/tokens and text+range tier alongside color
      assert.match(disclaimerHtml, /Open-Meteo/);
      assert.match(aqiHtml, /151–250 µg\/m³/);
      assert.match(aqiHtml, /PM2\.5/);
      assert.match(aqiHtml, /Indian NAQI \(CPCB\)/);
      assert.match(quickHtml, /N95 \/ FFP2/);
      assert.match(chartHtml, /PM2\.5/);
      assert.match(readinessHtml, /role="progressbar"/);
      assert.match(routineHtml, /PM2\.5/);
      assert.match(guideHtml, /Waring et al\. \(2019\)/);
      assert.match(guideHtml, /min-w-0/);
      assert.match(impactHtml, /Personal Shield|व्यक्तिगत सुरक्षा|वैयक्तिक संरक्षण/);
    }
  });

  it('enforces keyboard navigation helper and accessible label/id associations across forms and drawers', () => {
    assert.equal(a11yMod.getNextRovingIndex('ArrowRight', 0, 3), 1);
    assert.equal(a11yMod.getNextRovingIndex('ArrowRight', 2, 3), 0);
    assert.equal(a11yMod.getNextRovingIndex('ArrowLeft', 0, 3), 2);
    assert.equal(a11yMod.getNextRovingIndex('Home', 2, 5), 0);
    assert.equal(a11yMod.getNextRovingIndex('End', 0, 5), 4);
    assert.equal(a11yMod.getNextRovingIndex('Enter', 1, 5), null);

    const profile = { ...profileTypesMod.DEFAULT_HOUSEHOLD_PROFILE, hasAirPurifier: true, hasIncenseBurning: true };
    const aq = openMeteoMod.getFallbackAirQuality('Delhi NCR', 28.6139, 77.209);

    const formHtml = renderInLanguage(
      'en',
      React.createElement(HouseholdForm, {
        initialProfile: profile,
        onProfileUpdated: () => {},
        airQuality: aq,
      })
    );
    const searchHtml = renderInLanguage(
      'en',
      React.createElement(SearchLocation, {
        currentCity: 'Delhi NCR',
        onSelectLocation: () => {},
      })
    );
    const chatHtml = renderInLanguage(
      'en',
      React.createElement(ChatDrawer, {
        isOpen: true,
        onClose: () => {},
        airQuality: aq,
        profile,
      })
    );
    const notifHtml = renderInLanguage(
      'en',
      React.createElement(NotificationPanel, {
        isOpen: true,
        onClose: () => {},
        alerts: [],
        preferences: alertsTypesMod.DEFAULT_ALERT_PREFERENCES,
        browserPermission: 'default',
        onMarkRead: () => {},
        onMarkAllRead: () => {},
        onDismissAlert: () => {},
        onClearAll: () => {},
        onUpdatePreferences: () => {},
        onRequestBrowserPermission: () => {},
      })
    );

    for (const id of [
      'household-commute-mode',
      'household-commute-timing',
      'household-departure-time',
      'household-commute-duration',
      'household-home-type',
      'household-cooking-fuel',
      'household-ventilation-habit',
      'household-room-size',
      'household-other-smoke',
      'profile-has-children',
      'profile-has-purifier',
      'profile-has-n95',
    ]) {
      assert.ok(formHtml.includes(`for="${id}"`), `Expected <label for="${id}">`);
      assert.ok(formHtml.includes(`id="${id}"`), `Expected input/select id="${id}"`);
    }

    assert.ok(searchHtml.includes('for="location-search-input"'));
    assert.ok(searchHtml.includes('id="location-search-input"'));
    assert.ok(chatHtml.includes('for="advisor-chat-input"'));
    assert.ok(chatHtml.includes('id="advisor-chat-input"'));
    assert.ok(notifHtml.includes('role="dialog"'));
    assert.ok(notifHtml.includes('aria-modal="true"'));
  });
});
