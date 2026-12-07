import { DEFAULT_HOUSEHOLD_PROFILE, HouseholdProfile } from '../types/profile';
import { ImpactActionLog, ImpactCategory, ImpactSummary } from '../types/impact';
import { AQIStandardId } from '../types/airQuality';

const PROFILE_KEY = 'breathewise_household_profile';
const IMPACT_LOGS_KEY = 'breathewise_impact_logs';
const IMPACT_COMPLETED_KEY = 'breathewise_impact_completed';
const GUIDE_ACKNOWLEDGED_KEY = 'bw_guide_acknowledged';
const AQI_STANDARD_KEY = 'bw_aqi_standard';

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
    commuteDurationMinutes: clampInt(src.commuteDurationMinutes, 0, 120, d.commuteDurationMinutes),
    commuteTiming: asEnum(src.commuteTiming, COMMUTE_TIMINGS, d.commuteTiming),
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
    const newRaw: RawLog = {
      ...action,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    const rawExisting: RawLog[] = existing.map(({ isCompleted: _ic, completedAt: _ca, ...rest }) => rest);
    const updated = [newRaw, ...rawExisting];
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
    localStorage.removeItem(IMPACT_LOGS_KEY);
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
