import { AirQualityData } from '../types/airQuality';
import { HouseholdProfile } from '../types/profile';

export type VentilationPlanStatus =
  | 'recommended_window'
  | 'caution_window'
  | 'no_suitable_window'
  | 'fallback_stale'
  | 'fallback_missing';

export type VentilationSlotKey = 'morning' | 'afternoon' | 'evening';

export interface VentilationForecastMetrics {
  pm25: number;
  pm10: number | null;
  no2: number | null;
  o3: number | null;
  so2: number | null;
  compositeScore: number;
}

export interface VentilationPlan {
  status: VentilationPlanStatus;
  headline: string;
  windowLabel: string | null;
  recommendedDurationMinutes: { min: number; max: number } | null;
  targetSlot: VentilationSlotKey | null;
  forecastMetrics: VentilationForecastMetrics | null;
  concentrationSummary: string;
  currentPm25: number | null;
  isVulnerableHousehold: boolean;
  vulnerabilityReasons: string[];
  explanation: string;
  warning: string | null;
  routineVentilationGuidance: string;
  sourceControlGuidance: string;
  slotAdvice: {
    morning: string;
    afternoon: string;
    evening: string;
  };
  checklistAction: string;
  saferTimeWindowLabel?: string;
  dataDisclaimer: string;
}

const FORECAST_STALE_MS = 15 * 60 * 1000;

type CandidateTier = 'suitable' | 'caution' | 'unsuitable';

interface ForecastCandidate {
  index: number;
  rawTime: string;
  hour: number;
  slot: VentilationSlotKey;
  metrics: VentilationForecastMetrics;
  tier: CandidateTier;
}

function getValidNonNegative(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.round(value * 10) / 10 : null;
}

function parseForecastHour(rawTime: unknown): number | null {
  if (typeof rawTime !== 'string' || !rawTime.trim()) return null;
  const isoMatch = rawTime.match(/T(\d{2}):/);
  if (isoMatch) {
    const parsedHour = Number.parseInt(isoMatch[1], 10);
    if (Number.isFinite(parsedHour) && parsedHour >= 0 && parsedHour <= 23) {
      return parsedHour;
    }
  }
  const dt = new Date(rawTime);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.getHours();
}

function formatHour12(hour24: number): string {
  const normalized = ((hour24 % 24) + 24) % 24;
  const suffix = normalized >= 12 ? 'PM' : 'AM';
  const h12 = normalized % 12 || 12;
  return `${h12}:00 ${suffix}`;
}

function mapHourToSlot(hour24: number): VentilationSlotKey {
  if (hour24 >= 5 && hour24 <= 10) return 'morning';
  if (hour24 >= 11 && hour24 <= 16) return 'afternoon';
  return 'evening';
}

function classifyCandidateTier(
  metrics: Omit<VentilationForecastMetrics, 'compositeScore'>,
  isVulnerableHousehold: boolean
): CandidateTier {
  const { pm25, pm10, no2, o3 } = metrics;
  if (isVulnerableHousehold) {
    if (
      pm25 <= 60 &&
      (pm10 === null || pm10 <= 150) &&
      (no2 === null || no2 <= 80) &&
      (o3 === null || o3 <= 100)
    ) {
      return 'suitable';
    }
    if (
      pm25 <= 90 &&
      (pm10 === null || pm10 <= 250) &&
      (no2 === null || no2 <= 120) &&
      (o3 === null || o3 <= 120)
    ) {
      return 'caution';
    }
    return 'unsuitable';
  }

  if (
    pm25 <= 90 &&
    (pm10 === null || pm10 <= 200) &&
    (no2 === null || no2 <= 100) &&
    (o3 === null || o3 <= 120)
  ) {
    return 'suitable';
  }
  if (
    pm25 <= 120 &&
    (pm10 === null || pm10 <= 250) &&
    (no2 === null || no2 <= 140) &&
    (o3 === null || o3 <= 140)
  ) {
    return 'caution';
  }
  return 'unsuitable';
}

function computeCompositeScore(metrics: Omit<VentilationForecastMetrics, 'compositeScore'>): number {
  const pm10Penalty = metrics.pm10 !== null ? Math.max(0, metrics.pm10 - 100) * 0.15 : 0;
  const no2Penalty = metrics.no2 !== null ? Math.max(0, metrics.no2 - 40) * 0.35 : 0;
  const o3Penalty = metrics.o3 !== null ? Math.max(0, metrics.o3 - 60) * 0.4 : 0;
  const so2Penalty = metrics.so2 !== null ? Math.max(0, metrics.so2 - 40) * 0.25 : 0;
  return Math.round((metrics.pm25 + pm10Penalty + no2Penalty + o3Penalty + so2Penalty) * 10) / 10;
}

function formatConcentrationSummary(metrics: VentilationForecastMetrics | null): string {
  if (!metrics) return 'Hourly forecast concentrations unavailable';
  const parts = [`Forecast PM2.5 ≈ ${Math.round(metrics.pm25)} µg/m³`];
  if (metrics.pm10 !== null) parts.push(`PM10 ≈ ${Math.round(metrics.pm10)} µg/m³`);
  if (metrics.no2 !== null) parts.push(`NO₂ ≈ ${Math.round(metrics.no2)} µg/m³`);
  if (metrics.o3 !== null) parts.push(`O₃ ≈ ${Math.round(metrics.o3)} µg/m³`);
  return parts.join(' • ');
}

function buildSourceControlGuidance(profile?: HouseholdProfile): string {
  const triggers: string[] = [];
  if (profile?.hasIncenseBurning) triggers.push('incense/agarbatti smoke');
  if (profile?.hasIndoorSmoking) triggers.push('indoor tobacco smoke');
  if (profile?.cookingFuel === 'biomass_chulha' || profile?.cookingFuel === 'kerosene') {
    triggers.push(`${profile.cookingFuel.replace(/_/g, ' ')} stove emissions`);
  }

  const exhaustLine =
    profile?.hasKitchenExhaust === false
      ? 'Your profile indicates no kitchen exhaust fan: isolate the kitchen by closing internal doors, run HEPA filtration nearby, and crack the nearest kitchen window briefly for 10–15 minutes immediately during frying, tadka smoke, cleaning fumes, or steam—even when routine whole-home outdoor airing is paused.'
      : 'Always run the kitchen exhaust fan during cooking/tadka, use fume/moisture extraction for bathroom steam or strong cleaning sprays, and clear acute smoke (such as incense or stove combustion) immediately rather than waiting for an outdoor airing window.';

  const triggerNote =
    triggers.length > 0
      ? ` Profile priority sources (${triggers.join(', ')}) add rapid indoor PM2.5 spikes.`
      : '';

  return `${exhaustLine}${triggerNote}`;
}

function buildDataDisclaimer(airQuality?: AirQualityData | null): string {
  if (airQuality?.isFallback) {
    return 'Simulated winter smog demonstration data (not live Open-Meteo model output or official CPCB ground-sensor readings).';
  }
  if (airQuality?.isStale) {
    return 'Expired cached Open-Meteo atmospheric model estimate (>15 min old; not live or official CPCB sensor data).';
  }
  return 'Guidance uses Open-Meteo atmospheric dispersion forecasts (Copernicus CAMS & NOAA GFS), not official CPCB ground monitoring sensors.';
}

function getVulnerabilityReasons(profile?: HouseholdProfile): string[] {
  const reasons: string[] = [];
  if (profile?.hasChildren) reasons.push('children/infants');
  if (profile?.hasElderly) reasons.push('seniors (60+)');
  if (profile?.hasAsthmaOrRespiratory) reasons.push('asthma/respiratory history');
  return reasons;
}

function tierRank(tier: CandidateTier): number {
  if (tier === 'suitable') return 0;
  if (tier === 'caution') return 1;
  return 2;
}

/**
 * Computes a deterministic, forecast-driven ventilation recommendation using hourly PM2.5
 * and secondary pollutant forecasts, current outdoor conditions, data freshness, and household vulnerability.
 */
export function buildVentilationPlan(
  airQuality?: AirQualityData | null,
  profile?: HouseholdProfile,
  options?: { now?: Date; maxForecastHours?: number }
): VentilationPlan {
  const refNow = options?.now ?? new Date();
  const maxForecastHours = options?.maxForecastHours ?? 24;
  const vulnerabilityReasons = getVulnerabilityReasons(profile);
  const isVulnerableHousehold = vulnerabilityReasons.length > 0;
  const currentPm25 = getValidNonNegative(airQuality?.current?.pm2_5);
  const sourceControlGuidance = buildSourceControlGuidance(profile);
  const dataDisclaimer = buildDataDisclaimer(airQuality);

  const isExpiredTimestamp = Boolean(
    airQuality &&
      !airQuality.isFallback &&
      typeof airQuality.fetchedAtMs === 'number' &&
      Number.isFinite(airQuality.fetchedAtMs) &&
      refNow.getTime() - airQuality.fetchedAtMs >= FORECAST_STALE_MS
  );

  if (airQuality && (airQuality.isStale || isExpiredTimestamp)) {
    const stalePmNote =
      currentPm25 !== null
        ? `Last recorded PM2.5 was ${currentPm25} µg/m³, which may no longer match current outdoor air.`
        : 'Last recorded PM2.5 is unavailable.';
    const routineVentilationGuidance =
      'Refresh live forecast data before opening windows broadly. Never seal occupied rooms indefinitely; if indoor stuffiness develops before data refreshes, open opposing windows briefly for 5–10 minutes away from visible traffic plumes, then resume HEPA filtration if available.';
    return {
      status: 'fallback_stale',
      headline: 'Cached Forecast Expired — Refresh Before Scheduling Wide Airing',
      windowLabel: null,
      recommendedDurationMinutes: null,
      targetSlot: null,
      forecastMetrics: null,
      concentrationSummary: 'Cached forecast expired (>15 min)',
      currentPm25,
      isVulnerableHousehold,
      vulnerabilityReasons,
      explanation: `${stalePmNote} Using conservative fallback guidance until a fresh Open-Meteo forecast loads.`,
      warning:
        'Cached atmospheric forecast has expired (>15 minutes old). Avoid prolonged outdoor airing until updated hourly data confirms lower pollution.',
      routineVentilationGuidance,
      sourceControlGuidance,
      slotAdvice: {
        morning:
          'Cached forecast expired. Keep exterior windows mostly closed during morning rush plumes; refresh live data before natural airing.',
        afternoon: routineVentilationGuidance,
        evening:
          'Close exterior windows ahead of evening traffic cooling unless a refreshed forecast shows low outdoor PM2.5.',
      },
      checklistAction:
        'Refresh live air-quality forecast before scheduling routine window airing (run kitchen exhaust as needed for cooking)',
      saferTimeWindowLabel: undefined,
      dataDisclaimer,
    };
  }

  const times = airQuality?.hourly?.time ?? [];
  const pm25Series = airQuality?.hourly?.pm2_5 ?? [];
  const pm10Series = airQuality?.hourly?.pm10 ?? [];
  const no2Series = airQuality?.hourly?.nitrogen_dioxide ?? [];
  const o3Series = airQuality?.hourly?.ozone ?? [];
  const so2Series = airQuality?.hourly?.sulphur_dioxide ?? [];

  const count = Math.min(maxForecastHours, times.length, pm25Series.length);
  const candidates: ForecastCandidate[] = [];

  for (let i = 0; i < count; i++) {
    const pm25 = getValidNonNegative(pm25Series[i]);
    const rawTime = times[i];
    const hour = parseForecastHour(rawTime);
    if (pm25 === null || hour === null) continue;

    if (options?.now && typeof rawTime === 'string') {
      const hasExplicitOffset = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(rawTime);
      const parsedMs = hasExplicitOffset ? Date.parse(rawTime) : Number.NaN;
      if (!Number.isNaN(parsedMs) && parsedMs < refNow.getTime() - 45 * 60 * 1000) {
        continue;
      }
    }

    const baseMetrics = {
      pm25,
      pm10: getValidNonNegative(pm10Series[i]),
      no2: getValidNonNegative(no2Series[i]),
      o3: getValidNonNegative(o3Series[i]),
      so2: getValidNonNegative(so2Series[i]),
    };
    const metrics: VentilationForecastMetrics = {
      ...baseMetrics,
      compositeScore: computeCompositeScore(baseMetrics),
    };

    candidates.push({
      index: i,
      rawTime: rawTime || '',
      hour,
      slot: mapHourToSlot(hour),
      metrics,
      tier: classifyCandidateTier(baseMetrics, isVulnerableHousehold),
    });
  }

  if (!airQuality || candidates.length === 0) {
    const routineVentilationGuidance =
      'Hourly pollutant forecasts are currently unavailable. Avoid prolonged wide-open window airing during peak morning and evening traffic rush, without sealing occupied rooms indefinitely—use brief 5–10 minute cross-ventilation away from traffic corridors when fresh air is needed, paired with HEPA filtration if available.';
    return {
      status: 'fallback_missing',
      headline: 'Hourly Forecast Unavailable — Use Conservative Ventilation',
      windowLabel: null,
      recommendedDurationMinutes: null,
      targetSlot: null,
      forecastMetrics: null,
      concentrationSummary:
        currentPm25 !== null ? `Current PM2.5 ≈ ${currentPm25} µg/m³ (hourly forecast missing)` : 'Hourly forecast unavailable',
      currentPm25,
      isVulnerableHousehold,
      vulnerabilityReasons,
      explanation:
        'No valid upcoming hourly forecast points were returned, so a specific upcoming airing window cannot be verified.',
      warning:
        'Hourly PM2.5 forecast data is missing or incomplete. Follow conservative brief airing only away from traffic plumes until forecast data restores.',
      routineVentilationGuidance,
      sourceControlGuidance,
      slotAdvice: {
        morning:
          'Hourly forecast unavailable: keep windows shut during street-level morning rush plumes unless exhausting cooking or indoor smoke.',
        afternoon: routineVentilationGuidance,
        evening:
          'Hourly forecast unavailable: limit outdoor air intake during evening rush hour and keep bedroom filtration running.',
      },
      checklistAction:
        'Use brief 5–10 min controlled airing away from traffic rush while hourly forecast is unavailable',
      saferTimeWindowLabel: undefined,
      dataDisclaimer,
    };
  }

  // Pick best candidate prioritizing tier ('suitable' > 'caution' > 'unsuitable'), then lowest compositeScore, then lowest PM2.5
  let best = candidates[0];
  let rawMinPm25Candidate = candidates[0];
  for (const c of candidates) {
    if (c.metrics.pm25 < rawMinPm25Candidate.metrics.pm25) {
      rawMinPm25Candidate = c;
    }
    const cRank = tierRank(c.tier);
    const bestRank = tierRank(best.tier);
    if (
      cRank < bestRank ||
      (cRank === bestRank &&
        (c.metrics.compositeScore < best.metrics.compositeScore ||
          (c.metrics.compositeScore === best.metrics.compositeScore && c.metrics.pm25 < best.metrics.pm25)))
    ) {
      best = c;
    }
  }

  // Optionally extend to a 2-hour window if the consecutive hour shares the same suitable/caution tier & stays low
  let spanHours = 1;
  if (best.tier !== 'unsuitable') {
    const nextIdx = candidates.findIndex((c) => c.index === best.index + 1);
    if (nextIdx >= 0) {
      const next = candidates[nextIdx];
      const expectedNextHour = (best.hour + 1) % 24;
      if (
        next.hour === expectedNextHour &&
        next.tier === best.tier &&
        next.metrics.compositeScore <= best.metrics.compositeScore * 1.15 + 3
      ) {
        spanHours = 2;
      }
    }
  }

  const windowLabel = `${formatHour12(best.hour)}–${formatHour12(best.hour + spanHours)}`;
  const concentrationSummary = formatConcentrationSummary(best.metrics);
  const shiftedForSecondaryPollutant =
    rawMinPm25Candidate.index !== best.index &&
    rawMinPm25Candidate.tier !== best.tier &&
    tierRank(best.tier) < tierRank(rawMinPm25Candidate.tier);

  const secondaryNote = shiftedForSecondaryPollutant
    ? ` Shifted away from ${formatHour12(rawMinPm25Candidate.hour)} despite lower raw PM2.5 because secondary pollutants (O₃/NO₂/PM10) peaked then.`
    : '';

  const currentComparison =
    currentPm25 !== null
      ? best.metrics.pm25 < currentPm25
        ? `Forecast PM2.5 drops from ${currentPm25} µg/m³ now to ~${Math.round(best.metrics.pm25)} µg/m³ during ${windowLabel}.`
        : `Current PM2.5 is ${currentPm25} µg/m³ with ~${Math.round(best.metrics.pm25)} µg/m³ forecast around ${windowLabel}.`
      : `Forecast PM2.5 reaches ~${Math.round(best.metrics.pm25)} µg/m³ around ${windowLabel}.`;

  const vulnerabilityNote = isVulnerableHousehold
    ? ` Stricter thresholds applied for household vulnerability (${vulnerabilityReasons.join(', ')}).`
    : '';

  const whoCaveat =
    best.metrics.pm25 > 15
      ? ' Levels still exceed the WHO 24-hr guideline (15 µg/m³), so keep airing brief and resume filtration afterward.'
      : ' Near WHO 24-hr guideline (15 µg/m³); avoid busy roadway-facing windows.';

  const saferTimeWindowLabel =
    best.tier !== 'unsuitable' || (currentPm25 !== null && best.metrics.pm25 < currentPm25 && best.metrics.pm25 <= 120)
      ? `${windowLabel} (${concentrationSummary}${best.metrics.pm25 > 15 ? ' — still above WHO 24-hr guideline' : ''})`
      : undefined;

  if (best.tier === 'unsuitable') {
    const warning = `No suitable routine outdoor ventilation window found in the next 24h (lowest forecast trough: ${windowLabel}, PM2.5 ≈ ${Math.round(
      best.metrics.pm25
    )} µg/m³).`;
    const routineVentilationGuidance = `Pause routine wide-open outdoor airing today. However, do not seal occupied rooms indefinitely—if indoor stuffiness builds during extended occupancy, limit fresh-air exchange to a brief 5–10 minute controlled opening during the lowest forecast trough (${windowLabel}) away from traffic corridors while running HEPA filtration on High (only reference indoor CO₂ if directly measured).`;

    const buildUnsuitableSlot = (slot: VentilationSlotKey) => {
      if (slot === best.slot) {
        return `No suitable open-window period forecast (${concentrationSummary}). Avoid indefinite room sealing—if brief fresh air is needed, restrict to 5–10 mins around ${windowLabel} away from roadways and re-seal with HEPA filtration.`;
      }
      return `Keep exterior windows closed during ${slot} pollution buildup. Rely on HEPA filtration and wait for source-control exhaust only if cooking or smoke occurs indoors.`;
    };

    return {
      status: 'no_suitable_window',
      headline: 'No Suitable Outdoor Ventilation Window Forecast',
      windowLabel,
      recommendedDurationMinutes: null,
      targetSlot: best.slot,
      forecastMetrics: best.metrics,
      concentrationSummary,
      currentPm25,
      isVulnerableHousehold,
      vulnerabilityReasons,
      explanation: `${currentComparison} Even the lowest forecast period remains too elevated for routine open-window ventilation.${vulnerabilityNote}${secondaryNote}`,
      warning,
      routineVentilationGuidance,
      sourceControlGuidance,
      slotAdvice: {
        morning: buildUnsuitableSlot('morning'),
        afternoon: buildUnsuitableSlot('afternoon'),
        evening: buildUnsuitableSlot('evening'),
      },
      checklistAction: `Maintain filtration instead of routine airing; if needed, limit fresh air to 5–10 min around ${windowLabel} trough`,
      saferTimeWindowLabel,
      dataDisclaimer,
    };
  }

  const isRecommended = best.tier === 'suitable';
  const duration = isRecommended ? { min: 15, max: 20 } : { min: 5, max: 10 };
  const status: VentilationPlanStatus = isRecommended ? 'recommended_window' : 'caution_window';
  const headline = isRecommended
    ? `Recommended Airing Window: ${windowLabel}`
    : `Caution — Brief Airing Window Only: ${windowLabel}`;

  const routineVentilationGuidance = `Schedule routine cross-ventilation for ${duration.min}–${duration.max} minutes during ${windowLabel} (${concentrationSummary}), then close exterior windows and run HEPA filtration on High for 15–20 minutes to scrub infiltrated particles. Avoid sealing rooms indefinitely; keep mechanical source exhaust separate if cooking or smoke occurs outside this window.`;

  const explanation = `${currentComparison}${whoCaveat}${vulnerabilityNote}${secondaryNote}`;

  const makeSlotAdvice = (slot: VentilationSlotKey) => {
    if (slot === best.slot) {
      return isRecommended
        ? `Best forecast window (${windowLabel}, ${concentrationSummary}): open opposing windows for ${duration.min}–${duration.max} mins for fresh-air exchange, then re-seal and run HEPA filtration.`
        : `Marginal lower-pollution trough (${windowLabel}, ${concentrationSummary}): keep any outdoor airing brief (${duration.min}–${duration.max} mins) away from traffic corridors, then resume HEPA filtration.`;
    }
    if (slot === 'morning') {
      return `Keep exterior windows closed during morning buildup; schedule routine outdoor-air exchange for the lower-pollution ${windowLabel} window instead.`;
    }
    if (slot === 'afternoon') {
      return `Skip fixed midday airing today—keep windows sealed this afternoon and schedule routine outdoor-air exchange for ${windowLabel} (${concentrationSummary}).`;
    }
    return `Seal exterior windows ahead of evening traffic/inversion unless your forecast airing window (${windowLabel}) falls in this period.`;
  };

  return {
    status,
    headline,
    windowLabel,
    recommendedDurationMinutes: duration,
    targetSlot: best.slot,
    forecastMetrics: best.metrics,
    concentrationSummary,
    currentPm25,
    isVulnerableHousehold,
    vulnerabilityReasons,
    explanation,
    warning: isRecommended
      ? null
      : `Elevated multi-pollutant levels persist; keep outdoor airing brief (${duration.min}–${duration.max} mins) around ${windowLabel} only.`,
    routineVentilationGuidance,
    sourceControlGuidance,
    slotAdvice: {
      morning: makeSlotAdvice('morning'),
      afternoon: makeSlotAdvice('afternoon'),
      evening: makeSlotAdvice('evening'),
    },
    checklistAction: `Air rooms briefly (${duration.min}–${duration.max} mins) during forecast lower-pollution window (${windowLabel}), then re-seal`,
    saferTimeWindowLabel,
    dataDisclaimer,
  };
}
