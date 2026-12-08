import { ImpactActionLog } from '../types/impact';
import { HouseholdProfile } from '../types/profile';

export type ReadinessCriterionStatus = 'recorded_positive' | 'confirmed_negative' | 'missing_info';

export type ReadinessCategoryId =
  | 'filtration_readiness'
  | 'indoor_source_control'
  | 'daily_precautions'
  | 'preparedness_planning';

export type ReadinessTargetTab = 'profile' | 'guide' | 'routine' | 'impact';

export interface ReadinessCriterionResult {
  id: string;
  label: string;
  earnedPoints: number;
  maxPoints: number;
  status: ReadinessCriterionStatus;
  statusDetail: string;
  suggestion?: string;
  targetTab?: ReadinessTargetTab;
}

export interface ReadinessCategoryScore {
  id: ReadinessCategoryId;
  title: string;
  description: string;
  earnedPoints: number;
  maxPoints: number;
  recordedPositiveCount: number;
  confirmedNegativeCount: number;
  missingInfoCount: number;
  criteria: ReadinessCriterionResult[];
}

export interface ReadinessSuggestion {
  criterionId: string;
  categoryTitle: string;
  status: 'confirmed_negative' | 'missing_info';
  potentialPoints: number;
  actionText: string;
  targetTab: ReadinessTargetTab;
}

export interface HouseholdReadinessReport {
  totalScore: number;
  maxScore: 100;
  levelLabel:
    | 'Initial Setup Needed'
    | 'Developing Preparedness'
    | 'Structured Preparedness'
    | 'Comprehensive Preparedness';
  recordedPositiveCount: number;
  confirmedNegativeCount: number;
  missingInfoCount: number;
  categories: ReadinessCategoryScore[];
  suggestions: ReadinessSuggestion[];
  methodologySummary: string;
  disclaimer: string;
}

export interface ReadinessScoreInput {
  profile?: Partial<HouseholdProfile> | null;
  isProfileConfirmed?: boolean;
  guideAcknowledged?: Record<string, boolean> | null;
  routineCompleted?: Record<string, boolean> | null;
  impactLogs?: ImpactActionLog[] | null;
}

const CANONICAL_GUIDE_IDS = [
  'ventilation',
  'source-control',
  'damp-dusting',
  'kitchen-exhaust',
  'hepa-sizing',
  'corsi-box',
] as const;

const TIME_HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function countUniqueRoutineCompleted(routineCompleted?: Record<string, boolean> | null): number {
  if (!routineCompleted || typeof routineCompleted !== 'object' || Array.isArray(routineCompleted)) {
    return 0;
  }
  const uniqueKeys = new Set<string>();
  for (const [key, val] of Object.entries(routineCompleted)) {
    const cleanKey = typeof key === 'string' ? key.trim() : '';
    if (cleanKey && val === true) {
      uniqueKeys.add(cleanKey);
    }
  }
  return uniqueKeys.size;
}

function countUniqueGuideAcknowledged(guideAcknowledged?: Record<string, boolean> | null): number {
  if (!guideAcknowledged || typeof guideAcknowledged !== 'object' || Array.isArray(guideAcknowledged)) {
    return 0;
  }
  let count = 0;
  for (const id of CANONICAL_GUIDE_IDS) {
    if (guideAcknowledged[id] === true) {
      count += 1;
    }
  }
  return count;
}

function countUniqueImpactActions(impactLogs?: ImpactActionLog[] | null): number {
  if (!Array.isArray(impactLogs)) return 0;
  const uniqueActions = new Set<string>();
  for (const log of impactLogs) {
    if (!log || typeof log !== 'object') continue;
    const title = typeof log.title === 'string' ? log.title.trim().toLowerCase().replace(/\s+/g, ' ') : '';
    if (!title) continue;
    const isSeed = typeof log.id === 'string' && log.id.startsWith('seed-');
    if (isSeed && log.isCompleted !== true) {
      continue;
    }
    const cat = log.category === 'community_emission_reduction' ? 'community' : 'personal';
    uniqueActions.add(`${cat}:${title}`);
  }
  return uniqueActions.size;
}

function summarizeCategory(
  id: ReadinessCategoryId,
  title: string,
  description: string,
  criteria: ReadinessCriterionResult[]
): ReadinessCategoryScore {
  let earnedPoints = 0;
  let maxPoints = 0;
  let recordedPositiveCount = 0;
  let confirmedNegativeCount = 0;
  let missingInfoCount = 0;

  for (const item of criteria) {
    earnedPoints += item.earnedPoints;
    maxPoints += item.maxPoints;
    if (item.status === 'recorded_positive') recordedPositiveCount += 1;
    else if (item.status === 'confirmed_negative') confirmedNegativeCount += 1;
    else missingInfoCount += 1;
  }

  return {
    id,
    title,
    description,
    earnedPoints,
    maxPoints,
    recordedPositiveCount,
    confirmedNegativeCount,
    missingInfoCount,
    criteria,
  };
}

function getLevelLabel(score: number): HouseholdReadinessReport['levelLabel'] {
  if (score >= 80) return 'Comprehensive Preparedness';
  if (score >= 55) return 'Structured Preparedness';
  if (score >= 25) return 'Developing Preparedness';
  return 'Initial Setup Needed';
}

/**
 * Computes an explainable, deterministic 0-100 Household Clean-Air Readiness Score
 * using recorded profile settings, indoor guide acknowledgements, daily checklist actions,
 * and impact tracker entries. Never penalizes household health vulnerabilities.
 */
export function calculateHouseholdReadiness(input: ReadinessScoreInput): HouseholdReadinessReport {
  const p = input.profile ?? null;
  const profileConfirmed =
    input.isProfileConfirmed ?? Boolean(p && typeof p === 'object' && Object.keys(p).length > 0);

  // --- Category 1: Filtration & Respiratory Readiness (25 pts) ---
  const purifierCriterion: ReadinessCriterionResult = (() => {
    if (!profileConfirmed || typeof p?.hasAirPurifier !== 'boolean') {
      return {
        id: 'purifier_available',
        label: 'Mechanical Air Purifier',
        earnedPoints: 0,
        maxPoints: 8,
        status: 'missing_info',
        statusDetail: 'Air purifier status not yet confirmed in Household Profile.',
        suggestion: 'Save your Household Profile to confirm mechanical HEPA purifier or Corsi-Rosenthal availability.',
        targetTab: 'profile',
      };
    }
    const purifierCount = typeof p.purifierCount === 'number' && Number.isFinite(p.purifierCount) ? p.purifierCount : 1;
    if (p.hasAirPurifier && purifierCount >= 1) {
      return {
        id: 'purifier_available',
        label: 'Mechanical Air Purifier',
        earnedPoints: 8,
        maxPoints: 8,
        status: 'recorded_positive',
        statusDetail: `${purifierCount} active mechanical air purifier${purifierCount > 1 ? 's' : ''} recorded.`,
      };
    }
    return {
      id: 'purifier_available',
      label: 'Mechanical Air Purifier',
      earnedPoints: 0,
      maxPoints: 8,
      status: 'confirmed_negative',
      statusDetail: 'No mechanical air purifier currently recorded.',
      suggestion: 'Set up an H13 HEPA purifier or a DIY MERV-13 Corsi-Rosenthal box in the primary sleeping area.',
      targetTab: 'guide',
    };
  })();

  const hepaCriterion: ReadinessCriterionResult = (() => {
    if (!profileConfirmed || (p?.hasAirPurifier !== false && typeof p?.hasHEPAFilter !== 'boolean')) {
      return {
        id: 'hepa_grade_filter',
        label: 'Genuine HEPA H13/H14 Media',
        earnedPoints: 0,
        maxPoints: 7,
        status: 'missing_info',
        statusDetail: 'HEPA filter specification not yet confirmed.',
        suggestion: 'Confirm whether your purifier uses genuine HEPA H13/H14 filtration media.',
        targetTab: 'profile',
      };
    }
    if (p?.hasAirPurifier === true && p?.hasHEPAFilter === true) {
      return {
        id: 'hepa_grade_filter',
        label: 'Genuine HEPA H13/H14 Media',
        earnedPoints: 7,
        maxPoints: 7,
        status: 'recorded_positive',
        statusDetail: 'Genuine HEPA H13/H14 filter media confirmed.',
      };
    }
    return {
      id: 'hepa_grade_filter',
      label: 'Genuine HEPA H13/H14 Media',
      earnedPoints: 0,
      maxPoints: 7,
      status: 'confirmed_negative',
      statusDetail: 'No genuine HEPA filtration media confirmed.',
      suggestion: 'Use genuine HEPA H13/H14 or MERV-13 mechanical filters rather than ionizers or houseplants.',
      targetTab: 'guide',
    };
  })();

  const roomSizeCriterion: ReadinessCriterionResult =
    typeof p?.roomSizeSqft === 'number' && Number.isFinite(p.roomSizeSqft) && p.roomSizeSqft >= 50
      ? {
          id: 'room_cadr_sized',
          label: 'Room CADR Sizing Recorded',
          earnedPoints: 4,
          maxPoints: 4,
          status: 'recorded_positive',
          statusDetail: `Room area recorded (${Math.round(p.roomSizeSqft)} sq ft; CADR ≥ ${Math.ceil(
            p.roomSizeSqft * 1.55
          )} CFM).`,
        }
      : {
          id: 'room_cadr_sized',
          label: 'Room CADR Sizing Recorded',
          earnedPoints: 0,
          maxPoints: 4,
          status: 'missing_info',
          statusDetail: 'Primary room area not yet entered for CADR sizing.',
          suggestion: 'Enter your bedroom area (sq ft) in Household Profile to calculate AHAM AC-1 CADR target.',
          targetTab: 'profile',
        };

  const masksCriterion: ReadinessCriterionResult = (() => {
    if (!profileConfirmed || typeof p?.hasN95Masks !== 'boolean') {
      return {
        id: 'n95_respirators_stocked',
        label: 'N95 / FFP2 Respirators Stocked',
        earnedPoints: 0,
        maxPoints: 6,
        status: 'missing_info',
        statusDetail: 'Respirator stock status not yet confirmed.',
        suggestion: 'Confirm N95/FFP2 respirator availability in Household Profile.',
        targetTab: 'profile',
      };
    }
    if (p.hasN95Masks === true) {
      return {
        id: 'n95_respirators_stocked',
        label: 'N95 / FFP2 Respirators Stocked',
        earnedPoints: 6,
        maxPoints: 6,
        status: 'recorded_positive',
        statusDetail: 'Tight-fitting N95/FFP2 respirators stocked for outdoor transit.',
      };
    }
    return {
      id: 'n95_respirators_stocked',
      label: 'N95 / FFP2 Respirators Stocked',
      earnedPoints: 0,
      maxPoints: 6,
      status: 'confirmed_negative',
      statusDetail: 'N95/FFP2 respirators confirmed as not stocked.',
      suggestion: 'Stock properly sized N95 or FFP2 respirators for roadside commutes and severe smog alerts.',
      targetTab: 'profile',
    };
  })();

  const filtrationCategory = summarizeCategory(
    'filtration_readiness',
    'Filtration & Respiratory Readiness',
    'Mechanical HEPA filtration equipment, CADR sizing, and N95/FFP2 availability (25 pts).',
    [purifierCriterion, hepaCriterion, roomSizeCriterion, masksCriterion]
  );

  // --- Category 2: Indoor Source Control (25 pts) ---
  const cookingCriterion: ReadinessCriterionResult = (() => {
    if (!profileConfirmed || typeof p?.cookingFuel !== 'string') {
      return {
        id: 'clean_cooking_fuel',
        label: 'Lower-Emission Cooking Fuel',
        earnedPoints: 0,
        maxPoints: 7,
        status: 'missing_info',
        statusDetail: 'Primary cooking fuel not yet confirmed.',
        suggestion: 'Confirm your primary cooking fuel in Household Profile.',
        targetTab: 'profile',
      };
    }
    if (p.cookingFuel === 'induction' || p.cookingFuel === 'lpg') {
      return {
        id: 'clean_cooking_fuel',
        label: 'Lower-Emission Cooking Fuel',
        earnedPoints: 7,
        maxPoints: 7,
        status: 'recorded_positive',
        statusDetail: `Lower-emission cooking fuel confirmed (${p.cookingFuel.toUpperCase()}).`,
      };
    }
    return {
      id: 'clean_cooking_fuel',
      label: 'Lower-Emission Cooking Fuel',
      earnedPoints: 0,
      maxPoints: 7,
      status: 'confirmed_negative',
      statusDetail: `High indoor-PM cooking fuel confirmed (${p.cookingFuel.replace(/_/g, ' ')}).`,
      suggestion: 'Transition toward LPG or induction/electric cooking when feasible and isolate cooking plumes.',
      targetTab: 'profile',
    };
  })();

  const exhaustCriterion: ReadinessCriterionResult = (() => {
    if (!profileConfirmed || typeof p?.hasKitchenExhaust !== 'boolean') {
      return {
        id: 'kitchen_exhaust_active',
        label: 'Kitchen Exhaust / Chimney',
        earnedPoints: 0,
        maxPoints: 7,
        status: 'missing_info',
        statusDetail: 'Kitchen exhaust availability not yet confirmed.',
        suggestion: 'Confirm kitchen exhaust fan or chimney availability in Household Profile.',
        targetTab: 'profile',
      };
    }
    if (p.hasKitchenExhaust === true) {
      return {
        id: 'kitchen_exhaust_active',
        label: 'Kitchen Exhaust / Chimney',
        earnedPoints: 7,
        maxPoints: 7,
        status: 'recorded_positive',
        statusDetail: 'Kitchen exhaust/chimney available to vent cooking particulates.',
      };
    }
    return {
      id: 'kitchen_exhaust_active',
      label: 'Kitchen Exhaust / Chimney',
      earnedPoints: 0,
      maxPoints: 7,
      status: 'confirmed_negative',
      statusDetail: 'Confirmed no mechanical kitchen exhaust fan/chimney.',
      suggestion: 'Close internal doors during frying/tadka and vent the nearest kitchen window briefly for source control.',
      targetTab: 'guide',
    };
  })();

  const incenseCriterion: ReadinessCriterionResult = (() => {
    if (!profileConfirmed || typeof p?.hasIncenseBurning !== 'boolean') {
      return {
        id: 'no_incense_smoke',
        label: 'No Indoor Incense Combustion',
        earnedPoints: 0,
        maxPoints: 5,
        status: 'missing_info',
        statusDetail: 'Indoor incense/agarbatti status not yet confirmed.',
        suggestion: 'Confirm indoor incense/dhoop habits in Household Profile.',
        targetTab: 'profile',
      };
    }
    if (p.hasIncenseBurning === false) {
      return {
        id: 'no_incense_smoke',
        label: 'No Indoor Incense Combustion',
        earnedPoints: 5,
        maxPoints: 5,
        status: 'recorded_positive',
        statusDetail: 'No indoor incense/agarbatti burning reported.',
      };
    }
    return {
      id: 'no_incense_smoke',
      label: 'No Indoor Incense Combustion',
      earnedPoints: 0,
      maxPoints: 5,
      status: 'confirmed_negative',
      statusDetail: 'Indoor incense/agarbatti combustion reported.',
      suggestion: 'Pause indoor incense/dhoop during high-smog days or move combustion outdoors.',
      targetTab: 'guide',
    };
  })();

  const smokingCriterion: ReadinessCriterionResult = (() => {
    if (!profileConfirmed || typeof p?.hasIndoorSmoking !== 'boolean') {
      return {
        id: 'smoke_free_indoors',
        label: 'Smoke-Free Indoor Policy',
        earnedPoints: 0,
        maxPoints: 6,
        status: 'missing_info',
        statusDetail: 'Indoor tobacco smoke status not yet confirmed.',
        suggestion: 'Confirm smoke-free indoor policy in Household Profile.',
        targetTab: 'profile',
      };
    }
    if (p.hasIndoorSmoking === false) {
      return {
        id: 'smoke_free_indoors',
        label: 'Smoke-Free Indoor Policy',
        earnedPoints: 6,
        maxPoints: 6,
        status: 'recorded_positive',
        statusDetail: 'Smoke-free indoor environment confirmed.',
      };
    }
    return {
      id: 'smoke_free_indoors',
      label: 'Smoke-Free Indoor Policy',
      earnedPoints: 0,
      maxPoints: 6,
      status: 'confirmed_negative',
      statusDetail: 'Indoor tobacco smoking reported.',
      suggestion: 'Establish a strictly smoke-free indoor policy to avoid acute secondhand PM2.5 spikes.',
      targetTab: 'guide',
    };
  })();

  const sourceControlCategory = summarizeCategory(
    'indoor_source_control',
    'Indoor Source Control',
    'Controlling cooking combustion, kitchen exhaust, incense, and tobacco smoke indoors (25 pts).',
    [cookingCriterion, exhaustCriterion, incenseCriterion, smokingCriterion]
  );

  // --- Category 3: Daily Exposure Precautions (25 pts) ---
  const ventilationHabitCriterion: ReadinessCriterionResult = (() => {
    if (!profileConfirmed || typeof p?.ventilationHabit !== 'string') {
      return {
        id: 'timed_ventilation_habit',
        label: 'Low-Smog Window Timing Habit',
        earnedPoints: 0,
        maxPoints: 7,
        status: 'missing_info',
        statusDetail: 'Window ventilation habit not yet confirmed.',
        suggestion: 'Confirm your window opening routine in Household Profile.',
        targetTab: 'profile',
      };
    }
    if (p.ventilationHabit === 'windows_afternoon' || p.ventilationHabit === 'windows_closed') {
      return {
        id: 'timed_ventilation_habit',
        label: 'Low-Smog Window Timing Habit',
        earnedPoints: 7,
        maxPoints: 7,
        status: 'recorded_positive',
        statusDetail: 'Avoids early-morning inversion and continuously open smog windows.',
      };
    }
    return {
      id: 'timed_ventilation_habit',
      label: 'Low-Smog Window Timing Habit',
      earnedPoints: 0,
      maxPoints: 7,
      status: 'confirmed_negative',
      statusDetail: `High-ingress window habit confirmed (${p.ventilationHabit.replace(/_/g, ' ')}).`,
      suggestion: 'Switch to forecast-timed window airing rather than keeping windows open in early morning or all day.',
      targetTab: 'routine',
    };
  })();

  const uniqueRoutineCount = countUniqueRoutineCompleted(input.routineCompleted);
  const routinePoints = Math.min(5, uniqueRoutineCount) * 2;
  const routineCriterion: ReadinessCriterionResult =
    uniqueRoutineCount > 0
      ? {
          id: 'routine_checklist_actions',
          label: 'Daily Routine Actions Completed',
          earnedPoints: routinePoints,
          maxPoints: 10,
          status: 'recorded_positive',
          statusDetail: `${uniqueRoutineCount} unique routine action${uniqueRoutineCount > 1 ? 's' : ''} ticked today (${routinePoints}/10 pts; capped at 5 actions).`,
          suggestion:
            uniqueRoutineCount < 5
              ? `Complete ${5 - uniqueRoutineCount} more daily routine checklist item${5 - uniqueRoutineCount > 1 ? 's' : ''} for full credit.`
              : undefined,
          targetTab: 'routine',
        }
      : {
          id: 'routine_checklist_actions',
          label: 'Daily Routine Actions Completed',
          earnedPoints: 0,
          maxPoints: 10,
          status: 'missing_info',
          statusDetail: 'No daily routine checklist items recorded for today yet.',
          suggestion: 'Review Daily Routine and tick completed morning, afternoon, or evening precautions.',
          targetTab: 'routine',
        };

  const uniqueImpactCount = countUniqueImpactActions(input.impactLogs);
  const impactPoints = Math.min(2, uniqueImpactCount) * 4;
  const impactCriterion: ReadinessCriterionResult =
    uniqueImpactCount > 0
      ? {
          id: 'verified_protective_actions',
          label: 'Impact Tracker Logged Actions',
          earnedPoints: impactPoints,
          maxPoints: 8,
          status: 'recorded_positive',
          statusDetail: `${uniqueImpactCount} unique user-recorded/completed impact action${uniqueImpactCount > 1 ? 's' : ''} (${impactPoints}/8 pts; capped at 2 actions).`,
          suggestion:
            uniqueImpactCount < 2
              ? 'Log or complete 1 additional unique clean-air action in Impact Tracker.'
              : undefined,
          targetTab: 'impact',
        }
      : {
          id: 'verified_protective_actions',
          label: 'Impact Tracker Logged Actions',
          earnedPoints: 0,
          maxPoints: 8,
          status: 'missing_info',
          statusDetail: 'No completed or custom Impact Tracker actions recorded yet.',
          suggestion: 'Log or tick completed clean-air exposure or emission-reduction actions in Impact Tracker.',
          targetTab: 'impact',
        };

  const dailyPrecautionsCategory = summarizeCategory(
    'daily_precautions',
    'Daily Exposure Precautions',
    'Timed window airing, today’s routine checklist completions, and recorded protective actions (25 pts).',
    [ventilationHabitCriterion, routineCriterion, impactCriterion]
  );

  // --- Category 4: Preparedness Planning (25 pts) ---
  const profileSavedCriterion: ReadinessCriterionResult = profileConfirmed
    ? {
        id: 'household_profile_saved',
        label: 'Household Profile Confirmed',
        earnedPoints: 7,
        maxPoints: 7,
        status: 'recorded_positive',
        statusDetail: 'Household profile details reviewed and saved.',
      }
    : {
        id: 'household_profile_saved',
        label: 'Household Profile Confirmed',
        earnedPoints: 0,
        maxPoints: 7,
        status: 'missing_info',
        statusDetail: 'Household profile has not yet been confirmed/saved.',
        suggestion: 'Review and click Save Profile in Household Profile so advisories match your living setup.',
        targetTab: 'profile',
      };

  const hasValidDepartureTime = Boolean(
    typeof p?.preferredDepartureTime === 'string' && TIME_HHMM_RE.test(p.preferredDepartureTime.trim())
  );
  const isWfhConfirmed = Boolean(profileConfirmed && p?.commuteMode === 'wfh');
  const commutePlanCriterion: ReadinessCriterionResult =
    hasValidDepartureTime || isWfhConfirmed
      ? {
          id: 'commute_departure_configured',
          label: 'Commute Departure Plan Configured',
          earnedPoints: 6,
          maxPoints: 6,
          status: 'recorded_positive',
          statusDetail: hasValidDepartureTime
            ? `Preferred commute departure (${p!.preferredDepartureTime!.trim()}) saved for forecast comparison.`
            : 'Work-from-home transit profile confirmed.',
        }
      : {
          id: 'commute_departure_configured',
          label: 'Commute Departure Plan Configured',
          earnedPoints: 0,
          maxPoints: 6,
          status: 'missing_info',
          statusDetail: 'Specific departure time not yet set for commute forecast comparison.',
          suggestion: 'Set your Preferred Departure Time in Daily Routine or Household Profile.',
          targetTab: 'routine',
        };

  const acknowledgedGuideCount = countUniqueGuideAcknowledged(input.guideAcknowledged);
  const guidePoints = acknowledgedGuideCount * 2;
  const guideCriterion: ReadinessCriterionResult =
    acknowledgedGuideCount > 0
      ? {
          id: 'indoor_guide_protocols',
          label: 'Indoor Clean-Air Guide Protocols',
          earnedPoints: guidePoints,
          maxPoints: 12,
          status: 'recorded_positive',
          statusDetail: `${acknowledgedGuideCount} / ${CANONICAL_GUIDE_IDS.length} evidence-based guide protocols marked applied.`,
          suggestion:
            acknowledgedGuideCount < CANONICAL_GUIDE_IDS.length
              ? `Review the remaining ${CANONICAL_GUIDE_IDS.length - acknowledgedGuideCount} Indoor Air Guide cards and mark applied ones.`
              : undefined,
          targetTab: 'guide',
        }
      : {
          id: 'indoor_guide_protocols',
          label: 'Indoor Clean-Air Guide Protocols',
          earnedPoints: 0,
          maxPoints: 12,
          status: 'missing_info',
          statusDetail: 'No Indoor Clean-Air Guide protocols marked as applied yet.',
          suggestion: 'Read the Indoor Air Guide and mark the clean-air protocols you apply at home.',
          targetTab: 'guide',
        };

  const planningCategory = summarizeCategory(
    'preparedness_planning',
    'Preparedness Planning',
    'Confirmed household setup, commute scheduling, and reviewed indoor clean-air protocols (25 pts).',
    [profileSavedCriterion, commutePlanCriterion, guideCriterion]
  );

  const categories = [
    filtrationCategory,
    sourceControlCategory,
    dailyPrecautionsCategory,
    planningCategory,
  ];

  let totalScore = 0;
  let recordedPositiveCount = 0;
  let confirmedNegativeCount = 0;
  let missingInfoCount = 0;
  const rawSuggestions: ReadinessSuggestion[] = [];

  for (const cat of categories) {
    totalScore += cat.earnedPoints;
    recordedPositiveCount += cat.recordedPositiveCount;
    confirmedNegativeCount += cat.confirmedNegativeCount;
    missingInfoCount += cat.missingInfoCount;

    for (const c of cat.criteria) {
      if (c.earnedPoints < c.maxPoints && c.suggestion) {
        rawSuggestions.push({
          criterionId: c.id,
          categoryTitle: cat.title,
          status: c.status === 'confirmed_negative' ? 'confirmed_negative' : 'missing_info',
          potentialPoints: c.maxPoints - c.earnedPoints,
          actionText: c.suggestion,
          targetTab: c.targetTab ?? 'profile',
        });
      }
    }
  }

  const clampedScore = Math.max(0, Math.min(100, totalScore));

  // Prioritize confirmed gaps first, then highest recoverable points
  const suggestions = rawSuggestions.sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === 'confirmed_negative' ? -1 : 1;
    }
    return b.potentialPoints - a.potentialPoints;
  });

  return {
    totalScore: clampedScore,
    maxScore: 100,
    levelLabel: getLevelLabel(clampedScore),
    recordedPositiveCount,
    confirmedNegativeCount,
    missingInfoCount,
    categories,
    suggestions,
    methodologySummary:
      'Scored out of 100 across 4 equal 25-point pillars: Filtration & Respiratory Readiness (25), Indoor Source Control (25), Daily Exposure Precautions (25), and Preparedness Planning (25). Points are awarded only for explicitly confirmed preparedness setup and deduplicated checklists/actions. Health vulnerabilities (asthma, seniors, children, disabilities) never reduce your score, and unrecorded answers are tracked separately from confirmed gaps.',
    disclaimer:
      'Product-defined preparedness indicator only: summarizes self-reported clean-air setup and recorded checklists in this browser. It is NOT a medically validated score, clinical risk assessment, or verified indoor pollution-reduction percentage.',
  };
}
