import { AirQualityData, AQIStandardId } from '../types/airQuality';
import { AlertPreferences, PollutionAlert } from '../types/alerts';
import { HouseholdProfile } from '../types/profile';
import {
  calculateIndianNAQIFromAirQuality,
  getEuropeanAQIBandInfo,
  getUSEPAAQIBandInfo,
} from '../utils/indianAqi';

const AQ_EXPIRY_MS = 15 * 60 * 1000;
const MAX_ALERTS_RETAINED = 30;

export type BrowserNotificationPermission = 'granted' | 'denied' | 'default' | 'unsupported';

export function isAirQualityExpired(aq: AirQualityData | null | undefined, now: Date = new Date()): boolean {
  if (!aq) return true;
  if (aq.isStale) return true;
  if (typeof aq.fetchedAtMs === 'number' && Number.isFinite(aq.fetchedAtMs)) {
    return now.getTime() - aq.fetchedAtMs >= AQ_EXPIRY_MS;
  }
  return false;
}

function parseMinutes(hhmm: string, fallbackMinutes: number): number {
  const match = typeof hhmm === 'string' ? hhmm.match(/^([01]\d|2[0-3]):([0-5]\d)$/) : null;
  if (!match) return fallbackMinutes;
  return Number.parseInt(match[1], 10) * 60 + Number.parseInt(match[2], 10);
}

export function isWithinQuietHours(
  now: Date,
  prefs: Pick<AlertPreferences, 'quietHoursEnabled' | 'quietHoursStart' | 'quietHoursEnd'>
): boolean {
  if (!prefs.quietHoursEnabled) return false;
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const startMinutes = parseMinutes(prefs.quietHoursStart, 22 * 60);
  const endMinutes = parseMinutes(prefs.quietHoursEnd, 7 * 60);

  if (startMinutes === endMinutes) return true;
  if (startMinutes < endMinutes) {
    return currentMinutes >= startMinutes && currentMinutes < endMinutes;
  }
  // Overnight span (e.g. 22:00 -> 07:00)
  return currentMinutes >= startMinutes || currentMinutes < endMinutes;
}

function formatHourLabel(rawTime: string, fallbackIndex: number): string {
  const match = typeof rawTime === 'string' ? rawTime.match(/T(\d{2}):/) : null;
  const hour24 = match
    ? Number.parseInt(match[1], 10)
    : (() => {
        const dt = new Date(rawTime);
        return Number.isNaN(dt.getTime()) ? fallbackIndex % 24 : dt.getHours();
      })();
  const normalized = ((hour24 % 24) + 24) % 24;
  const suffix = normalized >= 12 ? 'PM' : 'AM';
  const h12 = normalized % 12 || 12;
  return `${h12}:00 ${suffix}`;
}

function getUpcomingForecastPoints(
  aq: AirQualityData,
  nowMs: number,
  maxHours: number
): Array<{ index: number; time: string; pm25: number }> {
  const times = aq.hourly?.time ?? [];
  const pm25Series = aq.hourly?.pm2_5 ?? [];
  const count = Math.min(times.length, pm25Series.length);
  const points: Array<{ index: number; time: string; pm25: number }> = [];

  for (let i = 0; i < count; i++) {
    const val = pm25Series[i];
    if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) continue;
    const rawTime = times[i];
    const parsedMs = rawTime ? Date.parse(rawTime) : Number.NaN;
    if (!Number.isNaN(parsedMs) && parsedMs < nowMs - 30 * 60 * 1000) {
      continue;
    }
    points.push({ index: i, time: rawTime || '', pm25: val });
    if (points.length >= maxHours) break;
  }
  return points;
}

export interface EvaluateAlertsParams {
  airQuality: AirQualityData;
  profile: HouseholdProfile;
  aqiStandard: AQIStandardId;
  preferences: AlertPreferences;
  existingAlerts: PollutionAlert[];
  cooldowns: Record<string, number>;
  now?: Date;
}

export interface EvaluateAlertsResult {
  alerts: PollutionAlert[];
  newAlerts: PollutionAlert[];
  browserCandidates: PollutionAlert[];
  updatedCooldowns: Record<string, number>;
}

export function evaluatePollutionAlerts(params: EvaluateAlertsParams): EvaluateAlertsResult {
  const { airQuality, profile, aqiStandard, preferences, existingAlerts, cooldowns } = params;
  const now = params.now ?? new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();

  if (!preferences.enabled || !airQuality || isAirQualityExpired(airQuality, now)) {
    return {
      alerts: existingAlerts,
      newAlerts: [],
      browserCandidates: [],
      updatedCooldowns: { ...cooldowns },
    };
  }

  const pm25 =
    typeof airQuality.current?.pm2_5 === 'number' && Number.isFinite(airQuality.current.pm2_5)
      ? airQuality.current.pm2_5
      : null;
  if (pm25 === null) {
    return {
      alerts: existingAlerts,
      newAlerts: [],
      browserCandidates: [],
      updatedCooldowns: { ...cooldowns },
    };
  }

  const city = profile.cityName || airQuality.city || 'your area';
  const citySlug = city.trim().toLowerCase().replace(/\s+/g, '-');
  const isSimulated = Boolean(airQuality.isFallback);
  const simPrefix = isSimulated ? '[SIMULATED DEMO] ' : '';
  const sourceSuffix = isSimulated
    ? 'Simulated demo scenario (not a real-world warning).'
    : 'Modeled Open-Meteo estimate (not an official CPCB station reading).';
  const candidates: PollutionAlert[] = [];

  // 1. Severe pollution alert based on active AQI standard
  if (preferences.severeAqiEnabled) {
    if (aqiStandard === 'india_naqi') {
      const naqi = calculateIndianNAQIFromAirQuality(airQuality);
      if (naqi.available && naqi.aqi !== null && naqi.categoryInfo) {
        if (naqi.aqi >= preferences.indianAqiThreshold) {
          const isCritical = naqi.aqi >= 301;
          candidates.push({
            id: `${nowMs}-severe-india-${Math.random().toString(36).slice(2, 6)}`,
            dedupeKey: `${citySlug}:severe_aqi:india_naqi:${isSimulated ? 'sim' : 'model'}:${naqi.categoryInfo.category}`,
            category: 'severe_aqi',
            severity: isCritical ? 'critical' : 'warning',
            title: `${simPrefix}Indian NAQI ${naqi.categoryInfo.category} (${naqi.aqi}) in ${city}`,
            message: `Modeled Indian NAQI reached ${naqi.aqi} (${naqi.categoryInfo.category}, prominent: ${
              naqi.prominentPollutant?.label || 'PM2.5'
            }), exceeding your ${preferences.indianAqiThreshold} threshold. ${sourceSuffix}`,
            actionHint: 'Wear a fitted N95/FFP2 respirator outdoors and run HEPA filtration indoors.',
            city,
            aqiStandard,
            metricLabel: `NAQI ${naqi.aqi} (${naqi.categoryInfo.category})`,
            createdAt: nowIso,
            isRead: false,
            isSimulated,
            isModelEstimate: true,
          });
        }
      } else if (pm25 >= 120) {
        candidates.push({
          id: `${nowMs}-severe-pm25-${Math.random().toString(36).slice(2, 6)}`,
          dedupeKey: `${citySlug}:severe_aqi:india_naqi_pm25:${isSimulated ? 'sim' : 'model'}`,
          category: 'severe_aqi',
          severity: pm25 >= 250 ? 'critical' : 'warning',
          title: `${simPrefix}High Particulate Alert in ${city} (PM2.5: ${pm25} μg/m³)`,
          message: `Current PM2.5 is ${pm25} μg/m³ (24h Indian NAQI incomplete). ${sourceSuffix}`,
          actionHint: 'Limit outdoor exposure and wear a sealed N95 mask on busy roads.',
          city,
          aqiStandard,
          metricLabel: `PM2.5 ${pm25} μg/m³`,
          createdAt: nowIso,
          isRead: false,
          isSimulated,
          isModelEstimate: true,
        });
      }
    } else if (aqiStandard === 'us_epa') {
      const usAqi =
        typeof airQuality.current?.us_aqi === 'number' && Number.isFinite(airQuality.current.us_aqi)
          ? airQuality.current.us_aqi
          : null;
      const usBand = getUSEPAAQIBandInfo(usAqi);
      if (usAqi !== null && usBand && usAqi >= preferences.usAqiThreshold) {
        const isCritical = usAqi >= 201;
        candidates.push({
          id: `${nowMs}-severe-us-${Math.random().toString(36).slice(2, 6)}`,
          dedupeKey: `${citySlug}:severe_aqi:us_epa:${isSimulated ? 'sim' : 'model'}:${usBand.category}`,
          category: 'severe_aqi',
          severity: isCritical ? 'critical' : 'warning',
          title: `${simPrefix}US EPA AQI ${usBand.category} (${usAqi}) in ${city}`,
          message: `Modeled US EPA AQI is ${usAqi} (${usBand.category}), exceeding your ${preferences.usAqiThreshold} threshold. ${sourceSuffix}`,
          actionHint: 'Use N95 respiratory protection outdoors and keep indoor windows sealed.',
          city,
          aqiStandard,
          metricLabel: `US AQI ${usAqi}`,
          createdAt: nowIso,
          isRead: false,
          isSimulated,
          isModelEstimate: true,
        });
      }
    } else if (aqiStandard === 'eu_eaqi') {
      const euAqi =
        typeof airQuality.current?.european_aqi === 'number' && Number.isFinite(airQuality.current.european_aqi)
          ? airQuality.current.european_aqi
          : null;
      const euBand = getEuropeanAQIBandInfo(euAqi);
      if (euAqi !== null && euBand && euAqi >= preferences.euAqiThreshold) {
        const isCritical = euAqi >= 81;
        candidates.push({
          id: `${nowMs}-severe-eu-${Math.random().toString(36).slice(2, 6)}`,
          dedupeKey: `${citySlug}:severe_aqi:eu_eaqi:${isSimulated ? 'sim' : 'model'}:${euBand.category}`,
          category: 'severe_aqi',
          severity: isCritical ? 'critical' : 'warning',
          title: `${simPrefix}European EAQI ${euBand.category} (${euAqi}) in ${city}`,
          message: `Modeled European EAQI is ${euAqi} (${euBand.category}), exceeding your ${preferences.euAqiThreshold} threshold. ${sourceSuffix}`,
          actionHint: 'Reduce strenuous outdoor activity and prioritize indoor HEPA air cleaning.',
          city,
          aqiStandard,
          metricLabel: `EAQI ${euAqi}`,
          createdAt: nowIso,
          isRead: false,
          isSimulated,
          isModelEstimate: true,
        });
      }
    }
  }

  // 2. Personalized precaution alerts for vulnerable household members & commute/indoor risks
  if (preferences.vulnerablePrecautionsEnabled) {
    const vulnerableGroups: string[] = [];
    if (profile.hasChildren) vulnerableGroups.push('children/infants');
    if (profile.hasElderly) vulnerableGroups.push('seniors (60+)');
    if (profile.hasAsthmaOrRespiratory) vulnerableGroups.push('asthma/respiratory members');

    const isOpenCommute = ['two_wheeler', 'open_auto', 'walking_cycling'].includes(profile.commuteMode);
    const hasIndoorCombustion =
      profile.hasIncenseBurning || profile.hasIndoorSmoking || profile.cookingFuel === 'biomass_chulha';

    const shouldTrigger =
      (vulnerableGroups.length > 0 && pm25 > 60) || ((isOpenCommute || hasIndoorCombustion) && pm25 > 90);

    if (shouldTrigger) {
      const reasons: string[] = [];
      if (vulnerableGroups.length > 0) {
        reasons.push(`household includes ${vulnerableGroups.join(', ')}`);
      }
      if (isOpenCommute) {
        reasons.push(`open transit mode (${profile.commuteMode.replace(/_/g, ' ')})`);
      }
      if (hasIndoorCombustion) {
        reasons.push('declared indoor combustion/smoke sources');
      }

      const actionParts: string[] = [];
      if (vulnerableGroups.length > 0) {
        actionParts.push('Keep vulnerable members indoors in a HEPA-filtered room.');
      }
      if (isOpenCommute) {
        actionParts.push('Check N95/FFP2 nose-bridge seal before commuting.');
      }
      if (hasIndoorCombustion) {
        actionParts.push('Pause incense/indoor smoke and run kitchen exhaust.');
      }

      const tierKey = pm25 > 150 ? 'high' : 'elevated';
      candidates.push({
        id: `${nowMs}-vuln-${Math.random().toString(36).slice(2, 6)}`,
        dedupeKey: `${citySlug}:vulnerable_precaution:${tierKey}:${isSimulated ? 'sim' : 'model'}:${reasons.join('|')}`,
        category: 'vulnerable_precaution',
        severity: pm25 > 150 ? 'critical' : 'warning',
        title: `${simPrefix}Household Precaution Alert (${city})`,
        message: `At PM2.5 ${pm25} μg/m³, exposure precautions apply because ${reasons.join('; ')}. ${sourceSuffix}`,
        actionHint: actionParts.join(' '),
        city,
        aqiStandard,
        metricLabel: `PM2.5 ${pm25} μg/m³`,
        createdAt: nowIso,
        isRead: false,
        isSimulated,
        isModelEstimate: true,
      });
    }
  }

  // 3. Forecast-based worsening alert (next 12 upcoming hours)
  if (preferences.forecastWorseningEnabled) {
    const upcoming12 = getUpcomingForecastPoints(airQuality, nowMs, 12);
    if (upcoming12.length > 0) {
      let peak = upcoming12[0];
      for (const pt of upcoming12) {
        if (pt.pm25 > peak.pm25) peak = pt;
      }

      if (peak.pm25 >= 90 && peak.pm25 >= pm25 + 35 && peak.pm25 >= pm25 * 1.25) {
        const peakTimeLabel = formatHourLabel(peak.time, peak.index);
        candidates.push({
          id: `${nowMs}-worsen-${Math.random().toString(36).slice(2, 6)}`,
          dedupeKey: `${citySlug}:forecast_worsening:${isSimulated ? 'sim' : 'model'}:${peakTimeLabel}`,
          category: 'forecast_worsening',
          severity: peak.pm25 >= 200 ? 'critical' : 'warning',
          title: `${simPrefix}Smog Expected to Worsen Around ${peakTimeLabel}`,
          message: `Forecast PM2.5 in ${city} rises from ${pm25} to ~${peak.pm25.toFixed(0)} μg/m³ around ${peakTimeLabel}. ${sourceSuffix}`,
          actionHint: 'Seal exterior windows before peak hours and pre-run bedroom HEPA filtration.',
          city,
          aqiStandard,
          metricLabel: `Peak ~${peak.pm25.toFixed(0)} μg/m³`,
          createdAt: nowIso,
          isRead: false,
          isSimulated,
          isModelEstimate: true,
        });
      }
    }
  }

  // 4. Lower-pollution outdoor window reminder (non-urgent; suppressed during quiet hours)
  if (preferences.lowerPollutionWindowEnabled && !isWithinQuietHours(now, preferences)) {
    const upcoming18 = getUpcomingForecastPoints(airQuality, nowMs, 18);
    if (upcoming18.length > 0 && pm25 > 60) {
      let lowest = upcoming18[0];
      for (const pt of upcoming18) {
        if (pt.pm25 < lowest.pm25) lowest = pt;
      }

      if (lowest.pm25 < 150 && lowest.pm25 <= pm25 - 20 && lowest.pm25 <= pm25 * 0.85) {
        const winLabel = formatHourLabel(lowest.time, lowest.index);
        const guidelineNote =
          lowest.pm25 > 15
            ? 'Still above the WHO 24-hr guideline (15 μg/m³) — wear an N95 near traffic.'
            : 'Near WHO 24-hr guideline; avoid congested roadways.';
        candidates.push({
          id: `${nowMs}-window-${Math.random().toString(36).slice(2, 6)}`,
          dedupeKey: `${citySlug}:clean_window:${isSimulated ? 'sim' : 'model'}:${winLabel}`,
          category: 'clean_window',
          severity: 'info',
          title: `${simPrefix}Lower-PM2.5 Window Expected Around ${winLabel}`,
          message: `Forecast PM2.5 in ${city} dips from ${pm25} to ~${lowest.pm25.toFixed(
            0
          )} μg/m³ around ${winLabel}. ${guidelineNote} ${sourceSuffix}`,
          actionHint: 'Schedule essential errands or brief midday airing during this lower-PM2.5 window.',
          city,
          aqiStandard,
          metricLabel: `Dip ~${lowest.pm25.toFixed(0)} μg/m³`,
          createdAt: nowIso,
          isRead: false,
          isSimulated,
          isModelEstimate: true,
        });
      }
    }
  }

  // Apply deduplication and cooldown window
  const cooldownMs = preferences.cooldownMinutes * 60 * 1000;
  const updatedCooldowns = { ...cooldowns };
  const newAlerts: PollutionAlert[] = [];

  for (const candidate of candidates) {
    const lastFiredMs = updatedCooldowns[candidate.dedupeKey];
    const inCooldown = typeof lastFiredMs === 'number' && Number.isFinite(lastFiredMs) && nowMs - lastFiredMs < cooldownMs;
    const hasUnreadDuplicate = existingAlerts.some(
      (existing) => existing.dedupeKey === candidate.dedupeKey && !existing.isRead
    );

    if (inCooldown || hasUnreadDuplicate) {
      continue;
    }

    updatedCooldowns[candidate.dedupeKey] = nowMs;
    newAlerts.push(candidate);
  }

  const alerts = [...newAlerts, ...existingAlerts].slice(0, MAX_ALERTS_RETAINED);
  const quietNow = isWithinQuietHours(now, preferences);
  const browserCandidates =
    preferences.browserNotificationsEnabled && !quietNow
      ? newAlerts.filter((alert) => !alert.isSimulated)
      : [];

  return {
    alerts,
    newAlerts,
    browserCandidates,
    updatedCooldowns,
  };
}

export function markAlertRead(alerts: PollutionAlert[], id: string): PollutionAlert[] {
  return alerts.map((a) => (a.id === id ? { ...a, isRead: true } : a));
}

export function markAllAlertsRead(alerts: PollutionAlert[]): PollutionAlert[] {
  return alerts.map((a) => (a.isRead ? a : { ...a, isRead: true }));
}

export function dismissAlert(alerts: PollutionAlert[], id: string): PollutionAlert[] {
  return alerts.filter((a) => a.id !== id);
}

export function clearAllAlerts(): PollutionAlert[] {
  return [];
}

export function purgeSimulatedAlerts(
  alerts: PollutionAlert[],
  cooldowns: Record<string, number>
): { alerts: PollutionAlert[]; cooldowns: Record<string, number> } {
  const cleanedAlerts = (Array.isArray(alerts) ? alerts : []).filter((a) => !a.isSimulated);
  const cleanedCooldowns: Record<string, number> = {};
  for (const [key, ts] of Object.entries(cooldowns || {})) {
    if (key.includes(':sim:') || key.endsWith(':sim')) continue;
    cleanedCooldowns[key] = ts;
  }
  return { alerts: cleanedAlerts, cooldowns: cleanedCooldowns };
}

export function getBrowserNotificationPermission(notifApi?: typeof Notification): BrowserNotificationPermission {
  const api = notifApi ?? (typeof Notification !== 'undefined' ? Notification : undefined);
  if (!api) return 'unsupported';
  if (api.permission === 'granted' || api.permission === 'denied' || api.permission === 'default') {
    return api.permission;
  }
  return 'unsupported';
}

export async function requestBrowserNotificationPermission(
  notifApi?: typeof Notification
): Promise<BrowserNotificationPermission> {
  const api = notifApi ?? (typeof Notification !== 'undefined' ? Notification : undefined);
  if (!api || typeof api.requestPermission !== 'function') {
    return 'unsupported';
  }
  try {
    const result = await api.requestPermission();
    return result === 'granted' || result === 'denied' || result === 'default' ? result : 'unsupported';
  } catch {
    return getBrowserNotificationPermission(api);
  }
}

export function deliverBrowserNotifications(
  alerts: PollutionAlert[],
  prefs: AlertPreferences,
  now: Date = new Date(),
  notifCtor?: typeof Notification
): number {
  if (!prefs.enabled || !prefs.browserNotificationsEnabled) return 0;
  if (isWithinQuietHours(now, prefs)) return 0;

  const Ctor = notifCtor ?? (typeof Notification !== 'undefined' ? Notification : undefined);
  if (!Ctor || Ctor.permission !== 'granted') return 0;

  let delivered = 0;
  for (const alert of alerts) {
    if (alert.isSimulated) continue;
    try {
      new Ctor(alert.title, {
        body: `${alert.message} ${alert.actionHint}`.trim(),
        icon: '/icons/icon-192.png',
        tag: alert.dedupeKey,
      });
      delivered += 1;
    } catch {
      // Ignore browser notification construction errors
    }
  }
  return delivered;
}
