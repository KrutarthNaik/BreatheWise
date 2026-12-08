import { AirQualityData } from '../types/airQuality';
import { HouseholdProfile } from '../types/profile';
import { buildCommuteComparisonPlan } from './commutePlanner';
import { buildVentilationPlan } from './ventilationPlanner';

export type FamilyRoleId =
  | 'children_infants'
  | 'senior_citizens'
  | 'respiratory_adults'
  | 'daily_commuters'
  | 'household_pets';

export type PollutionConditionTier =
  | 'severe'
  | 'elevated'
  | 'moderate_or_lower'
  | 'missing_or_stale';

export interface FamilySlotAction {
  id: string;
  slot: 'Morning' | 'Afternoon' | 'Evening';
  timeHint: string;
  action: string;
}

export interface FamilyRolePlan {
  roleId: FamilyRoleId;
  title: string;
  subtitle: string;
  conditionBadge: string;
  environmentalSummary: string;
  keyGuardrail: string;
  linkedGuideId: string;
  linkedGuideLabel: string;
  actions: [FamilySlotAction, FamilySlotAction, FamilySlotAction];
}

export interface FamilyProtectionPlanReport {
  conditionTier: PollutionConditionTier;
  currentPm25: number | null;
  forecastWindowLabel: string | null;
  activeRoleIds: FamilyRoleId[];
  plans: FamilyRolePlan[];
  privacyAndScopeNotice: string;
  dataDisclaimer: string;
}

const PRIVACY_AND_SCOPE_NOTICE =
  'Local-only & non-clinical: Generated strictly from anonymous household category toggles saved in your browser (no names, ages, or health records collected). Provides practical environmental exposure-reduction steps only—not medical or veterinary diagnosis, medication advice, or clinical treatment.';

function determineConditionTier(
  airQuality: AirQualityData | null | undefined,
  currentPm25: number | null,
  ventilationStatus: ReturnType<typeof buildVentilationPlan>['status']
): PollutionConditionTier {
  if (!airQuality || ventilationStatus === 'fallback_stale' || (currentPm25 === null && ventilationStatus === 'fallback_missing')) {
    return 'missing_or_stale';
  }
  if ((currentPm25 !== null && currentPm25 > 120) || ventilationStatus === 'no_suitable_window') {
    return 'severe';
  }
  if ((currentPm25 !== null && currentPm25 > 60) || ventilationStatus === 'caution_window') {
    return 'elevated';
  }
  return 'moderate_or_lower';
}

function getConditionLabel(tier: PollutionConditionTier, currentPm25: number | null): string {
  const pmNote = currentPm25 !== null ? ` (PM2.5: ${currentPm25} µg/m³)` : '';
  switch (tier) {
    case 'severe':
      return `Severe Exposure Precautions${pmNote}`;
    case 'elevated':
      return `Elevated Caution${pmNote}`;
    case 'moderate_or_lower':
      return `Lower-Smog Routine${pmNote}`;
    case 'missing_or_stale':
    default:
      return 'Precautionary Fallback (Data Missing/Stale)';
  }
}

export function buildFamilyProtectionPlans(
  profile?: Partial<HouseholdProfile> | null,
  airQuality?: AirQualityData | null,
  options?: { now?: Date }
): FamilyProtectionPlanReport {
  const safeProfile = (profile ?? {}) as HouseholdProfile;
  const ventilationPlan = buildVentilationPlan(airQuality, safeProfile, { now: options?.now });
  const commutePlan = buildCommuteComparisonPlan(airQuality, safeProfile, { now: options?.now });

  const currentPm25 = ventilationPlan.currentPm25;
  const tier = determineConditionTier(airQuality, currentPm25, ventilationPlan.status);
  const conditionBadge = getConditionLabel(tier, currentPm25);
  const forecastWindowLabel = ventilationPlan.windowLabel;
  const cadrText =
    typeof safeProfile.roomSizeSqft === 'number' && Number.isFinite(safeProfile.roomSizeSqft) && safeProfile.roomSizeSqft >= 50
      ? ` (target CADR ≥ ${Math.ceil(safeProfile.roomSizeSqft * 1.55)} CFM for your ${Math.round(safeProfile.roomSizeSqft)} sq ft room)`
      : '';

  const plans: FamilyRolePlan[] = [];

  // 1. Children & Infants
  if (safeProfile.hasChildren === true) {
    const afternoonAction =
      tier === 'severe'
        ? 'Keep outdoor playground/sports indoors in a HEPA-filtered room today rather than wide outdoor play.'
        : tier === 'elevated'
        ? forecastWindowLabel
          ? `Shift brief low-intensity outdoor breaks to ${forecastWindowLabel} away from busy roads; pause outdoor sports if irritation or haze increases.`
          : 'Limit outdoor play to calmer side streets and keep duration short while pollution remains elevated.'
        : tier === 'missing_or_stale'
        ? 'Refresh live air-quality estimates before scheduling outdoor playtime; keep activities low-exertion away from traffic meanwhile.'
        : forecastWindowLabel
        ? `Schedule outdoor play or walks around ${forecastWindowLabel} away from roadway corridors (note air above 15 µg/m³ is not pollution-free).`
        : 'Prefer low-traffic parks for outdoor play while monitoring forecast updates.';

    plans.push({
      roleId: 'children_infants',
      title: 'Children & Infants Protection Plan',
      subtitle: 'Developing lungs inhale more air per kilogram body weight',
      conditionBadge,
      environmentalSummary:
        tier === 'severe'
          ? 'Keep sleeping and play zones closed off from outdoor haze with continuous HEPA filtration.'
          : tier === 'missing_or_stale'
          ? 'Live/fresh pollution status unavailable—apply conservative traffic avoidance and filtered indoor zones.'
          : 'Time outdoor breaks to lower-pollution forecast periods and maintain a low-particle bedroom sanctuary.',
      keyGuardrail:
        'Respirator fit note: Adult N95 masks do not form an airtight seal on infants or toddlers—do not rely on loose masks for very young children; prioritize filtered indoor air and enclosed strollers/rooms away from exhaust.',
      linkedGuideId: 'hepa-sizing',
      linkedGuideLabel: 'HEPA Placement & CADR Guide',
      actions: [
        {
          id: 'children_infants:morning',
          slot: 'Morning',
          timeHint: '06:00 AM – 11:00 AM',
          action:
            tier === 'severe' || tier === 'elevated'
              ? `Keep bedroom/playroom windows closed during morning street buildup and keep kitchen doors shut while cooking breakfast${cadrText}.`
              : 'Wait until morning traffic plumes thin before opening nursery windows, and damp-dust play mats/windowsills.',
        },
        {
          id: 'children_infants:afternoon',
          slot: 'Afternoon',
          timeHint: '11:00 AM – 04:30 PM',
          action: afternoonAction,
        },
        {
          id: 'children_infants:evening',
          slot: 'Evening',
          timeHint: '05:00 PM – 10:30 PM',
          action:
            'Pre-run HEPA air purifier on High in sleeping room 30 minutes before bedtime with exterior doors/windows shut; switch to quiet Sleep mode overnight.',
        },
      ],
    });
  }

  // 2. Senior Citizens
  if (safeProfile.hasElderly === true) {
    const morningWalk =
      tier === 'severe'
        ? 'Replace cold early-morning outdoor walks with gentle indoor room or corridor walking in HEPA-filtered air.'
        : tier === 'elevated'
        ? forecastWindowLabel
          ? `Delay outdoor morning walks and reschedule light strolls to ${forecastWindowLabel} away from main roads.`
          : 'Avoid cold early-morning inversion hours outdoors; choose calm indoor movement until air clears.'
        : tier === 'missing_or_stale'
        ? 'Refresh current pollution data before stepping out for dawn walks; prefer light indoor movement while forecast data is unavailable.'
        : 'Avoid standing near idling traffic on morning walks; use lower-traffic residential lanes.';

    plans.push({
      roleId: 'senior_citizens',
      title: 'Senior Citizens (60+) Protection Plan',
      subtitle: 'Lower cardiopulmonary particle load without isolating indoor air',
      conditionBadge,
      environmentalSummary:
        tier === 'severe'
          ? 'Prioritize calm filtered indoor rooms and shift any essential errands out of early-morning and dusk smog peaks.'
          : 'Time light activity to lower-PM2.5 windows in the forecast and avoid chilly morning/evening inversion layers.',
      keyGuardrail:
        'Comfort & airflow note: Keep a comfortable low-resistance N95/FFP2 respirator handy for unavoidable road travel, and follow brief controlled airing rules rather than leaving rooms uncomfortably stuffy indefinitely.',
      linkedGuideId: 'ventilation',
      linkedGuideLabel: 'Forecast Ventilation Guide',
      actions: [
        {
          id: 'senior_citizens:morning',
          slot: 'Morning',
          timeHint: '06:00 AM – 11:00 AM',
          action: morningWalk,
        },
        {
          id: 'senior_citizens:afternoon',
          slot: 'Afternoon',
          timeHint: '11:00 AM – 04:30 PM',
          action:
            forecastWindowLabel && tier !== 'severe' && tier !== 'missing_or_stale'
              ? `Run a brief ${
                  ventilationPlan.recommendedDurationMinutes
                    ? `${ventilationPlan.recommendedDurationMinutes.min}–${ventilationPlan.recommendedDurationMinutes.max} min`
                    : '5–10 min'
                } fresh-air exchange during ${forecastWindowLabel} if needed, then close windows and resume filtration.`
              : 'Keep exterior windows closed during afternoon haze and run living-room HEPA filtration on Auto/Medium.',
        },
        {
          id: 'senior_citizens:evening',
          slot: 'Evening',
          timeHint: '05:00 PM – 10:30 PM',
          action:
            'Keep interior doors closed between kitchen and senior sleeping room during evening meal cooking, with kitchen exhaust active and indoor smoke avoided.',
        },
      ],
    });
  }

  // 3. Adults with Respiratory Vulnerabilities
  if (safeProfile.hasAsthmaOrRespiratory === true) {
    plans.push({
      roleId: 'respiratory_adults',
      title: 'Respiratory-Sensitive Adults Protection Plan',
      subtitle: 'Strict indoor source control & particulate trigger reduction',
      conditionBadge,
      environmentalSummary:
        tier === 'missing_or_stale'
          ? 'Forecast data is missing or stale—apply stricter trigger avoidance (>60 µg/m³ precautions) until refreshed.'
          : 'Applies stricter particulate and combustion trigger avoidance across both indoor cooking/smoke sources and outdoor rush hours.',
      keyGuardrail:
        'Non-clinical exposure scope: These steps target airborne irritant reduction (PM2.5, smoke, cooking fumes, NO₂/O₃). For personal symptoms, action plans, or medications, consult a qualified clinician.',
      linkedGuideId: 'source-control',
      linkedGuideLabel: 'Indoor Smoke Source Control',
      actions: [
        {
          id: 'respiratory_adults:morning',
          slot: 'Morning',
          timeHint: '06:00 AM – 11:00 AM',
          action:
            'Avoid dry sweeping or feather dusting (use a damp microfiber cloth on tables/windowsills) and ensure snug N95/FFP2 facial seal before roadside exposure.',
        },
        {
          id: 'respiratory_adults:afternoon',
          slot: 'Afternoon',
          timeHint: '11:00 AM – 04:30 PM',
          action:
            tier === 'severe'
              ? 'Skip strenuous outdoor exertion and maintain continuous HEPA filtration; use brief kitchen exhaust/venting only for cooking fumes.'
              : forecastWindowLabel
              ? `Keep heavy outdoor chores indoors or shift light errands to ${forecastWindowLabel} away from dense traffic plumes and midday ozone spikes.`
              : 'Use calm indoor HEPA rooms for exertion and avoid dusty or fume-heavy corridors.',
        },
        {
          id: 'respiratory_adults:evening',
          slot: 'Evening',
          timeHint: '05:00 PM – 10:30 PM',
          action:
            'Eliminate indoor incense, candles, dhoop, and tobacco smoke completely; pre-purge sleeping room with HEPA High for 30 minutes before rest.',
        },
      ],
    });
  }

  // 4. Daily Commuters
  const isActiveCommuter = Boolean(
    safeProfile.commuteMode &&
      safeProfile.commuteMode !== 'wfh' &&
      (safeProfile.commuteDurationMinutes ?? 45) > 0
  );
  if (isActiveCommuter) {
    const mode = safeProfile.commuteMode!;
    const modeLabel = mode.replace(/_/g, ' ');
    const bestCommuteWindow = commutePlan.recommendedWindow?.windowRangeLabel ?? forecastWindowLabel;
    const isOpenExposureMode = ['two_wheeler', 'open_auto', 'walking_cycling'].includes(mode);

    plans.push({
      roleId: 'daily_commuters',
      title: 'Daily Commuters Protection Plan',
      subtitle: `${modeLabel} transit (${safeProfile.commuteDurationMinutes ?? 45} min one-way)`,
      conditionBadge,
      environmentalSummary:
        bestCommuteWindow && tier !== 'missing_or_stale'
          ? `Forecast departure comparison highlights ${bestCommuteWindow} as a relatively lower-pollution departure window.`
          : 'Forecast departure ranking is currently unavailable—avoid heavy roadside idling plumes and rush-hour peaks where flexible.',
      keyGuardrail:
        'Mode protection note: Personal respirators or sealed cabin recirculation protect individual airways along traffic corridors, but do not lower outdoor city smog unless shifting to clean/shared electric transit.',
      linkedGuideId: 'kitchen-exhaust',
      linkedGuideLabel: 'Smart Commute Planner',
      actions: [
        {
          id: 'daily_commuters:morning',
          slot: 'Morning',
          timeHint: 'Departure Prep',
          action: isOpenExposureMode
            ? `Check N95/FFP2 nose-bridge and strap seal before ${modeLabel} travel${
                safeProfile.commuteDurationMinutes && safeProfile.commuteDurationMinutes >= 60
                  ? ' and pack a spare dry respirator for long trips'
                  : ''
              }.`
            : mode === 'car_cab'
            ? 'Close car windows completely and switch HVAC to internal recirculation (not fresh-air intake) on congested roads.'
            : 'Wear an N95/FFP2 respirator during outdoor platform waits, bus stops, and last-mile street walks.',
        },
        {
          id: 'daily_commuters:afternoon',
          slot: 'Afternoon',
          timeHint: 'Return / Timing Shift',
          action:
            bestCommuteWindow && tier !== 'missing_or_stale'
              ? `If schedule allows flexibility, shift return or errand trips toward ${bestCommuteWindow} when modeled roadside dispersion is relatively lower.`
              : 'Refresh hourly forecast before departing for afternoon/return transit; keep exertion moderate in traffic corridors.',
        },
        {
          id: 'daily_commuters:evening',
          slot: 'Evening',
          timeHint: 'Post-Commute Cleanup',
          action:
            'Rinse face, nose, and hands with plain water after arriving home, and store dusty outer jackets/helmets near the entryway away from bedrooms.',
        },
      ],
    });
  }

  // 5. Household Pets
  if (safeProfile.hasPets === true) {
    plans.push({
      roleId: 'household_pets',
      title: 'Household Pets Environmental Care Plan',
      subtitle: 'General species-appropriate PM10/PM2.5 reduction for companion dogs & cats',
      conditionBadge,
      environmentalSummary:
        tier === 'severe'
          ? 'Shorten dog outdoor potty walks away from heavy traffic and keep cats and indoor pets in smoke-free filtered rooms.'
          : 'Time dog walks to lower-pollution forecast periods and reduce settled roadside dust tracked onto fur and paws.',
      keyGuardrail:
        'Animal welfare warning: NEVER place human masks or tight respirators over a dog’s or cat’s muzzle/snout—this impairs panting, airflow, and heat regulation. Consult a licensed veterinarian for any pet health concerns.',
      linkedGuideId: 'damp-dusting',
      linkedGuideLabel: 'Damp Dusting & Surface Care',
      actions: [
        {
          id: 'household_pets:morning',
          slot: 'Morning',
          timeHint: '06:00 AM – 11:00 AM',
          action:
            tier === 'severe' || tier === 'elevated'
              ? 'Keep morning dog relief walks brief away from roadside curb exhaust; keep cats and small indoor pets inside filtered rooms.'
              : 'Walk dogs along quieter inner paths away from idling tailpipes and ensure fresh clean water bowls indoors.',
        },
        {
          id: 'household_pets:afternoon',
          slot: 'Afternoon',
          timeHint: '11:00 AM – 04:30 PM',
          action:
            forecastWindowLabel && tier !== 'severe' && tier !== 'missing_or_stale'
              ? `Schedule longer dog exercise around ${forecastWindowLabel} away from dusty construction or main roads.`
              : 'Focus on indoor enrichment games rather than prolonged outdoor runs while pollution or forecast uncertainty persists.',
        },
        {
          id: 'household_pets:evening',
          slot: 'Evening',
          timeHint: '05:00 PM – 10:30 PM',
          action:
            'Wipe dog paws and belly/fur with a clean damp cloth after evening walks so settled soot is not ingested during self-grooming; keep sleeping areas free of incense, candles, and smoke.',
        },
      ],
    });
  }

  return {
    conditionTier: tier,
    currentPm25,
    forecastWindowLabel,
    activeRoleIds: plans.map((p) => p.roleId),
    plans,
    privacyAndScopeNotice: PRIVACY_AND_SCOPE_NOTICE,
    dataDisclaimer: ventilationPlan.dataDisclaimer,
  };
}
