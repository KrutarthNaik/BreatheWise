import { DEFAULT_HOUSEHOLD_PROFILE, HouseholdProfile } from '../types/profile';
import { DailyPollutionObservation, ImpactActionLog, ImpactCategory, ImpactSummary } from '../types/impact';
import { AirQualityData, AQIStandardId } from '../types/airQuality';
import {
  AlertCategory,
  AlertPreferences,
  AlertSeverity,
  DEFAULT_ALERT_PREFERENCES,
  PollutionAlert,
} from '../types/alerts';

const PROFILE_KEY = 'breathewise_household_profile';
const PROFILE_CONFIRMED_KEY = 'bw_profile_confirmed_v1';
const IMPACT_LOGS_KEY = 'breathewise_impact_logs';
const IMPACT_COMPLETED_KEY = 'breathewise_impact_completed';
const GUIDE_ACKNOWLEDGED_KEY = 'bw_guide_acknowledged';
const AQI_STANDARD_KEY = 'bw_aqi_standard';
const ALERT_PREFS_KEY = 'bw_alert_preferences_v1';
const RECENT_ALERTS_KEY = 'bw_recent_alerts_v1';
const ALERT_COOLDOWNS_KEY = 'bw_alert_cooldowns_v1';
const MAX_STORED_ALERTS = 30;
const MAX_IMPACT_LOGS = 200;
const COOLDOWN_RETENTION_MS = 48 * 60 * 60 * 1000;
const TIME_HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const DAILY_AQ_HISTORY_KEY = 'bw_daily_aq_history_v1';
export const WEEKLY_HISTORY_RETENTION_DAYS = 30;
export const LANGUAGE_STORAGE_KEY = 'bw_language_v1';

export type StoredLanguage = 'en' | 'hi' | 'mr';

export function formatLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const HOME_TYPES = new Set<HouseholdProfile['homeType']>([
  'apartment',
  'independent_house',
  'floor_builder',
]);
const COMMUTE_MODES = new Set<HouseholdProfile['commuteMode']>([
  'two_wheeler',
  'walking_cycling',
  'open_auto',
  'metro_bus',
  'car_cab',
  'wfh',
]);
const COMMUTE_TIMINGS = new Set<HouseholdProfile['commuteTiming']>([
  'early_morning',
  'morning',
  'midday',
  'evening',
  'night',
  'flexible',
]);
const COOKING_FUELS = new Set<HouseholdProfile['cookingFuel']>([
  'lpg',
  'induction',
  'biomass_chulha',
  'kerosene',
]);
const VENTILATION_HABITS = new Set<HouseholdProfile['ventilationHabit']>([
  'windows_open_always',
  'windows_morning',
  'windows_afternoon',
  'windows_closed',
]);

function getRoutineCompletedKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `bw_routine_completed_${year}-${month}-${day}`;
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val));
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, Math.round(val)));
}

function asBoolean(val: unknown, fallback: boolean): boolean {
  return typeof val === 'boolean' ? val : fallback;
}

function asEnum<T extends string>(val: unknown, allowed: Set<T>, fallback: T): T {
  return typeof val === 'string' && allowed.has(val as T) ? (val as T) : fallback;
}

export function sanitizeHouseholdProfile(raw: unknown): HouseholdProfile {
  const src = isPlainObject(raw) ? raw : {};
  const d = DEFAULT_HOUSEHOLD_PROFILE;

  const latitude =
    typeof src.latitude === 'number' && Number.isFinite(src.latitude) && src.latitude >= -90 && src.latitude <= 90
      ? src.latitude
      : d.latitude;
  const longitude =
    typeof src.longitude === 'number' &&
    Number.isFinite(src.longitude) &&
    src.longitude >= -180 &&
    src.longitude <= 180
      ? src.longitude
      : d.longitude;

  const hasAirPurifier = asBoolean(src.hasAirPurifier, d.hasAirPurifier);
  const rawPurifierCount = clampInt(src.purifierCount, 0, 20, d.purifierCount);
  const purifierCount = hasAirPurifier ? Math.max(1, rawPurifierCount) : rawPurifierCount;

  const roomSizeSqft =
    typeof src.roomSizeSqft === 'number' &&
    Number.isFinite(src.roomSizeSqft) &&
    src.roomSizeSqft >= 50 &&
    src.roomSizeSqft <= 10000
      ? Math.round(src.roomSizeSqft)
      : undefined;

  return {
    cityName: typeof src.cityName === 'string' && src.cityName.trim() ? src.cityName.trim() : d.cityName,
    latitude,
    longitude,
    homeType: asEnum(src.homeType, HOME_TYPES, d.homeType),
    adults: clampInt(src.adults, 1, 20, d.adults),
    hasChildren: asBoolean(src.hasChildren, d.hasChildren),
    hasElderly: asBoolean(src.hasElderly, d.hasElderly),
    hasAsthmaOrRespiratory: asBoolean(src.hasAsthmaOrRespiratory, d.hasAsthmaOrRespiratory),
    hasPets: asBoolean(src.hasPets, d.hasPets),
    commuteMode: asEnum(src.commuteMode, COMMUTE_MODES, d.commuteMode),
    commuteDurationMinutes: clampInt(src.commuteDurationMinutes, 0, 240, d.commuteDurationMinutes),
    commuteTiming: asEnum(src.commuteTiming, COMMUTE_TIMINGS, d.commuteTiming),
    preferredDepartureTime:
      typeof src.preferredDepartureTime === 'string' && TIME_HHMM_RE.test(src.preferredDepartureTime.trim())
        ? src.preferredDepartureTime.trim()
        : undefined,
    cookingFuel: asEnum(src.cookingFuel, COOKING_FUELS, d.cookingFuel),
    hasKitchenExhaust: asBoolean(src.hasKitchenExhaust, d.hasKitchenExhaust),
    ventilationHabit: asEnum(src.ventilationHabit, VENTILATION_HABITS, d.ventilationHabit),
    hasAirPurifier,
    purifierCount,
    hasHEPAFilter: asBoolean(src.hasHEPAFilter, d.hasHEPAFilter),
    hasN95Masks: asBoolean(src.hasN95Masks, d.hasN95Masks),
    roomSizeSqft,
    hasIncenseBurning: asBoolean(src.hasIncenseBurning, d.hasIncenseBurning),
    hasIndoorSmoking: asBoolean(src.hasIndoorSmoking, d.hasIndoorSmoking),
    indoorSmokeSources:
      typeof src.indoorSmokeSources === 'string' && src.indoorSmokeSources.trim()
        ? src.indoorSmokeSources.trim()
        : undefined,
    notes: typeof src.notes === 'string' && src.notes.trim() ? src.notes.trim() : undefined,
  };
}

export function getStoredProfile(): HouseholdProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return DEFAULT_HOUSEHOLD_PROFILE;
    return sanitizeHouseholdProfile(JSON.parse(raw));
  } catch (e) {
    console.error('Error reading profile from localStorage', e);
    return DEFAULT_HOUSEHOLD_PROFILE;
  }
}

export function markProfileConfirmed(): void {
  try {
    localStorage.setItem(PROFILE_CONFIRMED_KEY, 'true');
  } catch (e) {
    console.error('Error saving profile confirmation state', e);
  }
}

export function getIsProfileConfirmed(): boolean {
  try {
    if (localStorage.getItem(PROFILE_CONFIRMED_KEY) === 'true') {
      return true;
    }
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return false;
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return false;
    const sanitized = sanitizeHouseholdProfile(parsed);
    const d = DEFAULT_HOUSEHOLD_PROFILE;
    const keysToCompare: Array<keyof HouseholdProfile> = [
      'hasAirPurifier',
      'hasHEPAFilter',
      'hasN95Masks',
      'hasKitchenExhaust',
      'cookingFuel',
      'ventilationHabit',
      'hasIncenseBurning',
      'hasIndoorSmoking',
      'roomSizeSqft',
      'preferredDepartureTime',
      'commuteMode',
      'commuteDurationMinutes',
    ];
    return keysToCompare.some((k) => sanitized[k] !== d[k]);
  } catch {
    return false;
  }
}

export function saveStoredProfile(profile: HouseholdProfile): void {
  try {
    const sanitized = sanitizeHouseholdProfile(profile);
    localStorage.setItem(PROFILE_KEY, JSON.stringify(sanitized));
  } catch (e) {
    console.error('Error saving profile to localStorage', e);
  }
}

function getCompletedIds(): Record<string, string> {
  try {
    const raw = localStorage.getItem(IMPACT_COMPLETED_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return {};
    const valid: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.trim()) {
        valid[k] = v;
      }
    }
    return valid;
  } catch {
    return {};
  }
}

function saveCompletedIds(map: Record<string, string>): void {
  try {
    localStorage.setItem(IMPACT_COMPLETED_KEY, JSON.stringify(map));
  } catch (e) {
    console.error('Error saving completed impact IDs', e);
  }
}

type RawLog = Omit<ImpactActionLog, 'isCompleted' | 'completedAt'>;

function sanitizeRawLog(item: unknown, idx: number): RawLog | null {
  if (!isPlainObject(item)) return null;
  const title = typeof item.title === 'string' ? item.title.trim() : '';
  if (!title) return null;

  const category: ImpactCategory =
    item.category === 'community_emission_reduction'
      ? 'community_emission_reduction'
      : 'personal_exposure_reduction';

  return {
    id: typeof item.id === 'string' && item.id.trim() ? item.id : `restored-${idx}`,
    timestamp: typeof item.timestamp === 'string' && item.timestamp.trim() ? item.timestamp : 'Recent',
    recordedDateKey:
      typeof item.recordedDateKey === 'string' && DATE_KEY_RE.test(item.recordedDateKey)
        ? item.recordedDateKey
        : undefined,
    createdAtIso:
      typeof item.createdAtIso === 'string' && !Number.isNaN(Date.parse(item.createdAtIso))
        ? item.createdAtIso
        : undefined,
    category,
    title,
    description: typeof item.description === 'string' ? item.description : '',
    estimatedMetric: typeof item.estimatedMetric === 'string' ? item.estimatedMetric : '',
    badge:
      typeof item.badge === 'string' && item.badge.trim()
        ? item.badge
        : category === 'personal_exposure_reduction'
        ? 'Personal Shield'
        : 'Emission Reduction',
    impactType: item.impactType === 'calculated' ? 'calculated' : 'qualitative',
    assumption: typeof item.assumption === 'string' && item.assumption.trim() ? item.assumption : undefined,
  };
}

function hydrateCompletionState(logs: RawLog[]): ImpactActionLog[] {
  const completed = getCompletedIds();
  return logs.map((log) => ({
    ...log,
    impactType: log.impactType ?? 'qualitative',
    assumption: log.assumption,
    isCompleted: !!completed[log.id],
    completedAt: completed[log.id] || undefined,
  }));
}

export function getStoredImpactLogs(): ImpactActionLog[] {
  try {
    const raw = localStorage.getItem(IMPACT_LOGS_KEY);
    if (!raw) {
      // Seed with sample initial records so the user understands the distinct categories immediately
      const initialLogs: RawLog[] = [
        {
          id: 'seed-1',
          timestamp: new Date(Date.now() - 3600000 * 4).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          category: 'personal_exposure_reduction',
          title: 'Wore N95 Respirator on Metro Commute',
          description: 'Protected respiratory tract from severe outdoor particulate spike during morning rush hour.',
          estimatedMetric: '~95% PM2.5 inhaled dose reduced during outdoor exposure',
          badge: 'Personal Shield',
          impactType: 'qualitative',
          assumption: 'NIOSH 42 CFR Part 84 — N95 filters ≥95% of airborne particles ≥0.3 μm when properly fitted.',
        },
        {
          id: 'seed-2',
          timestamp: new Date(Date.now() - 3600000 * 12).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          category: 'personal_exposure_reduction',
          title: "Ran HEPA Air Purifier in Children's Room",
          description: 'Maintained bedroom particulate concentration below 25 μg/m³ overnight.',
          estimatedMetric: '~8 hours of filtered air sanctuary for children',
          badge: 'Personal Shield',
          impactType: 'qualitative',
          assumption:
            'H13 HEPA filters 99.97% of particles ≥0.3 μm. Actual IAQ improvement depends on room sealing and purifier CADR vs. room volume.',
        },
        {
          id: 'seed-3',
          timestamp: new Date(Date.now() - 3600000 * 24).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          category: 'community_emission_reduction',
          title: 'Used Electric Metro Instead of Solo Car Drive',
          description: 'Avoided direct localized vehicular tailpipe particulate emissions.',
          estimatedMetric: 'Avoided direct tailpipe PM2.5 and NOx for one commute trip',
          badge: 'Emission Reduction',
          impactType: 'qualitative',
          assumption:
            'Metro grid electricity mix is lower in direct PM2.5 tailpipe emissions than a petrol vehicle. Actual CO₂ per km varies by grid carbon intensity.',
        },
      ];
      localStorage.setItem(IMPACT_LOGS_KEY, JSON.stringify(initialLogs));
      return hydrateCompletionState(initialLogs);
    }

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    const sanitized = parsed
      .map((item, idx) => sanitizeRawLog(item, idx))
      .filter((item): item is RawLog => item !== null);
    return hydrateCompletionState(sanitized);
  } catch (e) {
    console.error('Error reading impact logs from localStorage', e);
    return [];
  }
}

export function addImpactLog(
  action: Omit<ImpactActionLog, 'id' | 'timestamp' | 'isCompleted' | 'completedAt'>
): ImpactActionLog[] {
  try {
    const existing = getStoredImpactLogs();
    const now = new Date();
    const newRaw: RawLog = {
      ...action,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      recordedDateKey: action.recordedDateKey && DATE_KEY_RE.test(action.recordedDateKey)
        ? action.recordedDateKey
        : formatLocalDateKey(now),
      createdAtIso: action.createdAtIso && !Number.isNaN(Date.parse(action.createdAtIso))
        ? action.createdAtIso
        : now.toISOString(),
    };
    const rawExisting: RawLog[] = existing.map(({ isCompleted: _ic, completedAt: _ca, ...rest }) => rest);
    const updated = [newRaw, ...rawExisting].slice(0, MAX_IMPACT_LOGS);
    localStorage.setItem(IMPACT_LOGS_KEY, JSON.stringify(updated));
    return hydrateCompletionState(updated);
  } catch (e) {
    console.error('Error saving impact log to localStorage', e);
    return getStoredImpactLogs();
  }
}

export function toggleImpactLogCompleted(id: string): ImpactActionLog[] {
  const completed = getCompletedIds();
  if (completed[id]) {
    delete completed[id];
  } else {
    completed[id] = new Date().toISOString();
  }
  saveCompletedIds(completed);
  return getStoredImpactLogs();
}

export function clearImpactLogs(): void {
  try {
    localStorage.setItem(IMPACT_LOGS_KEY, JSON.stringify([]));
    localStorage.removeItem(IMPACT_COMPLETED_KEY);
  } catch (e) {
    console.error('Error clearing impact logs', e);
  }
}

export function computeImpactSummary(logs: ImpactActionLog[]): ImpactSummary {
  let exposureCount = 0;
  let emissionCount = 0;
  let n95Hours = 0;
  let purifierHours = 0;
  let activeTransit = 0;
  let completedCount = 0;

  if (!Array.isArray(logs)) {
    return {
      exposureAvoidedEvents: 0,
      emissionsAvoidedEvents: 0,
      n95HoursLogged: 0,
      purifierHoursLogged: 0,
      activeTransitTrips: 0,
      completedCount: 0,
    };
  }

  logs.forEach((log) => {
    if (!log || typeof log !== 'object') return;
    const titleLower = typeof log.title === 'string' ? log.title.toLowerCase() : '';
    if (log.isCompleted) completedCount++;
    if (log.category === 'personal_exposure_reduction') {
      exposureCount++;
      if (titleLower.includes('n95') || titleLower.includes('mask')) {
        n95Hours += 2;
      }
      if (titleLower.includes('purifier') || titleLower.includes('hepa')) {
        purifierHours += 8;
      }
    } else if (log.category === 'community_emission_reduction') {
      emissionCount++;
      if (
        titleLower.includes('metro') ||
        titleLower.includes('transit') ||
        titleLower.includes('carpool')
      ) {
        activeTransit++;
      }
    }
  });

  return {
    exposureAvoidedEvents: exposureCount,
    emissionsAvoidedEvents: emissionCount,
    n95HoursLogged: n95Hours,
    purifierHoursLogged: purifierHours,
    activeTransitTrips: activeTransit,
    completedCount,
  };
}

function readBooleanMap(key: string): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return {};
    const result: Record<string, boolean> = {};
    for (const [entryKey, value] of Object.entries(parsed)) {
      if (typeof value === 'boolean') {
        result[entryKey] = value;
      }
    }
    return result;
  } catch {
    return {};
  }
}

// --- Routine daily completion (per local calendar day key) ---
export function getRoutineCompleted(): Record<string, boolean> {
  return readBooleanMap(getRoutineCompletedKey());
}

export function getRoutineCompletedForDate(dateKey: string): Record<string, boolean> {
  if (!DATE_KEY_RE.test(dateKey)) return {};
  return readBooleanMap(`bw_routine_completed_${dateKey}`);
}

export function toggleRoutineItem(key: string): Record<string, boolean> {
  const current = getRoutineCompleted();
  current[key] = !current[key];
  try {
    localStorage.setItem(getRoutineCompletedKey(), JSON.stringify(current));
  } catch (e) {
    console.error('Error saving routine completion', e);
  }
  return current;
}

// --- Daily Air Quality Observation History (bounded local retention, real/live only) ---
function getRetentionCutoffDateKey(referenceDate: Date = new Date()): string {
  const cutoff = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate() - (WEEKLY_HISTORY_RETENTION_DAYS - 1)
  );
  return formatLocalDateKey(cutoff);
}

function sanitizeDailyObservation(item: unknown): DailyPollutionObservation | null {
  if (!isPlainObject(item)) return null;
  if (typeof item.dateKey !== 'string' || !DATE_KEY_RE.test(item.dateKey)) return null;
  if (typeof item.city !== 'string' || !item.city.trim()) return null;
  if (typeof item.source !== 'string' || !item.source.trim()) return null;
  if (item.source.toLowerCase().includes('simulation') || item.source.toLowerCase().includes('demo')) {
    return null;
  }

  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const lat = num(item.latitude);
  const lon = num(item.longitude);
  const latestPm25 = num(item.latestPm25);
  const minPm25 = num(item.minPm25);
  const maxPm25 = num(item.maxPm25);
  const meanPm25 = num(item.meanPm25);
  const sampleCount = num(item.sampleCount);

  if (
    lat === null ||
    lon === null ||
    latestPm25 === null ||
    latestPm25 < 0 ||
    minPm25 === null ||
    minPm25 < 0 ||
    maxPm25 === null ||
    maxPm25 < 0 ||
    meanPm25 === null ||
    meanPm25 < 0 ||
    sampleCount === null ||
    sampleCount < 1
  ) {
    return null;
  }

  const latestPm10Raw = num(item.latestPm10);
  const firstObservedAt =
    typeof item.firstObservedAt === 'string' && !Number.isNaN(Date.parse(item.firstObservedAt))
      ? item.firstObservedAt
      : new Date().toISOString();
  const lastObservedAt =
    typeof item.lastObservedAt === 'string' && !Number.isNaN(Date.parse(item.lastObservedAt))
      ? item.lastObservedAt
      : firstObservedAt;

  return {
    dateKey: item.dateKey,
    city: item.city.trim(),
    latitude: lat,
    longitude: lon,
    sampleCount: Math.round(sampleCount),
    latestPm25: Math.round(latestPm25 * 10) / 10,
    minPm25: Math.round(minPm25 * 10) / 10,
    maxPm25: Math.round(maxPm25 * 10) / 10,
    meanPm25: Math.round(meanPm25 * 10) / 10,
    latestPm10: latestPm10Raw !== null && latestPm10Raw >= 0 ? Math.round(latestPm10Raw * 10) / 10 : null,
    firstObservedAt,
    lastObservedAt,
    source: item.source.trim(),
    isModelEstimate: true,
  };
}

function pruneOldDatedChecklistKeys(cutoffKey: string): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k) keys.push(k);
    }
    for (const k of keys) {
      const match = k.match(/^bw_(?:routine|family_plan)_completed_(\d{4}-\d{2}-\d{2})$/);
      if (match && match[1] < cutoffKey) {
        localStorage.removeItem(k);
      }
    }
  } catch {
    // Ignore storage iteration issues
  }
}

export function getStoredDailyObservations(referenceDate: Date = new Date()): DailyPollutionObservation[] {
  try {
    const raw = localStorage.getItem(DAILY_AQ_HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cutoffKey = getRetentionCutoffDateKey(referenceDate);

    const byDate = new Map<string, DailyPollutionObservation>();
    for (const item of parsed) {
      const clean = sanitizeDailyObservation(item);
      if (!clean || clean.dateKey < cutoffKey) continue;
      byDate.set(clean.dateKey, clean);
    }

    return Array.from(byDate.values())
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
      .slice(-WEEKLY_HISTORY_RETENTION_DAYS);
  } catch {
    return [];
  }
}

export function recordDailyPollutionObservation(
  data: AirQualityData | null | undefined,
  options?: { now?: Date }
): DailyPollutionObservation[] {
  const refNow =
    options?.now ??
    (data && typeof data.fetchedAtMs === 'number' && Number.isFinite(data.fetchedAtMs)
      ? new Date(data.fetchedAtMs)
      : new Date());
  const existing = getStoredDailyObservations(refNow);

  if (!data || data.isFallback === true || data.isStale === true) {
    return existing;
  }

  const sourceStr = typeof data.source === 'string' ? data.source.trim() : '';
  if (!sourceStr || sourceStr.toLowerCase().includes('simulation') || sourceStr.toLowerCase().includes('demo')) {
    return existing;
  }

  const pm25 = data.current?.pm2_5;
  if (typeof pm25 !== 'number' || !Number.isFinite(pm25) || pm25 < 0) {
    return existing;
  }

  const roundedPm25 = Math.round(pm25 * 10) / 10;
  const rawPm10 = data.current?.pm10;
  const roundedPm10 =
    typeof rawPm10 === 'number' && Number.isFinite(rawPm10) && rawPm10 >= 0
      ? Math.round(rawPm10 * 10) / 10
      : null;

  const dateKey = formatLocalDateKey(refNow);
  const obsIso = refNow.toISOString();
  const city = typeof data.city === 'string' && data.city.trim() ? data.city.trim() : 'Delhi';
  const lat = typeof data.latitude === 'number' && Number.isFinite(data.latitude) ? data.latitude : 28.6139;
  const lon = typeof data.longitude === 'number' && Number.isFinite(data.longitude) ? data.longitude : 77.209;

  const byDate = new Map(existing.map((o) => [o.dateKey, o]));
  const prev = byDate.get(dateKey);

  if (prev) {
    const nextCount = prev.sampleCount + 1;
    const nextMean = Math.round(((prev.meanPm25 * prev.sampleCount + roundedPm25) / nextCount) * 10) / 10;
    byDate.set(dateKey, {
      ...prev,
      city,
      latitude: lat,
      longitude: lon,
      sampleCount: nextCount,
      latestPm25: roundedPm25,
      minPm25: Math.min(prev.minPm25, roundedPm25),
      maxPm25: Math.max(prev.maxPm25, roundedPm25),
      meanPm25: nextMean,
      latestPm10: roundedPm10 ?? prev.latestPm10,
      lastObservedAt: obsIso,
      source: sourceStr,
    });
  } else {
    byDate.set(dateKey, {
      dateKey,
      city,
      latitude: lat,
      longitude: lon,
      sampleCount: 1,
      latestPm25: roundedPm25,
      minPm25: roundedPm25,
      maxPm25: roundedPm25,
      meanPm25: roundedPm25,
      latestPm10: roundedPm10,
      firstObservedAt: obsIso,
      lastObservedAt: obsIso,
      source: sourceStr,
      isModelEstimate: true,
    });
  }

  const cutoffKey = getRetentionCutoffDateKey(refNow);
  const pruned = Array.from(byDate.values())
    .filter((o) => o.dateKey >= cutoffKey)
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    .slice(-WEEKLY_HISTORY_RETENTION_DAYS);

  try {
    localStorage.setItem(DAILY_AQ_HISTORY_KEY, JSON.stringify(pruned));
    pruneOldDatedChecklistKeys(cutoffKey);
  } catch (e) {
    console.error('Error saving daily pollution observations', e);
  }

  return pruned;
}

export function clearWeeklyCleanAirHistory(options?: { includeImpactLogs?: boolean }): void {
  try {
    localStorage.removeItem(DAILY_AQ_HISTORY_KEY);
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k) keys.push(k);
    }
    for (const k of keys) {
      if (k.startsWith('bw_routine_completed_') || k.startsWith('bw_family_plan_completed_')) {
        localStorage.removeItem(k);
      }
    }
    if (options?.includeImpactLogs) {
      clearImpactLogs();
    }
  } catch (e) {
    console.error('Error clearing weekly clean-air history', e);
  }
}

// --- Family protection plan daily completion (per local calendar day key) ---
export function getFamilyPlanCompletedKey(dateOverride?: string): string {
  if (typeof dateOverride === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateOverride)) {
    return `bw_family_plan_completed_${dateOverride}`;
  }
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `bw_family_plan_completed_${year}-${month}-${day}`;
}

export function getFamilyPlanCompleted(dateOverride?: string): Record<string, boolean> {
  return readBooleanMap(getFamilyPlanCompletedKey(dateOverride));
}

export function toggleFamilyPlanItem(itemKey: string, dateOverride?: string): Record<string, boolean> {
  const storageKey = getFamilyPlanCompletedKey(dateOverride);
  const current = getFamilyPlanCompleted(dateOverride);
  if (current[itemKey]) {
    delete current[itemKey];
  } else {
    current[itemKey] = true;
  }
  try {
    localStorage.setItem(storageKey, JSON.stringify(current));
  } catch (e) {
    console.error('Error saving family protection plan completion', e);
  }
  return current;
}

// --- Guide acknowledgements ---
export function getGuideAcknowledged(): Record<string, boolean> {
  return readBooleanMap(GUIDE_ACKNOWLEDGED_KEY);
}

export function toggleGuideAcknowledged(id: string): Record<string, boolean> {
  const current = getGuideAcknowledged();
  current[id] = !current[id];
  try {
    localStorage.setItem(GUIDE_ACKNOWLEDGED_KEY, JSON.stringify(current));
  } catch (e) {
    console.error('Error saving guide acknowledgement', e);
  }
  return current;
}

// --- Preferred AQI Standard ---
export function getStoredAQIStandard(): AQIStandardId {
  try {
    const raw = localStorage.getItem(AQI_STANDARD_KEY);
    if (raw === 'india_naqi' || raw === 'us_epa' || raw === 'eu_eaqi') {
      return raw;
    }
    return 'india_naqi';
  } catch {
    return 'india_naqi';
  }
}

export function saveStoredAQIStandard(standard: AQIStandardId): void {
  try {
    localStorage.setItem(AQI_STANDARD_KEY, standard);
  } catch (e) {
    console.error('Error saving AQI standard preference', e);
  }
}

// --- Pollution Alert Preferences, Recent Alerts & Cooldowns ---
const ALERT_CATEGORIES = new Set<AlertCategory>([
  'severe_aqi',
  'vulnerable_precaution',
  'forecast_worsening',
  'clean_window',
]);
const ALERT_SEVERITIES = new Set<AlertSeverity>(['critical', 'warning', 'info']);

function asTimeString(val: unknown, fallback: string): string {
  return typeof val === 'string' && TIME_HHMM_RE.test(val) ? val : fallback;
}

export function sanitizeAlertPreferences(raw: unknown): AlertPreferences {
  const src = isPlainObject(raw) ? raw : {};
  const d = DEFAULT_ALERT_PREFERENCES;

  return {
    enabled: asBoolean(src.enabled, d.enabled),
    severeAqiEnabled: asBoolean(src.severeAqiEnabled, d.severeAqiEnabled),
    vulnerablePrecautionsEnabled: asBoolean(src.vulnerablePrecautionsEnabled, d.vulnerablePrecautionsEnabled),
    forecastWorseningEnabled: asBoolean(src.forecastWorseningEnabled, d.forecastWorseningEnabled),
    lowerPollutionWindowEnabled: asBoolean(src.lowerPollutionWindowEnabled, d.lowerPollutionWindowEnabled),
    indianAqiThreshold: clampInt(src.indianAqiThreshold, 51, 401, d.indianAqiThreshold),
    usAqiThreshold: clampInt(src.usAqiThreshold, 51, 301, d.usAqiThreshold),
    euAqiThreshold: clampInt(src.euAqiThreshold, 21, 100, d.euAqiThreshold),
    cooldownMinutes: clampInt(src.cooldownMinutes, 15, 1440, d.cooldownMinutes),
    quietHoursEnabled: asBoolean(src.quietHoursEnabled, d.quietHoursEnabled),
    quietHoursStart: asTimeString(src.quietHoursStart, d.quietHoursStart),
    quietHoursEnd: asTimeString(src.quietHoursEnd, d.quietHoursEnd),
    browserNotificationsEnabled: asBoolean(src.browserNotificationsEnabled, d.browserNotificationsEnabled),
  };
}

export function getStoredAlertPreferences(): AlertPreferences {
  try {
    const raw = localStorage.getItem(ALERT_PREFS_KEY);
    if (!raw) return DEFAULT_ALERT_PREFERENCES;
    return sanitizeAlertPreferences(JSON.parse(raw));
  } catch {
    return DEFAULT_ALERT_PREFERENCES;
  }
}

export function saveStoredAlertPreferences(prefs: AlertPreferences): void {
  try {
    localStorage.setItem(ALERT_PREFS_KEY, JSON.stringify(sanitizeAlertPreferences(prefs)));
  } catch (e) {
    console.error('Error saving alert preferences', e);
  }
}

function sanitizeAlertItem(item: unknown): PollutionAlert | null {
  if (!isPlainObject(item)) return null;
  if (
    typeof item.id !== 'string' ||
    !item.id.trim() ||
    typeof item.dedupeKey !== 'string' ||
    !item.dedupeKey.trim() ||
    typeof item.title !== 'string' ||
    !item.title.trim() ||
    typeof item.message !== 'string'
  ) {
    return null;
  }
  const category = asEnum(item.category, ALERT_CATEGORIES, 'severe_aqi');
  const severity = asEnum(item.severity, ALERT_SEVERITIES, 'warning');
  const aqiStandard: AQIStandardId =
    item.aqiStandard === 'us_epa' || item.aqiStandard === 'eu_eaqi' ? item.aqiStandard : 'india_naqi';

  return {
    id: item.id,
    dedupeKey: item.dedupeKey,
    category,
    severity,
    title: item.title,
    message: item.message,
    actionHint: typeof item.actionHint === 'string' ? item.actionHint : '',
    city: typeof item.city === 'string' && item.city.trim() ? item.city : 'Your area',
    aqiStandard,
    metricLabel: typeof item.metricLabel === 'string' ? item.metricLabel : '',
    createdAt: typeof item.createdAt === 'string' && !Number.isNaN(new Date(item.createdAt).getTime())
      ? item.createdAt
      : new Date().toISOString(),
    isRead: Boolean(item.isRead),
    isSimulated: Boolean(item.isSimulated),
    isModelEstimate: item.isModelEstimate !== false,
  };
}

export function getStoredAlerts(): PollutionAlert[] {
  try {
    const raw = localStorage.getItem(RECENT_ALERTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizeAlertItem)
      .filter((item): item is PollutionAlert => item !== null)
      .slice(0, MAX_STORED_ALERTS);
  } catch {
    return [];
  }
}

export function saveStoredAlerts(alerts: PollutionAlert[]): void {
  try {
    const sanitized = (Array.isArray(alerts) ? alerts : [])
      .map(sanitizeAlertItem)
      .filter((item): item is PollutionAlert => item !== null)
      .slice(0, MAX_STORED_ALERTS);
    localStorage.setItem(RECENT_ALERTS_KEY, JSON.stringify(sanitized));
  } catch (e) {
    console.error('Error saving recent alerts', e);
  }
}

export function getStoredAlertCooldowns(nowMs: number = Date.now()): Record<string, number> {
  try {
    const raw = localStorage.getItem(ALERT_COOLDOWNS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return {};
    const pruned: Record<string, number> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (typeof val === 'number' && Number.isFinite(val) && nowMs - val < COOLDOWN_RETENTION_MS) {
        pruned[key] = val;
      }
    }
    return pruned;
  } catch {
    return {};
  }
}

export function saveStoredAlertCooldowns(map: Record<string, number>, nowMs: number = Date.now()): void {
  try {
    const pruned: Record<string, number> = {};
    for (const [key, val] of Object.entries(map || {})) {
      if (typeof val === 'number' && Number.isFinite(val) && nowMs - val < COOLDOWN_RETENTION_MS) {
        pruned[key] = val;
      }
    }
    localStorage.setItem(ALERT_COOLDOWNS_KEY, JSON.stringify(pruned));
  } catch (e) {
    console.error('Error saving alert cooldowns', e);
  }
}

// --- Display Language Preference ---
const SUPPORTED_LANGUAGES = new Set<StoredLanguage>(['en', 'hi', 'mr']);

export function getStoredLanguage(): StoredLanguage {
  try {
    const raw = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (typeof raw === 'string' && SUPPORTED_LANGUAGES.has(raw as StoredLanguage)) {
      return raw as StoredLanguage;
    }
    return 'en';
  } catch {
    return 'en';
  }
}

export function saveStoredLanguage(lang: StoredLanguage): void {
  try {
    const valid: StoredLanguage = SUPPORTED_LANGUAGES.has(lang) ? lang : 'en';
    localStorage.setItem(LANGUAGE_STORAGE_KEY, valid);
  } catch (e) {
    console.error('Error saving display language preference', e);
  }
}
