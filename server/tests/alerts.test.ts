import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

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

describe('Personalized Pollution Alerts Suite', async () => {
  const alertsMod = await import('../../client/src/services/alerts.js');
  const storageMod = await import('../../client/src/services/storage.js');
  const openMeteoMod = await import('../../client/src/services/openMeteo.js');
  const { DEFAULT_ALERT_PREFERENCES } = await import('../../client/src/types/alerts.js');

  const mockLocalStorage = createMemoryStorage();

  beforeEach(() => {
    (globalThis as any).localStorage = mockLocalStorage;
    mockLocalStorage.clear();
  });

  function buildSampleAQ(overrides?: Partial<import('../../client/src/types/airQuality.js').AirQualityData>) {
    const now = new Date('2026-12-07T14:00:00.000Z');
    const futureTimes = Array.from({ length: 18 }, (_, i) =>
      new Date(now.getTime() + i * 3600 * 1000).toISOString().slice(0, 16)
    );
    const pastTimes = Array.from({ length: 24 }, (_, i) =>
      new Date(now.getTime() - (23 - i) * 3600 * 1000).toISOString().slice(0, 16)
    );

    const base: import('../../client/src/types/airQuality.js').AirQualityData = {
      city: 'Delhi',
      stateCountry: 'India',
      latitude: 28.6139,
      longitude: 77.209,
      current: {
        time: now.toISOString(),
        pm2_5: 130,
        pm10: 210,
        nitrogen_dioxide: 70,
        ozone: 45,
        sulphur_dioxide: 25,
        carbon_monoxide: 1800,
        european_aqi: 88,
        us_aqi: 195,
      },
      hourly: {
        time: futureTimes,
        pm2_5: [130, 145, 160, 210, 225, 190, 150, 120, 95, 80, 75, 85, 110, 130, 140, 145, 150, 155],
        pm10: Array(18).fill(210),
      },
      trailingHourly: {
        time: pastTimes,
        pm2_5: Array(24).fill(110), // NAQI sub-index 267 (Poor)
        pm10: Array(24).fill(210), // NAQI sub-index 173
        nitrogen_dioxide: Array(24).fill(70),
        carbon_monoxide: Array(24).fill(1800),
      },
      source: 'Open-Meteo Air Quality API',
      dataSourceNotice: 'Modeled estimate',
      gridResolution: '~11 km',
      lastUpdated: '02:00 PM',
      retrievalTimestamp: 'Dec 7 at 02:00 PM',
      isCached: false,
      cacheAgeMinutes: 0,
      isStale: false,
      fetchedAtMs: now.getTime(),
      isFallback: false,
      ...overrides,
    };

    return { base, now };
  }

  it('triggers standard-aware severe AQI, vulnerable precaution, worsening forecast, and lower-PM2.5 window alerts', () => {
    const { base, now } = buildSampleAQ();
    const profile = storageMod.sanitizeHouseholdProfile({
      cityName: 'Delhi',
      hasChildren: true,
      commuteMode: 'two_wheeler',
    });

    const indiaEval = alertsMod.evaluatePollutionAlerts({
      airQuality: base,
      profile,
      aqiStandard: 'india_naqi',
      preferences: { ...DEFAULT_ALERT_PREFERENCES, browserNotificationsEnabled: true },
      existingAlerts: [],
      cooldowns: {},
      now,
    });

    const categories = new Set(indiaEval.newAlerts.map((a) => a.category));
    assert.ok(categories.has('severe_aqi'));
    assert.ok(categories.has('vulnerable_precaution'));
    assert.ok(categories.has('forecast_worsening'));
    assert.ok(categories.has('clean_window'));

    const windowAlert = indiaEval.newAlerts.find((a) => a.category === 'clean_window')!;
    assert.ok(!windowAlert.title.toLowerCase().includes('safe'));
    assert.ok(!windowAlert.message.toLowerCase().includes('completely safe'));

    const usEval = alertsMod.evaluatePollutionAlerts({
      airQuality: base,
      profile,
      aqiStandard: 'us_epa',
      preferences: DEFAULT_ALERT_PREFERENCES,
      existingAlerts: [],
      cooldowns: {},
      now,
    });
    assert.ok(usEval.newAlerts.some((a) => a.category === 'severe_aqi' && a.aqiStandard === 'us_epa'));

    const euEval = alertsMod.evaluatePollutionAlerts({
      airQuality: base,
      profile,
      aqiStandard: 'eu_eaqi',
      preferences: DEFAULT_ALERT_PREFERENCES,
      existingAlerts: [],
      cooldowns: {},
      now,
    });
    assert.ok(euEval.newAlerts.some((a) => a.category === 'severe_aqi' && a.aqiStandard === 'eu_eaqi'));
  });

  it('rejects expired forecasts and labels simulated alerts without sending browser notifications', () => {
    const { base, now } = buildSampleAQ({ isStale: true });
    const profile = storageMod.sanitizeHouseholdProfile({ cityName: 'Delhi' });

    const expiredStale = alertsMod.evaluatePollutionAlerts({
      airQuality: base,
      profile,
      aqiStandard: 'india_naqi',
      preferences: DEFAULT_ALERT_PREFERENCES,
      existingAlerts: [],
      cooldowns: {},
      now,
    });
    assert.equal(expiredStale.newAlerts.length, 0, 'stale/expired data must not trigger alerts');

    const { base: oldAq } = buildSampleAQ({ fetchedAtMs: now.getTime() - 20 * 60 * 1000 });
    const expiredAge = alertsMod.evaluatePollutionAlerts({
      airQuality: oldAq,
      profile,
      aqiStandard: 'india_naqi',
      preferences: DEFAULT_ALERT_PREFERENCES,
      existingAlerts: [],
      cooldowns: {},
      now,
    });
    assert.equal(expiredAge.newAlerts.length, 0, 'expired (>15m) fetchedAtMs data must not trigger alerts');

    const simAq = openMeteoMod.getFallbackAirQuality('Delhi', 28.6139, 77.209);
    const simEval = alertsMod.evaluatePollutionAlerts({
      airQuality: simAq,
      profile,
      aqiStandard: 'india_naqi',
      preferences: { ...DEFAULT_ALERT_PREFERENCES, browserNotificationsEnabled: true },
      existingAlerts: [],
      cooldowns: {},
      now: new Date(),
    });
    assert.ok(simEval.newAlerts.length > 0);
    assert.ok(simEval.newAlerts.every((a) => a.isSimulated && a.title.startsWith('[SIMULATED DEMO]')));
    assert.equal(simEval.browserCandidates.length, 0, 'simulated demo alerts must never push browser notifications');
  });

  it('deduplicates repeated alerts, enforces cooldowns across dismiss/clear, and supports mark read', () => {
    const { base, now } = buildSampleAQ();
    const profile = storageMod.sanitizeHouseholdProfile({ cityName: 'Delhi' });

    const first = alertsMod.evaluatePollutionAlerts({
      airQuality: base,
      profile,
      aqiStandard: 'india_naqi',
      preferences: DEFAULT_ALERT_PREFERENCES,
      existingAlerts: [],
      cooldowns: {},
      now,
    });
    assert.ok(first.newAlerts.length >= 2);

    // Re-evaluating 5 minutes later should emit 0 duplicates
    const second = alertsMod.evaluatePollutionAlerts({
      airQuality: base,
      profile,
      aqiStandard: 'india_naqi',
      preferences: DEFAULT_ALERT_PREFERENCES,
      existingAlerts: first.alerts,
      cooldowns: first.updatedCooldowns,
      now: new Date(now.getTime() + 5 * 60 * 1000),
    });
    assert.equal(second.newAlerts.length, 0);

    // Dismiss one and clear all; cooldowns still block re-emitting within 180 minutes
    const afterDismiss = alertsMod.dismissAlert(first.alerts, first.alerts[0].id);
    assert.equal(afterDismiss.length, first.alerts.length - 1);
    const cleared = alertsMod.clearAllAlerts();
    assert.equal(cleared.length, 0);

    const withinCooldown = alertsMod.evaluatePollutionAlerts({
      airQuality: base,
      profile,
      aqiStandard: 'india_naqi',
      preferences: DEFAULT_ALERT_PREFERENCES,
      existingAlerts: cleared,
      cooldowns: first.updatedCooldowns,
      now: new Date(now.getTime() + 60 * 60 * 1000),
    });
    assert.equal(withinCooldown.newAlerts.length, 0);

    // After cooldown expires (+181 min), alerts may fire again when fresh AQ arrives
    const afterCooldownTime = new Date(now.getTime() + 181 * 60 * 1000);
    const refreshedAq = { ...base, fetchedAtMs: afterCooldownTime.getTime() };
    const afterCooldown = alertsMod.evaluatePollutionAlerts({
      airQuality: refreshedAq,
      profile,
      aqiStandard: 'india_naqi',
      preferences: DEFAULT_ALERT_PREFERENCES,
      existingAlerts: cleared,
      cooldowns: first.updatedCooldowns,
      now: afterCooldownTime,
    });
    assert.ok(afterCooldown.newAlerts.length > 0);

    const markedOne = alertsMod.markAlertRead(afterCooldown.alerts, afterCooldown.alerts[0].id);
    assert.equal(markedOne[0].isRead, true);
    const markedAll = alertsMod.markAllAlertsRead(markedOne);
    assert.ok(markedAll.every((a) => a.isRead));
  });

  it('respects quiet hours, alert preferences, and corrupted localStorage recovery', () => {
    // Overnight quiet hours (22:00 - 07:00)
    const overnightPrefs = {
      ...DEFAULT_ALERT_PREFERENCES,
      quietHoursEnabled: true,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
      browserNotificationsEnabled: true,
    };
    assert.equal(alertsMod.isWithinQuietHours(new Date(2026, 11, 7, 23, 30), overnightPrefs), true);
    assert.equal(alertsMod.isWithinQuietHours(new Date(2026, 11, 7, 5, 15), overnightPrefs), true);
    assert.equal(alertsMod.isWithinQuietHours(new Date(2026, 11, 7, 14, 0), overnightPrefs), false);

    // During quiet hours, clean_window and browser notifications are suppressed
    const { base } = buildSampleAQ();
    const quietNow = new Date(2026, 11, 7, 23, 0);
    base.fetchedAtMs = quietNow.getTime();
    const profile = storageMod.sanitizeHouseholdProfile({ cityName: 'Delhi' });

    const quietEval = alertsMod.evaluatePollutionAlerts({
      airQuality: base,
      profile,
      aqiStandard: 'india_naqi',
      preferences: overnightPrefs,
      existingAlerts: [],
      cooldowns: {},
      now: quietNow,
    });
    assert.equal(quietEval.newAlerts.some((a) => a.category === 'clean_window'), false);
    assert.equal(quietEval.browserCandidates.length, 0);

    // Master toggle off
    const disabledEval = alertsMod.evaluatePollutionAlerts({
      airQuality: base,
      profile,
      aqiStandard: 'india_naqi',
      preferences: { ...DEFAULT_ALERT_PREFERENCES, enabled: false },
      existingAlerts: [],
      cooldowns: {},
      now: quietNow,
    });
    assert.equal(disabledEval.newAlerts.length, 0);

    // Corrupted localStorage recovery for preferences, alerts, and cooldowns
    mockLocalStorage.setItem('bw_alert_preferences_v1', '{bad');
    mockLocalStorage.setItem('bw_recent_alerts_v1', JSON.stringify([{ invalid: true }, null]));
    mockLocalStorage.setItem('bw_alert_cooldowns_v1', 'null');
    assert.deepEqual(storageMod.getStoredAlertPreferences(), DEFAULT_ALERT_PREFERENCES);
    assert.deepEqual(storageMod.getStoredAlerts(), []);
    assert.deepEqual(storageMod.getStoredAlertCooldowns(), {});
  });

  it('handles browser notification permission-denied and granted opt-in delivery safely', async () => {
    const { base, now } = buildSampleAQ();
    const profile = storageMod.sanitizeHouseholdProfile({ cityName: 'Delhi' });
    const evalResult = alertsMod.evaluatePollutionAlerts({
      airQuality: base,
      profile,
      aqiStandard: 'india_naqi',
      preferences: { ...DEFAULT_ALERT_PREFERENCES, browserNotificationsEnabled: true },
      existingAlerts: [],
      cooldowns: {},
      now,
    });

    const deniedNotifications: any[] = [];
    class DeniedNotificationMock {
      static permission: NotificationPermission = 'denied';
      static async requestPermission(): Promise<NotificationPermission> {
        return 'denied';
      }
      constructor(title: string, opts?: NotificationOptions) {
        deniedNotifications.push({ title, opts });
      }
    }

    assert.equal(alertsMod.getBrowserNotificationPermission(DeniedNotificationMock as any), 'denied');
    assert.equal(await alertsMod.requestBrowserNotificationPermission(DeniedNotificationMock as any), 'denied');
    const deniedCount = alertsMod.deliverBrowserNotifications(
      evalResult.browserCandidates,
      { ...DEFAULT_ALERT_PREFERENCES, browserNotificationsEnabled: true },
      now,
      DeniedNotificationMock as any
    );
    assert.equal(deniedCount, 0);
    assert.equal(deniedNotifications.length, 0);

    const grantedNotifications: any[] = [];
    class GrantedNotificationMock {
      static permission: NotificationPermission = 'granted';
      static async requestPermission(): Promise<NotificationPermission> {
        return 'granted';
      }
      constructor(title: string, opts?: NotificationOptions) {
        grantedNotifications.push({ title, opts });
      }
    }

    assert.equal(await alertsMod.requestBrowserNotificationPermission(GrantedNotificationMock as any), 'granted');
    const simAlert = { ...evalResult.browserCandidates[0], isSimulated: true };
    const deliveredCount = alertsMod.deliverBrowserNotifications(
      [...evalResult.browserCandidates, simAlert],
      { ...DEFAULT_ALERT_PREFERENCES, browserNotificationsEnabled: true },
      now,
      GrantedNotificationMock as any
    );
    assert.equal(deliveredCount, evalResult.browserCandidates.length);
    assert.equal(grantedNotifications.length, evalResult.browserCandidates.length);
    assert.ok(grantedNotifications[0].opts.tag);
  });
});
