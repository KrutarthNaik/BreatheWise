import { AirQualityData } from '../types/airQuality';
import { HouseholdProfile } from '../types/profile';

export type CommutePlannerStatus =
  | 'comparison_ready'
  | 'high_pollution_caution'
  | 'stale_forecast'
  | 'insufficient_forecast';

export interface CommuteWindowOption {
  id: string;
  departureMin: number;
  endMin: number;
  departureTimeLabel: string;
  windowRangeLabel: string;
  offsetMinutes: number;
  offsetLabel: string;
  isSelected: boolean;
  tag?: string;
  coveredMinutes: number;
  tripDurationMinutes: number;
  coverageRatio: number;
  isComparable: boolean;
  spannedHoursCount: number;
  crossesMidnight: boolean;
  meanPm25: number | null;
  meanPm10: number | null;
  meanNo2: number | null;
  meanO3: number | null;
  ambientPm25TimeIndex: number | null;
  rank: number | null;
}

export interface CommuteComparisonResult {
  status: CommutePlannerStatus;
  selectedDepartureTime: string;
  tripDurationMinutes: number;
  commuteMode: HouseholdProfile['commuteMode'];
  headline: string;
  explanation: string;
  warning: string | null;
  selectedWindow: CommuteWindowOption | null;
  recommendedWindow: CommuteWindowOption | null;
  relativeIndexReductionPercent: number | null;
  windowsChronological: CommuteWindowOption[];
  rankedWindows: CommuteWindowOption[];
  modePrecautions: string[];
  modeEmissionNote: string;
  isVulnerableHousehold: boolean;
  vulnerabilityReasons: string[];
  vulnerabilityAdvisory: string | null;
  indexMethodologyNote: string;
  dataDisclaimer: string;
}

const FORECAST_STALE_MS = 15 * 60 * 1000;
const TIME_HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

interface ForecastSlot {
  startMin: number;
  endMin: number;
  pm25: number;
  pm10: number | null;
  no2: number | null;
  o3: number | null;
}

export function getDefaultDepartureTime(commuteTiming?: HouseholdProfile['commuteTiming']): string {
  switch (commuteTiming) {
    case 'early_morning':
      return '06:00';
    case 'midday':
      return '12:30';
    case 'evening':
      return '17:30';
    case 'night':
      return '20:30';
    case 'flexible':
      return '09:00';
    case 'morning':
    default:
      return '08:30';
  }
}

export function parseLocalIsoToMinutes(rawTime: unknown): number | null {
  if (typeof rawTime !== 'string' || !rawTime.trim()) return null;
  const match = rawTime.trim().match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!match) return null;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const hour = Number.parseInt(match[4], 10);
  const minute = Number.parseInt(match[5], 10);
  if (
    !Number.isFinite(year) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }
  return Math.round(Date.UTC(year, month - 1, day, hour, minute) / 60000);
}

function getValidNonNegative(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function formatMinuteOfDay12(minuteOfDay: number): string {
  const normalized = ((minuteOfDay % 1440) + 1440) % 1440;
  const hour24 = Math.floor(normalized / 60);
  const minute = normalized % 60;
  const suffix = hour24 >= 12 ? 'PM' : 'AM';
  const h12 = hour24 % 12 || 12;
  return `${h12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

function formatWindowRange(
  startMin: number,
  endMin: number,
  referenceDayIndex: number
): { departureTimeLabel: string; windowRangeLabel: string; crossesMidnight: boolean } {
  const startDay = Math.floor(startMin / 1440);
  const endInclusiveDay = Math.floor(Math.max(startMin, endMin - 1) / 1440);
  const crossesMidnight = startDay !== endInclusiveDay;
  const startNextDayBadge = startDay > referenceDayIndex ? ' (+1d)' : '';
  const endNextDayBadge = endInclusiveDay > referenceDayIndex && !startNextDayBadge ? ' (+1d)' : startNextDayBadge;
  const departureTimeLabel = `${formatMinuteOfDay12(startMin)}${startNextDayBadge}`;
  const windowRangeLabel = `${formatMinuteOfDay12(startMin)} – ${formatMinuteOfDay12(endMin)}${endNextDayBadge}`;
  return { departureTimeLabel, windowRangeLabel, crossesMidnight };
}

function formatOffsetLabel(offsetMinutes: number): string {
  if (offsetMinutes === 0) return 'Selected time';
  const sign = offsetMinutes > 0 ? '+' : '−';
  const abs = Math.abs(offsetMinutes);
  if (abs >= 60 && abs % 60 === 0) {
    return `${sign}${abs / 60}h`;
  }
  if (abs > 60) {
    return `${sign}${Math.floor(abs / 60)}h ${abs % 60}m`;
  }
  return `${sign}${abs}m`;
}

function getVulnerabilityReasons(profile?: HouseholdProfile): string[] {
  const reasons: string[] = [];
  if (profile?.hasChildren) reasons.push('children/infants');
  if (profile?.hasElderly) reasons.push('seniors (60+)');
  if (profile?.hasAsthmaOrRespiratory) reasons.push('asthma/respiratory history');
  return reasons;
}

export function getModePrecautions(
  commuteMode: HouseholdProfile['commuteMode'],
  meanPm25: number | null,
  tripDurationMinutes: number
): { precautions: string[]; emissionNote: string } {
  const isElevated = meanPm25 === null || meanPm25 > 60;
  const isLongTrip = tripDurationMinutes >= 60;

  switch (commuteMode) {
    case 'two_wheeler':
      return {
        precautions: [
          'Two-wheeler riders travel directly inside roadside tailpipe plumes: wear a snugly sealed N95 or FFP2 respirator beneath your helmet (loose cloth or surgical masks leak unfiltered particulates).',
          isElevated
            ? 'Replace damp or loosened respirators mid-week and avoid heavy congested junctions when departure flexibility exists.'
            : 'Keep respirator nose-bridge pinched tight near diesel intersections.',
          ...(isLongTrip
            ? ['For multi-hour rides (>60 min), keep spare N95 respirators in a sealed pouch in case sweat/moisture reduces seal integrity.']
            : []),
        ],
        emissionNote: 'Community note: Solo motorized two-wheelers still contribute tailpipe emissions; metro or shared electric transit reduces ambient street pollution.',
      };
    case 'open_auto':
      return {
        precautions: [
          'Open auto-rickshaws / e-rickshaws have zero cabin particle filtration: wear a well-fitted N95/FFP2 respirator throughout the trip.',
          'Sit on the curb/passenger side away from overtaking diesel exhaust pipes whenever safe.',
          ...(isElevated
            ? ['Keep plastic side curtains rolled if weather allows and maintain a snug respirator seal during stop-and-go traffic.']
            : []),
        ],
        emissionNote: 'Community note: Electric e-rickshaws eliminate direct roadside tailpipe exhaust compared with petrol/CNG autos.',
      };
    case 'walking_cycling':
      return {
        precautions: [
          'Brisk walking or cycling increases breathing rate compared with seated travel: avoid strenuous exertion during peak pollution hours and shift departures to lower-PM2.5 windows.',
          isElevated
            ? 'Wear a low-breathing-resistance N95/FFP2 respirator and choose interior neighborhood lanes or parks separated from major truck arteries.'
            : 'Choose greener side streets back from busy road curbs to avoid immediate exhaust plumes.',
        ],
        emissionNote: 'Community emission benefit: Zero-emission active travel adds zero roadside tailpipe particulates to neighborhood air.',
      };
    case 'metro_bus':
      return {
        precautions: [
          'Your outdoor wait, station transfer, and last-mile walk often dominate particulate contact: wear a snug N95/FFP2 respirator during outdoor platform waits and street transfers.',
          'Wait away from idling bus tailpipes at terminals; board enclosed AC coaches when available.',
        ],
        emissionNote: 'Community emission benefit: Electric metro and public transit avoid direct per-passenger tailpipe PM2.5 and NO₂ compared with private cars.',
      };
    case 'car_cab':
      return {
        precautions: [
          'Keep car windows fully closed and set climate control to INTERNAL RECIRCULATION (rather than fresh-air intake) to limit roadside PM2.5 entering the cabin.',
          'Service cabin air filters regularly; recirculated cabin CO₂ can build up with multiple passengers on long trips, so briefly crack windows only during lower-traffic stretches if stuffiness develops.',
        ],
        emissionNote: 'Community note: Fuel-powered cars shield riders somewhat inside a sealed cabin, yet still emit roadside NO₂/exhaust outdoors unless electric or shared.',
      };
    case 'wfh':
    default:
      return {
        precautions: [
          'Minimal routine outdoor transit exposure on work-from-home days—shift any essential local errands to the lowest-PM2.5 window in the comparison chart.',
          'Maintain indoor source control (kitchen exhaust during cooking, zero indoor incense/smoke) and HEPA filtration indoors.',
        ],
        emissionNote: 'Community emission benefit: Avoiding daily motorized trips directly prevents commuting tailpipe emissions.',
      };
  }
}

function evaluateCandidateWindow(params: {
  id: string;
  departureMin: number;
  tripDurationMinutes: number;
  offsetMinutes: number;
  isSelected: boolean;
  tag?: string;
  slots: ForecastSlot[];
  referenceDayIndex: number;
}): CommuteWindowOption {
  const { id, departureMin, tripDurationMinutes, offsetMinutes, isSelected, tag, slots, referenceDayIndex } = params;
  const endMin = departureMin + tripDurationMinutes;

  let coveredMinutes = 0;
  let pm25TimeIndex = 0;
  let pm10Weighted = 0;
  let pm10Minutes = 0;
  let no2Weighted = 0;
  let no2Minutes = 0;
  let o3Weighted = 0;
  let o3Minutes = 0;
  let spannedHoursCount = 0;

  for (const slot of slots) {
    const overlapStart = Math.max(departureMin, slot.startMin);
    const overlapEnd = Math.min(endMin, slot.endMin);
    const overlapMin = overlapEnd - overlapStart;
    if (overlapMin <= 0) continue;

    spannedHoursCount += 1;
    coveredMinutes += overlapMin;
    pm25TimeIndex += slot.pm25 * (overlapMin / 60);

    if (slot.pm10 !== null) {
      pm10Weighted += slot.pm10 * overlapMin;
      pm10Minutes += overlapMin;
    }
    if (slot.no2 !== null) {
      no2Weighted += slot.no2 * overlapMin;
      no2Minutes += overlapMin;
    }
    if (slot.o3 !== null) {
      o3Weighted += slot.o3 * overlapMin;
      o3Minutes += overlapMin;
    }
  }

  const coverageRatio = tripDurationMinutes > 0 ? Math.min(1, coveredMinutes / tripDurationMinutes) : 0;
  const isComparable = tripDurationMinutes > 0 && coveredMinutes >= tripDurationMinutes;
  const meanPm25 = coveredMinutes > 0 ? Math.round(((pm25TimeIndex * 60) / coveredMinutes) * 10) / 10 : null;
  const ambientPm25TimeIndex = coveredMinutes > 0 ? Math.round(pm25TimeIndex * 10) / 10 : null;

  const { departureTimeLabel, windowRangeLabel, crossesMidnight } = formatWindowRange(
    departureMin,
    endMin,
    referenceDayIndex
  );

  return {
    id,
    departureMin,
    endMin,
    departureTimeLabel,
    windowRangeLabel,
    offsetMinutes,
    offsetLabel: formatOffsetLabel(offsetMinutes),
    isSelected,
    tag,
    coveredMinutes,
    tripDurationMinutes,
    coverageRatio: Math.round(coverageRatio * 100) / 100,
    isComparable,
    spannedHoursCount,
    crossesMidnight,
    meanPm25,
    meanPm10: pm10Minutes > 0 ? Math.round((pm10Weighted / pm10Minutes) * 10) / 10 : null,
    meanNo2: no2Minutes > 0 ? Math.round((no2Weighted / no2Minutes) * 10) / 10 : null,
    meanO3: o3Minutes > 0 ? Math.round((o3Weighted / o3Minutes) * 10) / 10 : null,
    ambientPm25TimeIndex,
    rank: null,
  };
}

function buildDataDisclaimer(airQuality?: AirQualityData | null): string {
  if (airQuality?.isFallback) {
    return 'Calculated from the simulated winter smog demonstration forecast (not live Open-Meteo model output or official CPCB ground sensors).';
  }
  if (airQuality?.isStale) {
    return 'Calculated from expired cached Open-Meteo dispersion forecasts (>15 min old; not live or official CPCB sensor readings).';
  }
  return 'Calculated from Open-Meteo regional atmospheric dispersion forecasts (Copernicus CAMS & NOAA GFS, ~11 km grid), not official CPCB roadside ground sensors.';
}

const INDEX_METHODOLOGY_NOTE =
  'Ambient PM2.5-Time Index (Σ forecast PM2.5 × overlapped trip hours, in µg/m³·hr) compares ambient neighborhood model concentration across departure times. It is NOT measured personal exposure, roadside tailpipe concentration, or inhaled respiratory dose.';

/**
 * Deterministic smart commute departure comparison across Open-Meteo hourly forecasts.
 */
export function buildCommuteComparisonPlan(
  airQuality?: AirQualityData | null,
  profile?: HouseholdProfile,
  options?: {
    departureTimeHHMM?: string;
    tripDurationMinutes?: number;
    commuteMode?: HouseholdProfile['commuteMode'];
    now?: Date;
  }
): CommuteComparisonResult {
  const refNow = options?.now ?? new Date();
  const commuteMode = options?.commuteMode ?? profile?.commuteMode ?? 'metro_bus';
  const rawDuration = options?.tripDurationMinutes ?? profile?.commuteDurationMinutes ?? 45;
  const tripDurationMinutes = Number.isFinite(rawDuration) ? Math.min(240, Math.max(0, Math.round(rawDuration))) : 45;

  const rawDeparture = options?.departureTimeHHMM ?? profile?.preferredDepartureTime;
  const selectedDepartureTime =
    typeof rawDeparture === 'string' && TIME_HHMM_RE.test(rawDeparture.trim())
      ? rawDeparture.trim()
      : getDefaultDepartureTime(profile?.commuteTiming);

  const vulnerabilityReasons = getVulnerabilityReasons(profile);
  const isVulnerableHousehold = vulnerabilityReasons.length > 0;
  const currentPm25 = getValidNonNegative(airQuality?.current?.pm2_5);
  const { precautions: modePrecautions, emissionNote: modeEmissionNote } = getModePrecautions(
    commuteMode,
    currentPm25,
    tripDurationMinutes
  );
  const vulnerabilityAdvisory = isVulnerableHousehold
    ? `Household includes ${vulnerabilityReasons.join(', ')}: apply stricter particulate caution (>60 µg/m³) when scheduling commutes or school drops, and avoid prolonged high-exertion outdoor transit without fitted respiratory protection.`
    : null;
  const dataDisclaimer = buildDataDisclaimer(airQuality);

  const isExpiredTimestamp = Boolean(
    airQuality &&
      !airQuality.isFallback &&
      typeof airQuality.fetchedAtMs === 'number' &&
      Number.isFinite(airQuality.fetchedAtMs) &&
      refNow.getTime() - airQuality.fetchedAtMs >= FORECAST_STALE_MS
  );

  if (airQuality && (airQuality.isStale || isExpiredTimestamp)) {
    return {
      status: 'stale_forecast',
      selectedDepartureTime,
      tripDurationMinutes,
      commuteMode,
      headline: 'Cached Forecast Expired — Refresh Before Comparing Departures',
      explanation:
        'Cached Open-Meteo hourly forecasts are older than 15 minutes and may no longer reflect current roadside dispersion. Refresh live model data to compare departure windows accurately.',
      warning: 'Stale forecast data cannot provide reliable departure window rankings.',
      selectedWindow: null,
      recommendedWindow: null,
      relativeIndexReductionPercent: null,
      windowsChronological: [],
      rankedWindows: [],
      modePrecautions,
      modeEmissionNote,
      isVulnerableHousehold,
      vulnerabilityReasons,
      vulnerabilityAdvisory,
      indexMethodologyNote: INDEX_METHODOLOGY_NOTE,
      dataDisclaimer,
    };
  }

  if (tripDurationMinutes <= 0) {
    return {
      status: 'insufficient_forecast',
      selectedDepartureTime,
      tripDurationMinutes,
      commuteMode,
      headline: 'No Outdoor Trip Duration Configured',
      explanation:
        'Current commute duration is 0 minutes. Increase trip duration above 0 minutes (or select a travel mode) to compare hourly departure windows.',
      warning: null,
      selectedWindow: null,
      recommendedWindow: null,
      relativeIndexReductionPercent: null,
      windowsChronological: [],
      rankedWindows: [],
      modePrecautions,
      modeEmissionNote,
      isVulnerableHousehold,
      vulnerabilityReasons,
      vulnerabilityAdvisory,
      indexMethodologyNote: INDEX_METHODOLOGY_NOTE,
      dataDisclaimer,
    };
  }

  // Extract valid hourly forecast slots sorted ascending by timestamp
  const times = airQuality?.hourly?.time ?? [];
  const pm25Series = airQuality?.hourly?.pm2_5 ?? [];
  const pm10Series = airQuality?.hourly?.pm10 ?? [];
  const no2Series = airQuality?.hourly?.nitrogen_dioxide ?? [];
  const o3Series = airQuality?.hourly?.ozone ?? [];

  const slotMap = new Map<number, ForecastSlot>();
  const count = Math.min(times.length, pm25Series.length);
  for (let i = 0; i < count; i++) {
    const startMin = parseLocalIsoToMinutes(times[i]);
    const pm25 = getValidNonNegative(pm25Series[i]);
    if (startMin === null || pm25 === null) continue;
    if (!slotMap.has(startMin)) {
      slotMap.set(startMin, {
        startMin,
        endMin: startMin + 60,
        pm25,
        pm10: getValidNonNegative(pm10Series[i]),
        no2: getValidNonNegative(no2Series[i]),
        o3: getValidNonNegative(o3Series[i]),
      });
    }
  }

  const slots = Array.from(slotMap.values()).sort((a, b) => a.startMin - b.startMin);
  if (!airQuality || slots.length === 0) {
    return {
      status: 'insufficient_forecast',
      selectedDepartureTime,
      tripDurationMinutes,
      commuteMode,
      headline: 'Hourly Forecast Unavailable for Commute Comparison',
      explanation:
        'Hourly PM2.5 forecast data is currently missing, so departure windows cannot be compared reliably.',
      warning: 'Insufficient hourly forecast coverage to rank departure windows.',
      selectedWindow: null,
      recommendedWindow: null,
      relativeIndexReductionPercent: null,
      windowsChronological: [],
      rankedWindows: [],
      modePrecautions,
      modeEmissionNote,
      isVulnerableHousehold,
      vulnerabilityReasons,
      vulnerabilityAdvisory,
      indexMethodologyNote: INDEX_METHODOLOGY_NOTE,
      dataDisclaimer,
    };
  }

  const firstForecastMin = slots[0].startMin;
  const lastForecastEndMin = slots[slots.length - 1].endMin;
  const referenceDayIndex = Math.floor(firstForecastMin / 1440);

  const [depH, depM] = selectedDepartureTime.split(':').map((p) => Number.parseInt(p, 10));
  const sameDayAnchor = referenceDayIndex * 1440 + depH * 60 + depM;
  let selectedStartMin = sameDayAnchor;
  if (selectedStartMin < firstForecastMin) {
    const nextDayAnchor = sameDayAnchor + 1440;
    if (nextDayAnchor < lastForecastEndMin || sameDayAnchor + tripDurationMinutes <= firstForecastMin) {
      selectedStartMin = nextDayAnchor;
    }
  }

  // Generate candidate departure windows around the user's selected departure
  const candidateStarts = new Map<number, { offsetMinutes: number; isSelected: boolean; tag?: string }>();
  candidateStarts.set(selectedStartMin, { offsetMinutes: 0, isSelected: true });

  for (const offset of [-120, -60, -30, 30, 60, 120, 180]) {
    const candidateMin = selectedStartMin + offset;
    if (candidateMin >= firstForecastMin && candidateMin < lastForecastEndMin && !candidateStarts.has(candidateMin)) {
      candidateStarts.set(candidateMin, { offsetMinutes: offset, isSelected: false });
    }
  }

  // Also check every forecast hour across the horizon to find the lowest comparable 24h departure window
  let bestGlobalStart: number | null = null;
  let bestGlobalIndex = Infinity;
  for (const slot of slots) {
    const candidateMin = slot.startMin;
    const probe = evaluateCandidateWindow({
      id: `probe-${candidateMin}`,
      departureMin: candidateMin,
      tripDurationMinutes,
      offsetMinutes: candidateMin - selectedStartMin,
      isSelected: candidateMin === selectedStartMin,
      slots,
      referenceDayIndex,
    });
    if (probe.isComparable && probe.ambientPm25TimeIndex !== null && probe.ambientPm25TimeIndex < bestGlobalIndex) {
      bestGlobalIndex = probe.ambientPm25TimeIndex;
      bestGlobalStart = candidateMin;
    }
  }

  if (bestGlobalStart !== null) {
    const alreadyCoveredNearby = Array.from(candidateStarts.keys()).some(
      (existingMin) => Math.abs(existingMin - bestGlobalStart!) < 30
    );
    if (!alreadyCoveredNearby) {
      candidateStarts.set(bestGlobalStart, {
        offsetMinutes: bestGlobalStart - selectedStartMin,
        isSelected: false,
        tag: 'Lowest in 24h',
      });
    }
  }

  // Also make sure if selected departure falls outside the horizon cleanly, we still include comparable horizon samples
  const hasComparableCandidate = Array.from(candidateStarts.keys()).some((m) => {
    const probe = evaluateCandidateWindow({
      id: `chk-${m}`,
      departureMin: m,
      tripDurationMinutes,
      offsetMinutes: m - selectedStartMin,
      isSelected: false,
      slots,
      referenceDayIndex,
    });
    return probe.isComparable;
  });

  if (!hasComparableCandidate) {
    for (let i = 0; i < slots.length && candidateStarts.size < 8; i += 3) {
      const m = slots[i].startMin;
      if (!candidateStarts.has(m)) {
        candidateStarts.set(m, { offsetMinutes: m - selectedStartMin, isSelected: false });
      }
    }
  }

  const allWindows: CommuteWindowOption[] = Array.from(candidateStarts.entries()).map(([depMin, meta]) =>
    evaluateCandidateWindow({
      id: `win-${depMin}`,
      departureMin: depMin,
      tripDurationMinutes,
      offsetMinutes: meta.offsetMinutes,
      isSelected: meta.isSelected,
      tag: meta.tag,
      slots,
      referenceDayIndex,
    })
  );

  // Rank strictly among fully comparable (100% forecast coverage) windows
  const comparableWindows = allWindows
    .filter((w) => w.isComparable && w.ambientPm25TimeIndex !== null)
    .sort((a, b) => {
      const idxDiff = (a.ambientPm25TimeIndex ?? Infinity) - (b.ambientPm25TimeIndex ?? Infinity);
      if (Math.abs(idxDiff) > 0.05) return idxDiff;
      const secA = (a.meanNo2 ?? 0) * 0.35 + (a.meanO3 ?? 0) * 0.4 + (a.meanPm10 ?? 0) * 0.15;
      const secB = (b.meanNo2 ?? 0) * 0.35 + (b.meanO3 ?? 0) * 0.4 + (b.meanPm10 ?? 0) * 0.15;
      if (Math.abs(secA - secB) > 0.05) return secA - secB;
      return Math.abs(a.offsetMinutes) - Math.abs(b.offsetMinutes);
    });

  comparableWindows.forEach((w, idx) => {
    w.rank = idx + 1;
  });

  const windowsChronological = [...allWindows].sort((a, b) => a.departureMin - b.departureMin);
  const selectedWindow = windowsChronological.find((w) => w.isSelected) ?? null;
  const recommendedWindow = comparableWindows[0] ?? null;

  if (!recommendedWindow) {
    return {
      status: 'insufficient_forecast',
      selectedDepartureTime,
      tripDurationMinutes,
      commuteMode,
      headline: 'Insufficient Forecast Horizon for Full Trip Comparison',
      explanation: `Available hourly forecast covers fewer than ${tripDurationMinutes} contiguous minutes for any candidate departure window, so comparable ranking is unavailable.`,
      warning: `No candidate window has 100% forecast coverage for a ${tripDurationMinutes}-minute trip.`,
      selectedWindow,
      recommendedWindow: null,
      relativeIndexReductionPercent: null,
      windowsChronological,
      rankedWindows: [],
      modePrecautions,
      modeEmissionNote,
      isVulnerableHousehold,
      vulnerabilityReasons,
      vulnerabilityAdvisory,
      indexMethodologyNote: INDEX_METHODOLOGY_NOTE,
      dataDisclaimer,
    };
  }

  let relativeIndexReductionPercent: number | null = null;
  if (
    selectedWindow?.isComparable &&
    selectedWindow.ambientPm25TimeIndex !== null &&
    selectedWindow.ambientPm25TimeIndex > 0 &&
    recommendedWindow.ambientPm25TimeIndex !== null &&
    recommendedWindow.ambientPm25TimeIndex < selectedWindow.ambientPm25TimeIndex
  ) {
    relativeIndexReductionPercent = Math.round(
      ((selectedWindow.ambientPm25TimeIndex - recommendedWindow.ambientPm25TimeIndex) /
        selectedWindow.ambientPm25TimeIndex) *
        100
    );
  }

  const thresholdPm25 = isVulnerableHousehold ? 60 : 90;
  const recMeanPm25 = recommendedWindow.meanPm25 ?? 0;
  const isHighPollutionCaution = recMeanPm25 > thresholdPm25;
  const status: CommutePlannerStatus = isHighPollutionCaution ? 'high_pollution_caution' : 'comparison_ready';

  const modePrecautionsForRec = getModePrecautions(commuteMode, recommendedWindow.meanPm25, tripDurationMinutes);

  const selectedPartialWarning =
    selectedWindow && !selectedWindow.isComparable
      ? `Your selected departure (${selectedWindow.windowRangeLabel}) has partial forecast coverage (${Math.round(
          selectedWindow.coverageRatio * 100
        )}% of ${tripDurationMinutes} min) and is excluded from comparable rankings.`
      : null;

  const warning = isHighPollutionCaution
    ? `Elevated particulate caution: even the lowest comparable window (${recommendedWindow.windowRangeLabel}) averages ~${recommendedWindow.meanPm25} µg/m³ PM2.5.${
        selectedPartialWarning ? ` ${selectedPartialWarning}` : ''
      }`
    : selectedPartialWarning;

  const headline =
    selectedWindow && selectedWindow.id === recommendedWindow.id
      ? `Selected Departure Is Lowest Comparable Option (${recommendedWindow.windowRangeLabel})`
      : `Lower-Pollution Departure Window: ${recommendedWindow.windowRangeLabel}`;

  const spanNote =
    recommendedWindow.spannedHoursCount > 1
      ? ` (integrated across ${recommendedWindow.spannedHoursCount} forecast hours${
          recommendedWindow.crossesMidnight ? ', spanning midnight' : ''
        })`
      : '';

  const diffNote =
    relativeIndexReductionPercent !== null && relativeIndexReductionPercent > 0 && selectedWindow
      ? ` Shifting from ${selectedWindow.departureTimeLabel} lowers the modeled Ambient PM2.5-Time Index by ~${relativeIndexReductionPercent}% (${selectedWindow.ambientPm25TimeIndex} → ${recommendedWindow.ambientPm25TimeIndex} µg/m³·hr).`
      : '';

  const explanation = `Across ${comparableWindows.length} comparable departure windows for a ${tripDurationMinutes}-minute trip${spanNote}, ${recommendedWindow.windowRangeLabel} yields the lowest Ambient PM2.5-Time Index (${recommendedWindow.ambientPm25TimeIndex} µg/m³·hr; mean ~${recommendedWindow.meanPm25} µg/m³).${diffNote}`;

  return {
    status,
    selectedDepartureTime,
    tripDurationMinutes,
    commuteMode,
    headline,
    explanation,
    warning,
    selectedWindow,
    recommendedWindow,
    relativeIndexReductionPercent,
    windowsChronological,
    rankedWindows: comparableWindows,
    modePrecautions: modePrecautionsForRec.precautions,
    modeEmissionNote: modePrecautionsForRec.emissionNote,
    isVulnerableHousehold,
    vulnerabilityReasons,
    vulnerabilityAdvisory,
    indexMethodologyNote: INDEX_METHODOLOGY_NOTE,
    dataDisclaimer,
  };
}
