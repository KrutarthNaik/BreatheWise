import { AirQualityData, AirQualityHourly, GeocodingResult } from '../types/airQuality';
import { getOfficialStationStatus } from './aqProviders';
import { recordDailyPollutionObservation } from './storage';

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes cache TTL
const PERSISTENT_AQ_MAP_KEY = 'bw_aq_persistent_v1';
const LAST_SUCCESS_AQ_KEY = 'bw_aq_last_success_v1';
const MAX_PERSISTED_LOCATIONS = 8;

const PRESET_OFFLINE_LOCATIONS: GeocodingResult[] = [
  { id: 1273294, name: 'Delhi NCR', latitude: 28.6139, longitude: 77.209, country: 'India', admin1: 'Delhi' },
  { id: 1172451, name: 'Lahore', latitude: 31.5497, longitude: 74.3436, country: 'Pakistan', admin1: 'Punjab' },
  { id: 1275339, name: 'Mumbai', latitude: 19.076, longitude: 72.8777, country: 'India', admin1: 'Maharashtra' },
  { id: 1264733, name: 'Lucknow', latitude: 26.8467, longitude: 80.9462, country: 'India', admin1: 'Uttar Pradesh' },
  { id: 1275004, name: 'Kolkata', latitude: 22.5726, longitude: 88.3639, country: 'India', admin1: 'West Bengal' },
  { id: 1816670, name: 'Beijing', latitude: 39.9042, longitude: 116.4074, country: 'China', admin1: 'Beijing' },
];

interface CachedAqEntry {
  data: AirQualityData;
  cachedAt: number;
}

const cacheMemory = new Map<string, CachedAqEntry>();
const inFlightRequests = new Map<string, Promise<AirQualityData>>();

export function clearAirQualityMemoryCache(): void {
  cacheMemory.clear();
  inFlightRequests.clear();
}

function getCacheKey(lat: number, lon: number): string {
  return `bw_aq_${lat.toFixed(3)}_${lon.toFixed(3)}`;
}

function isValidCoordinates(lat: number, lon: number): boolean {
  return (
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

function isValidAirQualityData(data: unknown): data is AirQualityData {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  const d = data as Record<string, any>;
  return (
    typeof d.city === 'string' &&
    typeof d.latitude === 'number' &&
    Number.isFinite(d.latitude) &&
    typeof d.longitude === 'number' &&
    Number.isFinite(d.longitude) &&
    Boolean(d.current && typeof d.current === 'object') &&
    typeof d.current.pm2_5 === 'number' &&
    Number.isFinite(d.current.pm2_5) &&
    d.current.pm2_5 >= 0 &&
    Boolean(d.hourly && typeof d.hourly === 'object') &&
    Array.isArray(d.hourly.time) &&
    Array.isArray(d.hourly.pm2_5)
  );
}

function isValidCachedEntry(entry: unknown): entry is CachedAqEntry {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
  const e = entry as Record<string, any>;
  return (
    typeof e.cachedAt === 'number' &&
    Number.isFinite(e.cachedAt) &&
    isValidAirQualityData(e.data) &&
    !e.data.isFallback
  );
}

function readPersistentMap(): Record<string, CachedAqEntry> {
  try {
    const raw = localStorage.getItem(PERSISTENT_AQ_MAP_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      localStorage.removeItem(PERSISTENT_AQ_MAP_KEY);
      return {};
    }
    const clean: Record<string, CachedAqEntry> = {};
    for (const [key, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (isValidCachedEntry(entry)) {
        clean[key] = entry;
      }
    }
    return clean;
  } catch {
    try {
      localStorage.removeItem(PERSISTENT_AQ_MAP_KEY);
    } catch {
      // Ignore storage errors
    }
    return {};
  }
}

function readCacheEntry(
  lat: number,
  lon: number,
  allowExpired: boolean
): { data: AirQualityData; cachedAt: number; ageMinutes: number; isStale: boolean } | null {
  if (!isValidCoordinates(lat, lon)) return null;
  const key = getCacheKey(lat, lon);
  const now = Date.now();

  const memoryEntry = cacheMemory.get(key);
  if (isValidCachedEntry(memoryEntry)) {
    const ageMs = Math.max(0, now - memoryEntry.cachedAt);
    if (ageMs < CACHE_TTL_MS || allowExpired) {
      const ageMinutes = Math.round(ageMs / 60000);
      return {
        data: memoryEntry.data,
        cachedAt: memoryEntry.cachedAt,
        ageMinutes,
        isStale: ageMs >= CACHE_TTL_MS,
      };
    }
  }

  try {
    const item = sessionStorage.getItem(key);
    if (item) {
      const parsed: unknown = JSON.parse(item);
      if (isValidCachedEntry(parsed)) {
        const ageMs = Math.max(0, now - parsed.cachedAt);
        cacheMemory.set(key, parsed);
        if (ageMs < CACHE_TTL_MS || allowExpired) {
          const ageMinutes = Math.round(ageMs / 60000);
          return {
            data: parsed.data,
            cachedAt: parsed.cachedAt,
            ageMinutes,
            isStale: ageMs >= CACHE_TTL_MS,
          };
        }
      } else {
        sessionStorage.removeItem(key);
      }
    }
  } catch {
    try {
      sessionStorage.removeItem(key);
    } catch {
      // Ignore secondary storage errors
    }
  }

  const persistentMap = readPersistentMap();
  const persisted = persistentMap[key];
  if (isValidCachedEntry(persisted)) {
    const ageMs = Math.max(0, now - persisted.cachedAt);
    cacheMemory.set(key, persisted);
    if (ageMs < CACHE_TTL_MS || allowExpired) {
      const ageMinutes = Math.round(ageMs / 60000);
      return {
        data: persisted.data,
        cachedAt: persisted.cachedAt,
        ageMinutes,
        isStale: ageMs >= CACHE_TTL_MS,
      };
    }
  }

  return null;
}

function getFromCache(lat: number, lon: number): { data: AirQualityData; cachedAt: number; ageMinutes: number } | null {
  const entry = readCacheEntry(lat, lon, false);
  return entry ? { data: entry.data, cachedAt: entry.cachedAt, ageMinutes: entry.ageMinutes } : null;
}

export function getPersistedAirQuality(lat: number, lon: number): AirQualityData | null {
  const entry = readCacheEntry(lat, lon, true);
  if (!entry) return null;
  return {
    ...entry.data,
    isCached: true,
    isStale: entry.isStale,
    cacheAgeMinutes: entry.ageMinutes,
    fetchedAtMs: entry.cachedAt,
  };
}

export function getStaleCachedAirQuality(lat: number, lon: number): AirQualityData | null {
  return getPersistedAirQuality(lat, lon);
}

export function getLastSuccessfulAirQuality(): {
  data: AirQualityData;
  cachedAt: number;
  ageMinutes: number;
  isStale: boolean;
} | null {
  try {
    const raw = localStorage.getItem(LAST_SUCCESS_AQ_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isValidCachedEntry(parsed)) {
      localStorage.removeItem(LAST_SUCCESS_AQ_KEY);
      return null;
    }
    const ageMs = Math.max(0, Date.now() - parsed.cachedAt);
    const isStale = ageMs >= CACHE_TTL_MS;
    const ageMinutes = Math.round(ageMs / 60000);
    return {
      data: {
        ...parsed.data,
        isCached: true,
        isStale,
        cacheAgeMinutes: ageMinutes,
        fetchedAtMs: parsed.cachedAt,
      },
      cachedAt: parsed.cachedAt,
      ageMinutes,
      isStale,
    };
  } catch {
    try {
      localStorage.removeItem(LAST_SUCCESS_AQ_KEY);
    } catch {
      // Ignore storage errors
    }
    return null;
  }
}

function saveToCache(lat: number, lon: number, data: AirQualityData) {
  if (data.isFallback) return;
  const key = getCacheKey(lat, lon);
  const cachedAt = typeof data.fetchedAtMs === 'number' && Number.isFinite(data.fetchedAtMs) ? data.fetchedAtMs : Date.now();
  const entry: CachedAqEntry = {
    data: { ...data, fetchedAtMs: cachedAt },
    cachedAt,
  };

  cacheMemory.set(key, entry);

  try {
    sessionStorage.setItem(key, JSON.stringify(entry));
  } catch {
    // Ignore storage quota or security errors
  }

  try {
    const existingMap = readPersistentMap();
    existingMap[key] = entry;
    const trimmedEntries = Object.entries(existingMap)
      .sort((a, b) => b[1].cachedAt - a[1].cachedAt)
      .slice(0, MAX_PERSISTED_LOCATIONS);
    localStorage.setItem(PERSISTENT_AQ_MAP_KEY, JSON.stringify(Object.fromEntries(trimmedEntries)));
    localStorage.setItem(LAST_SUCCESS_AQ_KEY, JSON.stringify(entry));
    recordDailyPollutionObservation(entry.data);
  } catch {
    // Ignore localStorage quota or security errors
  }
}

function searchOfflineLocations(query: string): GeocodingResult[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];

  const cachedEntries = Object.values(readPersistentMap()).map((entry, idx) => ({
    id: 900000 + idx,
    name: entry.data.city,
    latitude: entry.data.latitude,
    longitude: entry.data.longitude,
    country: entry.data.stateCountry,
    admin1: 'Cached offline',
  }));

  const combined = [...cachedEntries, ...PRESET_OFFLINE_LOCATIONS];
  const seen = new Set<string>();
  return combined
    .filter((item) => {
      const dedupeKey = `${item.name.toLowerCase()}-${item.latitude.toFixed(2)}-${item.longitude.toFixed(2)}`;
      if (seen.has(dedupeKey)) return false;
      seen.add(dedupeKey);
      return (
        item.name.toLowerCase().includes(q) ||
        (item.country && item.country.toLowerCase().includes(q)) ||
        (item.admin1 && item.admin1.toLowerCase().includes(q))
      );
    })
    .slice(0, 6);
}

/**
 * Searches for cities using the official Open-Meteo Geocoding API,
 * falling back to cached/preset locations when offline.
 */
export async function searchLocations(
  query: string,
  options?: { signal?: AbortSignal; throwOnError?: boolean }
): Promise<GeocodingResult[]> {
  if (!query || query.trim().length < 2) return [];

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const offlineMatches = searchOfflineLocations(query);
    if (offlineMatches.length > 0 || !options?.throwOnError) {
      return offlineMatches;
    }
    throw new Error('Offline: live city search requires an internet connection.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  const onExternalAbort = () => controller.abort();
  if (options?.signal) {
    if (options.signal.aborted) {
      clearTimeout(timeout);
      throw new DOMException('Aborted', 'AbortError');
    }
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      query.trim()
    )}&count=6&language=en&format=json`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`Geocoding HTTP error: ${res.status}`);
    const data = await res.json();
    const rawResults = Array.isArray(data?.results) ? data.results : [];
    return rawResults
      .filter(
        (item: any) =>
          item &&
          typeof item.name === 'string' &&
          item.name.trim().length > 0 &&
          typeof item.latitude === 'number' &&
          Number.isFinite(item.latitude) &&
          typeof item.longitude === 'number' &&
          Number.isFinite(item.longitude)
      )
      .map((item: any, idx: number) => ({
        id: typeof item.id === 'number' ? item.id : idx + 1,
        name: item.name,
        latitude: item.latitude,
        longitude: item.longitude,
        country: typeof item.country === 'string' ? item.country : undefined,
        admin1: typeof item.admin1 === 'string' ? item.admin1 : undefined,
        country_code: typeof item.country_code === 'string' ? item.country_code : undefined,
      }));
  } catch (err: any) {
    if (options?.signal?.aborted) {
      throw err;
    }
    const normalizedErr =
      err?.name === 'AbortError'
        ? new Error('Location search timed out. Please try again.')
        : err instanceof Error
        ? err
        : new Error('Location search failed.');
    console.warn('Geocoding search failed:', normalizedErr);
    if (options?.throwOnError) {
      throw normalizedErr;
    }
    return searchOfflineLocations(query);
  } finally {
    clearTimeout(timeout);
    if (options?.signal) {
      options.signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

/**
 * Reverse geocodes coordinates to a friendly place name.
 */
export async function reverseGeocode(
  lat: number,
  lon: number
): Promise<{ cityName: string; stateCountry: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json`,
      {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      }
    );

    if (res.ok) {
      const json = await res.json();
      const addr = json?.address || {};
      const cityName =
        addr.city || addr.town || addr.municipality || addr.village || addr.suburb || json?.name || 'Detected Location';
      const stateCountry = [addr.state, addr.country].filter(Boolean).join(', ') || 'Local Coordinates';
      return { cityName, stateCountry };
    }
  } catch (err) {
    console.warn('Reverse geocoding timed out or failed:', err);
  } finally {
    clearTimeout(timeout);
  }

  return {
    cityName: `Location (${lat.toFixed(2)}°, ${lon.toFixed(2)}°)`,
    stateCountry: 'GPS Detected',
  };
}

/**
 * Requests device coordinates from browser geolocation after explicit user action.
 */
export function getCurrentBrowserLocation(): Promise<{ latitude: number; longitude: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation is not supported by your browser.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
      },
      (error) => {
        let msg = 'Unable to retrieve your location.';
        switch (error.code) {
          case error.PERMISSION_DENIED:
            msg = 'Location permission was denied. Please allow location access or search manually.';
            break;
          case error.POSITION_UNAVAILABLE:
            msg = 'Location information is currently unavailable from your device.';
            break;
          case error.TIMEOUT:
            msg = 'Location request timed out. Please try again.';
            break;
        }
        reject(new Error(msg));
      },
      {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 60000,
      }
    );
  });
}

function sanitizeHourlySeries(arr: unknown, startIndex: number, sliceEnd: number): (number | null)[] {
  if (!Array.isArray(arr)) return [];
  return arr.slice(startIndex, sliceEnd).map((val) => {
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      return Math.round(val * 10) / 10;
    }
    return null;
  });
}

function buildHourlySlice(hourlyObj: any, hourlyTimes: string[], start: number, end: number): AirQualityHourly {
  return {
    time: hourlyTimes.slice(start, end),
    pm2_5: sanitizeHourlySeries(hourlyObj?.pm2_5, start, end),
    pm10: sanitizeHourlySeries(hourlyObj?.pm10, start, end),
    nitrogen_dioxide: sanitizeHourlySeries(hourlyObj?.nitrogen_dioxide, start, end),
    ozone: sanitizeHourlySeries(hourlyObj?.ozone, start, end),
    sulphur_dioxide: sanitizeHourlySeries(hourlyObj?.sulphur_dioxide, start, end),
    carbon_monoxide: sanitizeHourlySeries(hourlyObj?.carbon_monoxide, start, end),
    ammonia: sanitizeHourlySeries(hourlyObj?.ammonia, start, end),
  };
}

/**
 * Fetches real-time atmospheric air quality data from Open-Meteo Air Quality API.
 * Includes short TTL caching, localStorage persistence, and in-flight request deduplication.
 */
export async function fetchAirQuality(
  lat: number,
  lon: number,
  cityName: string,
  stateCountry?: string,
  options?: { forceRefresh?: boolean }
): Promise<AirQualityData> {
  if (!isValidCoordinates(lat, lon)) {
    throw new Error('Invalid geographic coordinates.');
  }

  if (!options?.forceRefresh) {
    const cached = getFromCache(lat, lon);
    if (cached) {
      return {
        ...cached.data,
        city: cityName || cached.data.city,
        stateCountry: stateCountry || cached.data.stateCountry,
        isCached: true,
        isStale: false,
        cacheAgeMinutes: cached.ageMinutes,
        fetchedAtMs: cached.cachedAt,
      };
    }
  }

  const key = getCacheKey(lat, lon);
  const existingRequest = inFlightRequests.get(key);
  if (existingRequest) {
    const shared = await existingRequest;
    return {
      ...shared,
      city: cityName || shared.city,
      stateCountry: stateCountry || shared.stateCountry,
    };
  }

  const requestPromise = (async (): Promise<AirQualityData> => {
    const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,ammonia,european_aqi,us_aqi&hourly=pm10,pm2_5,nitrogen_dioxide,ozone,sulphur_dioxide,carbon_monoxide,ammonia&past_days=1&forecast_days=2&timezone=auto`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 9000);

    try {
      const res = await fetch(url, { signal: controller.signal });

      if (!res.ok) {
        throw new Error(`Open-Meteo Air Quality API returned HTTP ${res.status}`);
      }

      const data = await res.json();
      if (!data || typeof data !== 'object' || Array.isArray(data) || data.error) {
        const reason = typeof data?.reason === 'string' ? `: ${data.reason}` : '';
        throw new Error(`Open-Meteo returned an invalid response${reason}`);
      }

      const hourlyTimes: string[] = Array.isArray(data.hourly?.time)
        ? data.hourly.time.filter((t: unknown): t is string => typeof t === 'string')
        : [];
      const currentTimeStr = typeof data.current?.time === 'string' ? data.current.time : undefined;
      let startIndex = 0;

      if (currentTimeStr && hourlyTimes.length > 0) {
        const foundIdx = hourlyTimes.findIndex((t) => t.slice(0, 13) === currentTimeStr.slice(0, 13));
        if (foundIdx >= 0) {
          startIndex = foundIdx;
        }
      }

      const sliceEnd = startIndex + 24;
      const trailingStart = Math.max(0, startIndex - 23);
      const trailingEnd = Math.min(hourlyTimes.length, startIndex + 1);

      const getNearestOrCurrent = (currentVal: unknown, hourlyArray: unknown): number | null => {
        if (typeof currentVal === 'number' && Number.isFinite(currentVal) && currentVal >= 0) {
          return Math.round(currentVal * 10) / 10;
        }
        if (Array.isArray(hourlyArray)) {
          for (const idx of [startIndex, startIndex - 1, startIndex + 1]) {
            if (idx >= 0 && idx < hourlyArray.length) {
              const val = hourlyArray[idx];
              if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
                return Math.round(val * 10) / 10;
              }
            }
          }
        }
        return null;
      };

      const currentPm25 = getNearestOrCurrent(data.current?.pm2_5, data.hourly?.pm2_5);
      if (currentPm25 === null) {
        throw new Error('Open-Meteo returned missing or invalid PM2.5 data for this location.');
      }

      const currentPm10 = getNearestOrCurrent(data.current?.pm10, data.hourly?.pm10);

      const current = {
        time: currentTimeStr || new Date().toISOString(),
        pm2_5: currentPm25,
        pm10: currentPm10,
        nitrogen_dioxide: getNearestOrCurrent(data.current?.nitrogen_dioxide, data.hourly?.nitrogen_dioxide),
        ozone: getNearestOrCurrent(data.current?.ozone, data.hourly?.ozone),
        sulphur_dioxide: getNearestOrCurrent(data.current?.sulphur_dioxide, data.hourly?.sulphur_dioxide),
        carbon_monoxide: getNearestOrCurrent(data.current?.carbon_monoxide, data.hourly?.carbon_monoxide),
        ammonia: getNearestOrCurrent(data.current?.ammonia, data.hourly?.ammonia),
        european_aqi:
          typeof data.current?.european_aqi === 'number' && Number.isFinite(data.current.european_aqi)
            ? data.current.european_aqi
            : null,
        us_aqi:
          typeof data.current?.us_aqi === 'number' && Number.isFinite(data.current.us_aqi)
            ? data.current.us_aqi
            : null,
      };

      const hourly = buildHourlySlice(data.hourly, hourlyTimes, startIndex, sliceEnd);
      const trailingHourly =
        trailingEnd > trailingStart
          ? buildHourlySlice(data.hourly, hourlyTimes, trailingStart, trailingEnd)
          : undefined;
      const officialStation = await getOfficialStationStatus(lat, lon, cityName);

      const now = new Date();
      const fetchedAtMs = now.getTime();
      const result: AirQualityData = {
        city: cityName,
        stateCountry: stateCountry || 'Region',
        latitude: lat,
        longitude: lon,
        current,
        hourly,
        trailingHourly,
        officialStation,
        source: 'Open-Meteo Air Quality API (Copernicus Atmosphere Monitoring Service - CAMS & NOAA GFS)',
        dataSourceNotice:
          'Atmospheric dispersion model data. Note: This data is generated by global numerical weather & chemical dispersion models. It is NOT an official CPCB (Central Pollution Control Board) ground monitoring station reading.',
        gridResolution: '~11 km atmospheric model grid resolution',
        lastUpdated: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        retrievalTimestamp:
          now.toLocaleDateString([], { month: 'short', day: 'numeric' }) +
          ' at ' +
          now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        isCached: false,
        cacheAgeMinutes: 0,
        isStale: false,
        fetchedAtMs,
        isFallback: false,
      };

      saveToCache(lat, lon, result);
      return result;
    } catch (err: any) {
      const normalizedError =
        err?.name === 'AbortError'
          ? new Error('Open-Meteo request timed out. Please check your connection and retry.')
          : err instanceof Error
          ? err
          : new Error('Unable to retrieve Open-Meteo Air Quality data.');
      console.error('Open-Meteo Air Quality API request failed:', normalizedError);
      throw normalizedError;
    } finally {
      clearTimeout(timeoutId);
    }
  })();

  inFlightRequests.set(key, requestPromise);
  try {
    return await requestPromise;
  } finally {
    inFlightRequests.delete(key);
  }
}

/**
 * Clearly labelled fallback dataset when API is offline or user requests demo mode.
 */
export function getFallbackAirQuality(
  cityName: string,
  lat: number,
  lon: number,
  stateCountry?: string
): AirQualityData {
  const now = new Date();
  const hours = Array.from({ length: 24 }, (_, i) => {
    const d = new Date(now);
    d.setHours(d.getHours() + i);
    return d.toISOString().slice(0, 16);
  });

  // Typical diurnal profile during severe winter smog: peaks at night/morning, lower in afternoon
  const pm2_5_hourly = [
    185, 215, 240, 275, 295, 315, 325, 290, 235, 185, 155, 135,
    125, 120, 130, 150, 180, 220, 265, 285, 270, 245, 215, 190,
  ];
  const pm10_hourly = pm2_5_hourly.map((v) => Math.round(v * 1.62));
  const no2_hourly = pm2_5_hourly.map((v) => Math.round(v * 0.42));
  const o3_hourly = [
    12, 11, 10, 14, 18, 25, 22, 28, 55, 95, 135, 160,
    165, 150, 125, 85, 55, 38, 28, 22, 19, 16, 14, 12,
  ];
  const so2_hourly = pm2_5_hourly.map((v) => Math.round(v * 0.18));
  const co_hourly = pm2_5_hourly.map((v) => Math.round(v * 10.5));
  const trailingHours = Array.from({ length: 24 }, (_, i) => {
    const d = new Date(now);
    d.setHours(d.getHours() - (23 - i));
    return d.toISOString().slice(0, 16);
  });

  return {
    city: cityName || 'Delhi NCR',
    stateCountry: stateCountry || 'India',
    latitude: Number.isFinite(lat) ? lat : 28.6139,
    longitude: Number.isFinite(lon) ? lon : 77.209,
    current: {
      time: now.toISOString(),
      pm2_5: 225,
      pm10: 360,
      nitrogen_dioxide: 92,
      ozone: 45,
      sulphur_dioxide: 40,
      carbon_monoxide: 2400,
      european_aqi: 95,
      us_aqi: 275,
    },
    hourly: {
      time: hours,
      pm2_5: pm2_5_hourly,
      pm10: pm10_hourly,
      nitrogen_dioxide: no2_hourly,
      ozone: o3_hourly,
      sulphur_dioxide: so2_hourly,
      carbon_monoxide: co_hourly,
    },
    trailingHourly: {
      time: trailingHours,
      pm2_5: pm2_5_hourly,
      pm10: pm10_hourly,
      nitrogen_dioxide: no2_hourly,
      ozone: o3_hourly,
      sulphur_dioxide: so2_hourly,
      carbon_monoxide: co_hourly,
    },
    officialStation: {
      available: false,
      providerId: 'cpcb_caaqms',
      providerName: 'CPCB CAAQMS Official Ground Network',
      unavailableReason:
        'No authorized public CPCB station API feed is configured (restricted scraping and paid keys are disabled).',
    },
    source: 'Sample Winter Smog Simulation (Demonstration Fallback)',
    dataSourceNotice:
      'DEMO / SAMPLE DATASET: Live Open-Meteo Air Quality API was unreachable or demo mode was selected. Values represent a typical winter nocturnal inversion scenario and are NOT live sensor readings or official CPCB data.',
    gridResolution: 'Simulated urban airshed profile',
    lastUpdated: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    retrievalTimestamp:
      now.toLocaleDateString([], { month: 'short', day: 'numeric' }) +
      ' at ' +
      now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    isCached: false,
    cacheAgeMinutes: 0,
    isStale: false,
    isFallback: true,
  };
}
