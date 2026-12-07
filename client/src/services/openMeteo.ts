import { AirQualityData, GeocodingResult } from '../types/airQuality';

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes cache TTL
const cacheMemory = new Map<string, { data: AirQualityData; cachedAt: number }>();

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

function readCacheEntry(
  lat: number,
  lon: number,
  allowExpired: boolean
): { data: AirQualityData; ageMinutes: number; isStale: boolean } | null {
  if (!isValidCoordinates(lat, lon)) return null;
  const key = getCacheKey(lat, lon);
  const now = Date.now();

  const memoryEntry = cacheMemory.get(key);
  if (memoryEntry && isValidAirQualityData(memoryEntry.data)) {
    const ageMs = now - memoryEntry.cachedAt;
    if (ageMs < CACHE_TTL_MS || allowExpired) {
      const ageMinutes = Math.max(0, Math.round(ageMs / 60000));
      return { data: memoryEntry.data, ageMinutes, isStale: ageMs >= CACHE_TTL_MS };
    }
  }

  try {
    const item = sessionStorage.getItem(key);
    if (item) {
      const parsed: unknown = JSON.parse(item);
      if (
        parsed &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed) &&
        typeof (parsed as any).cachedAt === 'number' &&
        Number.isFinite((parsed as any).cachedAt) &&
        isValidAirQualityData((parsed as any).data)
      ) {
        const entry = parsed as { data: AirQualityData; cachedAt: number };
        const ageMs = now - entry.cachedAt;
        cacheMemory.set(key, entry);
        if (ageMs < CACHE_TTL_MS || allowExpired) {
          const ageMinutes = Math.max(0, Math.round(ageMs / 60000));
          return { data: entry.data, ageMinutes, isStale: ageMs >= CACHE_TTL_MS };
        }
      } else {
        sessionStorage.removeItem(key);
      }
    }
  } catch {
    // SessionStorage may be restricted or contain malformed JSON
    try {
      sessionStorage.removeItem(key);
    } catch {
      // Ignore secondary storage errors
    }
  }

  return null;
}

function getFromCache(lat: number, lon: number): { data: AirQualityData; ageMinutes: number } | null {
  const entry = readCacheEntry(lat, lon, false);
  return entry ? { data: entry.data, ageMinutes: entry.ageMinutes } : null;
}

export function getStaleCachedAirQuality(lat: number, lon: number): AirQualityData | null {
  const entry = readCacheEntry(lat, lon, true);
  if (!entry) return null;
  return {
    ...entry.data,
    isCached: true,
    isStale: true,
    cacheAgeMinutes: entry.ageMinutes,
  };
}

function saveToCache(lat: number, lon: number, data: AirQualityData) {
  const key = getCacheKey(lat, lon);
  const entry = { data, cachedAt: Date.now() };
  cacheMemory.set(key, entry);
  try {
    sessionStorage.setItem(key, JSON.stringify(entry));
  } catch {
    // Ignore storage quota or security errors
  }
}

/**
 * Searches for cities using the official Open-Meteo Geocoding API.
 */
export async function searchLocations(
  query: string,
  options?: { signal?: AbortSignal; throwOnError?: boolean }
): Promise<GeocodingResult[]> {
  if (!query || query.trim().length < 2) return [];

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
    return [];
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

/**
 * Fetches real-time atmospheric air quality data from Open-Meteo Air Quality API.
 * Includes short TTL caching to avoid repeat API hits.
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
      };
    }
  }

  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,european_aqi,us_aqi&hourly=pm10,pm2_5,nitrogen_dioxide,ozone,sulphur_dioxide,carbon_monoxide&forecast_days=2&timezone=auto`;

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
      european_aqi:
        typeof data.current?.european_aqi === 'number' && Number.isFinite(data.current.european_aqi)
          ? data.current.european_aqi
          : null,
      us_aqi:
        typeof data.current?.us_aqi === 'number' && Number.isFinite(data.current.us_aqi)
          ? data.current.us_aqi
          : null,
    };

    const hourly = {
      time: hourlyTimes.slice(startIndex, sliceEnd),
      pm2_5: sanitizeHourlySeries(data.hourly?.pm2_5, startIndex, sliceEnd),
      pm10: sanitizeHourlySeries(data.hourly?.pm10, startIndex, sliceEnd),
      nitrogen_dioxide: sanitizeHourlySeries(data.hourly?.nitrogen_dioxide, startIndex, sliceEnd),
      ozone: sanitizeHourlySeries(data.hourly?.ozone, startIndex, sliceEnd),
      sulphur_dioxide: sanitizeHourlySeries(data.hourly?.sulphur_dioxide, startIndex, sliceEnd),
      carbon_monoxide: sanitizeHourlySeries(data.hourly?.carbon_monoxide, startIndex, sliceEnd),
    };

    const now = new Date();
    const result: AirQualityData = {
      city: cityName,
      stateCountry: stateCountry || 'Region',
      latitude: lat,
      longitude: lon,
      current,
      hourly,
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
