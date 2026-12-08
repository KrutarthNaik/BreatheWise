import { DailyPollutionObservation, ImpactActionLog } from '../types/impact';
import {
  formatLocalDateKey,
  getFamilyPlanCompleted,
  getRoutineCompletedForDate,
} from '../services/storage';

export interface WeeklyDaySummary {
  dateKey: string;
  shortLabel: string;
  observation: DailyPollutionObservation | null;
  meanPm25: number | null;
  personalActionsCount: number;
  completedPersonalCount: number;
  communityActionsCount: number;
  completedCommunityCount: number;
  routineCompletionsCount: number;
  familyPlanCompletionsCount: number;
  checklistCompletionsCount: number;
  totalCompletedPrecautions: number;
  isActiveDay: boolean;
}

export interface WeeklyWindowTotals {
  startDateKey: string;
  endDateKey: string;
  recordedObservationDays: number;
  missingObservationDays: number;
  weeklyMeanPm25: number | null;
  peakObservationDay: { dateKey: string; meanPm25: number; city: string } | null;
  lowestObservationDay: { dateKey: string; meanPm25: number; city: string } | null;
  personalActionsCount: number;
  completedPersonalCount: number;
  communityActionsCount: number;
  completedCommunityCount: number;
  routineCompletionsCount: number;
  familyPlanCompletionsCount: number;
  checklistCompletionsCount: number;
  totalCompletedPrecautions: number;
  activeDaysCount: number;
  days: WeeklyDaySummary[];
}

export interface WeeklyPollutionComparison {
  available: boolean;
  currentObservedDays: number;
  previousObservedDays: number;
  deltaPm25: number | null;
  direction: 'higher' | 'lower' | 'similar' | null;
  summary: string;
}

export interface WeeklyPrecautionComparison {
  available: boolean;
  currentTotalCompleted: number;
  previousTotalCompleted: number;
  deltaTotalCompleted: number;
  personalDelta: number;
  communityDelta: number;
  checklistDelta: number;
  activeDaysDelta: number;
  summary: string;
}

export interface WeeklyCleanAirInsights {
  currentWeek: WeeklyWindowTotals;
  previousWeek: WeeklyWindowTotals;
  pollutionComparison: WeeklyPollutionComparison;
  precautionComparison: WeeklyPrecautionComparison;
  suggestions: string[];
  disclaimer: string;
}

export interface WeeklyInsightsInput {
  observations: DailyPollutionObservation[];
  impactLogs: ImpactActionLog[];
  getRoutineForDate?: (dateKey: string) => Record<string, boolean>;
  getFamilyForDate?: (dateKey: string) => Record<string, boolean>;
  referenceDate?: Date;
}

const MIN_OBSERVATION_DAYS_FOR_TREND = 3;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function countTrueFlags(map?: Record<string, boolean> | null): number {
  if (!map || typeof map !== 'object') return 0;
  let count = 0;
  for (const val of Object.values(map)) {
    if (val === true) count += 1;
  }
  return count;
}

function getDateKeyShift(referenceDate: Date, deltaDays: number): { dateKey: string; shortLabel: string } {
  const dt = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate() + deltaDays
  );
  const dateKey = formatLocalDateKey(dt);
  const shortLabel = `${WEEKDAYS[dt.getDay()]} ${dt.getMonth() + 1}/${dt.getDate()}`;
  return { dateKey, shortLabel };
}

function resolveLogDateKey(log: ImpactActionLog, fallbackDateKey: string): string {
  if (typeof log.completedAt === 'string' && !Number.isNaN(Date.parse(log.completedAt))) {
    return formatLocalDateKey(new Date(log.completedAt));
  }
  if (typeof log.recordedDateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(log.recordedDateKey)) {
    return log.recordedDateKey;
  }
  if (typeof log.createdAtIso === 'string' && !Number.isNaN(Date.parse(log.createdAtIso))) {
    return formatLocalDateKey(new Date(log.createdAtIso));
  }
  return fallbackDateKey;
}

function isUserActiveLog(log: ImpactActionLog): boolean {
  if (!log || typeof log !== 'object' || typeof log.title !== 'string' || !log.title.trim()) return false;
  const isSeed = typeof log.id === 'string' && log.id.startsWith('seed-');
  return !isSeed || log.isCompleted === true;
}

function summarize7DayWindow(params: {
  referenceDate: Date;
  endOffsetDays: number;
  obsByDate: Map<string, DailyPollutionObservation>;
  logsByDate: Map<string, ImpactActionLog[]>;
  getRoutineForDate: (dateKey: string) => Record<string, boolean>;
  getFamilyForDate: (dateKey: string) => Record<string, boolean>;
}): WeeklyWindowTotals {
  const { referenceDate, endOffsetDays, obsByDate, logsByDate, getRoutineForDate, getFamilyForDate } = params;
  const days: WeeklyDaySummary[] = [];

  let recordedObservationDays = 0;
  let sumDailyMean = 0;
  let peakObservationDay: WeeklyWindowTotals['peakObservationDay'] = null;
  let lowestObservationDay: WeeklyWindowTotals['lowestObservationDay'] = null;

  let personalActionsCount = 0;
  let completedPersonalCount = 0;
  let communityActionsCount = 0;
  let completedCommunityCount = 0;
  let routineCompletionsCount = 0;
  let familyPlanCompletionsCount = 0;
  let activeDaysCount = 0;

  for (let offset = endOffsetDays - 6; offset <= endOffsetDays; offset++) {
    const { dateKey, shortLabel } = getDateKeyShift(referenceDate, offset);
    const observation = obsByDate.get(dateKey) ?? null;
    const meanPm25 = observation ? observation.meanPm25 : null;

    if (observation && meanPm25 !== null) {
      recordedObservationDays += 1;
      sumDailyMean += meanPm25;
      if (!peakObservationDay || meanPm25 > peakObservationDay.meanPm25) {
        peakObservationDay = { dateKey, meanPm25, city: observation.city };
      }
      if (!lowestObservationDay || meanPm25 < lowestObservationDay.meanPm25) {
        lowestObservationDay = { dateKey, meanPm25, city: observation.city };
      }
    }

    const dayLogs = logsByDate.get(dateKey) ?? [];
    let dayPersonal = 0;
    let dayPersonalDone = 0;
    let dayCommunity = 0;
    let dayCommunityDone = 0;

    for (const log of dayLogs) {
      if (log.category === 'community_emission_reduction') {
        dayCommunity += 1;
        if (log.isCompleted) dayCommunityDone += 1;
      } else {
        dayPersonal += 1;
        if (log.isCompleted) dayPersonalDone += 1;
      }
    }

    const dayRoutineDone = countTrueFlags(getRoutineForDate(dateKey));
    const dayFamilyDone = countTrueFlags(getFamilyForDate(dateKey));
    const dayChecklistTotal = dayRoutineDone + dayFamilyDone;
    const dayCompletedTotal = dayPersonalDone + dayCommunityDone + dayChecklistTotal;
    const isActiveDay = dayLogs.length > 0 || dayChecklistTotal > 0;

    personalActionsCount += dayPersonal;
    completedPersonalCount += dayPersonalDone;
    communityActionsCount += dayCommunity;
    completedCommunityCount += dayCommunityDone;
    routineCompletionsCount += dayRoutineDone;
    familyPlanCompletionsCount += dayFamilyDone;
    if (isActiveDay) activeDaysCount += 1;

    days.push({
      dateKey,
      shortLabel,
      observation,
      meanPm25,
      personalActionsCount: dayPersonal,
      completedPersonalCount: dayPersonalDone,
      communityActionsCount: dayCommunity,
      completedCommunityCount: dayCommunityDone,
      routineCompletionsCount: dayRoutineDone,
      familyPlanCompletionsCount: dayFamilyDone,
      checklistCompletionsCount: dayChecklistTotal,
      totalCompletedPrecautions: dayCompletedTotal,
      isActiveDay,
    });
  }

  const checklistCompletionsCount = routineCompletionsCount + familyPlanCompletionsCount;
  const totalCompletedPrecautions = completedPersonalCount + completedCommunityCount + checklistCompletionsCount;

  return {
    startDateKey: days[0]?.dateKey ?? formatLocalDateKey(referenceDate),
    endDateKey: days[days.length - 1]?.dateKey ?? formatLocalDateKey(referenceDate),
    recordedObservationDays,
    missingObservationDays: Math.max(0, 7 - recordedObservationDays),
    weeklyMeanPm25:
      recordedObservationDays > 0 ? Math.round((sumDailyMean / recordedObservationDays) * 10) / 10 : null,
    peakObservationDay,
    lowestObservationDay,
    personalActionsCount,
    completedPersonalCount,
    communityActionsCount,
    completedCommunityCount,
    routineCompletionsCount,
    familyPlanCompletionsCount,
    checklistCompletionsCount,
    totalCompletedPrecautions,
    activeDaysCount,
    days,
  };
}

/**
 * Deterministic 7-day & week-over-week aggregation over locally stored Open-Meteo
 * observations, dual-ledger Impact logs, and dated Routine/Family checklist counts.
 */
export function buildWeeklyCleanAirInsights(input: WeeklyInsightsInput): WeeklyCleanAirInsights {
  const referenceDate = input.referenceDate ?? new Date();
  const todayKey = formatLocalDateKey(referenceDate);
  const getRoutineForDate = input.getRoutineForDate ?? getRoutineCompletedForDate;
  const getFamilyForDate = input.getFamilyForDate ?? getFamilyPlanCompleted;

  const obsByDate = new Map<string, DailyPollutionObservation>();
  for (const obs of input.observations || []) {
    if (!obs || typeof obs.dateKey !== 'string') continue;
    if (obs.source.toLowerCase().includes('simulation') || obs.source.toLowerCase().includes('demo')) continue;
    obsByDate.set(obs.dateKey, obs);
  }

  const logsByDate = new Map<string, ImpactActionLog[]>();
  for (const log of input.impactLogs || []) {
    if (!isUserActiveLog(log)) continue;
    const key = resolveLogDateKey(log, todayKey);
    const arr = logsByDate.get(key) ?? [];
    arr.push(log);
    logsByDate.set(key, arr);
  }

  const currentWeek = summarize7DayWindow({
    referenceDate,
    endOffsetDays: 0,
    obsByDate,
    logsByDate,
    getRoutineForDate,
    getFamilyForDate,
  });

  const previousWeek = summarize7DayWindow({
    referenceDate,
    endOffsetDays: -7,
    obsByDate,
    logsByDate,
    getRoutineForDate,
    getFamilyForDate,
  });

  const hasPollutionComparison =
    currentWeek.recordedObservationDays >= MIN_OBSERVATION_DAYS_FOR_TREND &&
    previousWeek.recordedObservationDays >= MIN_OBSERVATION_DAYS_FOR_TREND &&
    currentWeek.weeklyMeanPm25 !== null &&
    previousWeek.weeklyMeanPm25 !== null;

  const pollutionDelta =
    hasPollutionComparison && currentWeek.weeklyMeanPm25 !== null && previousWeek.weeklyMeanPm25 !== null
      ? Math.round((currentWeek.weeklyMeanPm25 - previousWeek.weeklyMeanPm25) * 10) / 10
      : null;

  const pollutionDirection: WeeklyPollutionComparison['direction'] =
    pollutionDelta === null
      ? null
      : Math.abs(pollutionDelta) < 3
      ? 'similar'
      : pollutionDelta < 0
      ? 'lower'
      : 'higher';

  const pollutionComparison: WeeklyPollutionComparison = {
    available: hasPollutionComparison,
    currentObservedDays: currentWeek.recordedObservationDays,
    previousObservedDays: previousWeek.recordedObservationDays,
    deltaPm25: pollutionDelta,
    direction: pollutionDirection,
    summary: hasPollutionComparison
      ? `Observed 7-day modeled PM2.5 average is ${currentWeek.weeklyMeanPm25} µg/m³ across ${currentWeek.recordedObservationDays} recorded days vs. ${previousWeek.weeklyMeanPm25} µg/m³ across ${previousWeek.recordedObservationDays} days last week (${pollutionDelta! > 0 ? `+${pollutionDelta}` : pollutionDelta} µg/m³).`
      : `Week-over-week pollution comparison requires ≥${MIN_OBSERVATION_DAYS_FOR_TREND} recorded observation days in both weeks (currently ${currentWeek.recordedObservationDays}/7 this week, ${previousWeek.recordedObservationDays}/7 last week). Missing days are never interpolated.`,
  };

  const hasPrevPrecautions =
    previousWeek.activeDaysCount > 0 ||
    previousWeek.totalCompletedPrecautions > 0 ||
    previousWeek.recordedObservationDays > 0;

  const deltaTotalCompleted = currentWeek.totalCompletedPrecautions - previousWeek.totalCompletedPrecautions;
  const personalDelta = currentWeek.completedPersonalCount - previousWeek.completedPersonalCount;
  const communityDelta = currentWeek.completedCommunityCount - previousWeek.completedCommunityCount;
  const checklistDelta = currentWeek.checklistCompletionsCount - previousWeek.checklistCompletionsCount;
  const activeDaysDelta = currentWeek.activeDaysCount - previousWeek.activeDaysCount;

  const precautionComparison: WeeklyPrecautionComparison = {
    available: hasPrevPrecautions,
    currentTotalCompleted: currentWeek.totalCompletedPrecautions,
    previousTotalCompleted: previousWeek.totalCompletedPrecautions,
    deltaTotalCompleted,
    personalDelta,
    communityDelta,
    checklistDelta,
    activeDaysDelta,
    summary: hasPrevPrecautions
      ? `Completed ${currentWeek.totalCompletedPrecautions} precautions/checklist actions over ${currentWeek.activeDaysCount} active days this week vs. ${previousWeek.totalCompletedPrecautions} across ${previousWeek.activeDaysCount} active days last week.`
      : 'No prior-week action history recorded yet for week-over-week precaution comparison.',
  };

  const suggestions: string[] = [];

  if (currentWeek.recordedObservationDays < 4) {
    suggestions.push(
      'Open BreatheWise while online across more days of the week so live Open-Meteo model snapshots accumulate for multi-day comparisons (missing days are left blank, never estimated).'
    );
  }

  if (currentWeek.completedPersonalCount === 0 && currentWeek.personalActionsCount === 0) {
    suggestions.push(
      'Record personal airway-protection habits (such as fitted N95 use during traffic commutes or overnight bedroom HEPA operation) in Column A to track individual exposure defense.'
    );
  }

  if (currentWeek.completedCommunityCount === 0 && currentWeek.communityActionsCount === 0) {
    suggestions.push(
      'Log community emission-reduction choices (e.g., electric metro, shared transit, or induction cooking) in Column B alongside personal shield habits—keeping personal vs. city-air actions separate.'
    );
  }

  if (currentWeek.checklistCompletionsCount < 5) {
    suggestions.push(
      'Check off completed steps in Daily Routine or Family Protection Plans on high-smog days to build consistent multi-day habit tracking.'
    );
  }

  if (
    currentWeek.weeklyMeanPm25 !== null &&
    currentWeek.weeklyMeanPm25 > 90 &&
    currentWeek.activeDaysCount < 4
  ) {
    suggestions.push(
      `Observed days averaged ${currentWeek.weeklyMeanPm25} µg/m³ PM2.5; prioritize Daily Routine checklist and HEPA sanctuary checks on elevated-smog days.`
    );
  }

  if (suggestions.length === 0) {
    suggestions.push(
      'Consistent 7-day logging maintained across both personal exposure barriers and community emission-reduction choices. Continue keeping both ledgers distinct.'
    );
  }

  return {
    currentWeek,
    previousWeek,
    pollutionComparison,
    precautionComparison,
    suggestions,
    disclaimer:
      'Weekly insights summarize locally recorded Open-Meteo atmospheric model snapshots (simulated demo scenarios excluded) and user-logged checklists/actions only. Does not estimate avoided health outcomes, avoided deaths, exact personal exposure drop, or verified CO₂ savings.',
  };
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildWeeklyHistoryCsv(input: WeeklyInsightsInput): string {
  const referenceDate = input.referenceDate ?? new Date();
  const todayKey = formatLocalDateKey(referenceDate);
  const getRoutineForDate = input.getRoutineForDate ?? getRoutineCompletedForDate;
  const getFamilyForDate = input.getFamilyForDate ?? getFamilyPlanCompleted;

  const headers = [
    'record_type',
    'date',
    'timestamp_iso',
    'city',
    'ledger_category',
    'title_or_metric',
    'mean_pm25_ugm3',
    'min_pm25_ugm3',
    'max_pm25_ugm3',
    'pm10_ugm3',
    'sample_count',
    'completed',
    'source_or_notes',
  ];

  const rows: string[] = [headers.join(',')];

  const observations = [...(input.observations || [])]
    .filter(
      (o) =>
        o &&
        !o.source.toLowerCase().includes('simulation') &&
        !o.source.toLowerCase().includes('demo')
    )
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  for (const obs of observations) {
    rows.push(
      [
        'pollution_observation',
        obs.dateKey,
        obs.lastObservedAt,
        obs.city,
        'modeled_ambient_aq',
        'Daily Open-Meteo Model Snapshot',
        obs.meanPm25,
        obs.minPm25,
        obs.maxPm25,
        obs.latestPm10 ?? '',
        obs.sampleCount,
        '',
        obs.source,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  for (const log of input.impactLogs || []) {
    if (!isUserActiveLog(log)) continue;
    const logDate = resolveLogDateKey(log, todayKey);
    rows.push(
      [
        'impact_action',
        logDate,
        log.completedAt ?? log.createdAtIso ?? '',
        '',
        log.category,
        log.title,
        '',
        '',
        '',
        '',
        '',
        Boolean(log.isCompleted),
        log.estimatedMetric || log.description,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  // Export daily checklist counts across the 14-day window when >= 1 item was completed
  for (let offset = -13; offset <= 0; offset++) {
    const { dateKey } = getDateKeyShift(referenceDate, offset);
    const routineDone = countTrueFlags(getRoutineForDate(dateKey));
    const familyDone = countTrueFlags(getFamilyForDate(dateKey));
    if (routineDone + familyDone > 0) {
      rows.push(
        [
          'daily_checklists',
          dateKey,
          '',
          '',
          'preparedness_checklists',
          `Routine: ${routineDone}, Family Plans: ${familyDone}`,
          '',
          '',
          '',
          '',
          routineDone + familyDone,
          true,
          'Local checklist completion count',
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }
  }

  return rows.join('\n');
}
