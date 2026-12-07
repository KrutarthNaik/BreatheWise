import { AirQualityData } from '../types/airQuality';
import { HouseholdProfile } from '../types/profile';
import { DailyPersonalizedRoutine } from '../types/routine';

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface AssistantRecommendation {
  action: string;
  reason: string;
  personalExposureImpact: string;
  communityImpact: string;
  effort: 'Low' | 'Medium' | 'High';
}

export interface AssistantSource {
  title: string;
  url?: string;
}

export interface AssistantStructuredResponse {
  summary: string;
  pollutionContext: string;
  recommendations: AssistantRecommendation[];
  precautions: string[];
  sources: AssistantSource[];
  demoMode?: boolean;
  notice?: string;
  errorNotice?: string;
}

export interface AssistantChatRequest {
  message: string;
  messages?: ChatMessage[];
  profile?: HouseholdProfile;
  airQuality?: AirQualityData;
}

export interface AdvisorRequest {
  profile: HouseholdProfile;
  airQuality: AirQualityData;
}

export interface ChatRequest {
  messages: ChatMessage[];
  profile?: HouseholdProfile;
  airQuality?: AirQualityData;
}

export function resolveApiBaseUrl(rawUrl?: string): string {
  const envUrl =
    rawUrl !== undefined
      ? rawUrl
      : (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_API_URL) || '';
  if (typeof envUrl !== 'string') return '';
  return envUrl
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/api$/i, '');
}

const API_BASE = resolveApiBaseUrl();
const API_TIMEOUT_MS = 15000;

function isValidRoutine(candidate: unknown): candidate is DailyPersonalizedRoutine {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return false;
  const r = candidate as Record<string, any>;
  if (!r.slots || typeof r.slots !== 'object') return false;
  const { morning, afternoon, evening } = r.slots;
  return [morning, afternoon, evening].every(
    (slot) =>
      slot &&
      typeof slot === 'object' &&
      typeof slot.slotName === 'string' &&
      typeof slot.commuteAdvice === 'string' &&
      typeof slot.ventilationAdvice === 'string' &&
      typeof slot.indoorPurifierAdvice === 'string' &&
      Array.isArray(slot.actionChecklist)
  );
}

function normalizeStructuredResponse(
  raw: unknown,
  request: AssistantChatRequest
): AssistantStructuredResponse {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Assistant API returned an unexpected response shape.');
  }
  const data = raw as Record<string, any>;
  if (typeof data.summary !== 'string' || !data.summary.trim()) {
    throw new Error('Assistant API response did not include a valid summary.');
  }

  const recommendations: AssistantRecommendation[] = Array.isArray(data.recommendations)
    ? data.recommendations
        .filter((rec: unknown): rec is Record<string, any> => Boolean(rec && typeof rec === 'object'))
        .map((rec) => ({
          action: typeof rec.action === 'string' ? rec.action : 'Follow protective air-quality guidance',
          reason: typeof rec.reason === 'string' ? rec.reason : '',
          personalExposureImpact: typeof rec.personalExposureImpact === 'string' ? rec.personalExposureImpact : '',
          communityImpact: typeof rec.communityImpact === 'string' ? rec.communityImpact : 'Neutral',
          effort: rec.effort === 'Low' || rec.effort === 'Medium' || rec.effort === 'High' ? rec.effort : 'Medium',
        }))
    : [];

  const precautions: string[] = Array.isArray(data.precautions)
    ? data.precautions.filter((p: unknown): p is string => typeof p === 'string' && p.trim().length > 0)
    : [];

  const sources: AssistantSource[] = Array.isArray(data.sources)
    ? data.sources
        .filter(
          (s: unknown): s is Record<string, any> =>
            Boolean(s && typeof s === 'object' && typeof (s as Record<string, any>).title === 'string')
        )
        .map((s) => ({
          title: s.title,
          url: typeof s.url === 'string' && /^https?:\/\//i.test(s.url) ? s.url : undefined,
        }))
    : [];

  const city = request.profile?.cityName || request.airQuality?.city || 'your area';
  return {
    summary: data.summary,
    pollutionContext:
      typeof data.pollutionContext === 'string'
        ? data.pollutionContext
        : `Environmental context for ${city}.`,
    recommendations,
    precautions,
    sources,
    demoMode: Boolean(data.demoMode),
    notice: typeof data.notice === 'string' ? data.notice : undefined,
    errorNotice: typeof data.errorNotice === 'string' ? data.errorNotice : undefined,
  };
}

/**
 * Sends a query to the BreatheWise Gemini assistant backend (/api/assistant/chat),
 * immediately using the deterministic local engine when offline.
 */
export async function sendAssistantChat(
  request: AssistantChatRequest
): Promise<AssistantStructuredResponse> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return getClientFallbackAssistantResponse(
      request,
      'Offline mode: answered locally using cached pollution context and household profile.'
    );
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  try {
    const res = await fetch(`${API_BASE}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      throw new Error(errorData.error || `Server responded with HTTP ${res.status}`);
    }

    const data: unknown = await res.json();
    return normalizeStructuredResponse(data, request);
  } catch (err: any) {
    const message =
      err?.name === 'AbortError'
        ? 'Assistant server request timed out'
        : err?.message || 'Backend unreachable';
    console.warn('Backend /api/assistant/chat failed or unreachable, activating client demo fallback:', err);
    return getClientFallbackAssistantResponse(request, message);
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Legacy plain-text chat endpoint wrapper for backwards compatibility.
 */
export async function sendChatMessage(request: ChatRequest): Promise<string> {
  try {
    const lastMsg = request.messages[request.messages.length - 1]?.content || '';
    const structured = await sendAssistantChat({
      message: lastMsg,
      messages: request.messages,
      profile: request.profile,
      airQuality: request.airQuality,
    });
    return structured.summary;
  } catch (err: any) {
    console.warn('Backend chat API failed, using fallback:', err);
    return 'Unable to fetch response from assistant.';
  }
}

export async function fetchPersonalizedRoutine(request: AdvisorRequest): Promise<DailyPersonalizedRoutine> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return generateLocalGroundedRoutine(request.profile, request.airQuality);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  try {
    const res = await fetch(`${API_BASE}/api/advisor/routine`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`Advisor API error: ${res.status}`);
    }

    const data: unknown = await res.json();
    const routine = data && typeof data === 'object' ? (data as any).routine : null;
    if (!isValidRoutine(routine)) {
      throw new Error('Advisor API returned an invalid routine payload.');
    }
    return routine;
  } catch (err) {
    console.warn('Backend routine API unavailable, generating local grounded routine:', err);
    return generateLocalGroundedRoutine(request.profile, request.airQuality);
  } finally {
    clearTimeout(timeoutId);
  }
}

function getValidPm25(airQuality?: AirQualityData): number | null {
  const val = airQuality?.current?.pm2_5;
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : null;
}

function getClientFallbackAssistantResponse(
  request: AssistantChatRequest,
  errorMessage?: string
): AssistantStructuredResponse {
  const q = (request.message || '').toLowerCase();
  const city = request.profile?.cityName || request.airQuality?.city || 'your area';
  const pm25 = getValidPm25(request.airQuality);
  const isSimulated = Boolean(request.airQuality?.isFallback);
  const sourceLabel = isSimulated
    ? 'simulated demonstration dataset (NOT live sensor or live model reading)'
    : request.airQuality?.isStale
    ? 'stale cached Open-Meteo model estimate (NOT live)'
    : request.airQuality?.isCached
    ? 'cached Open-Meteo model estimate'
    : 'Open-Meteo European/US dispersion model';

  if (q.includes('plant') || q.includes('snake plant') || q.includes('areca') || q.includes('spider')) {
    return {
      summary:
        'Scientific consensus demonstrates that houseplants, while biophilic, do not provide measurable particulate (PM2.5/PM10) reduction in domestic living volumes during winter smog episodes.',
      pollutionContext:
        pm25 !== null
          ? `PM2.5 in ${city} is ${pm25} μg/m³ (${sourceLabel}). Household biological absorption is negligible compared to ambient particle concentrations.`
          : `Current PM2.5 data for ${city} is unavailable. Regardless of outdoor readings, potted plants cannot replace mechanical HEPA filtration.`,
      recommendations: [
        {
          action: 'Rely on Certified H13+ HEPA Air Filtration',
          reason:
            'Mechanical HEPA filters utilize dense microfiber media that capture 99.97% of particles down to 0.3 microns at high air volume throughput.',
          personalExposureImpact: 'Substantially reduces airborne fine particulate concentration in sealed bedrooms and living areas.',
          communityImpact: 'Neutral (Personal protective barrier; does not clean outdoor ambient city air).',
          effort: 'Medium',
        },
        {
          action: 'Keep Potted Plants for Biophilic Well-being, Not Smog Extraction',
          reason: 'The 1989 NASA Clean Air Study measured gaseous VOCs in tiny closed chambers, not particulate matter in open rooms.',
          personalExposureImpact: 'Supports indoor greenery without reducing inhaled particulate load.',
          communityImpact: 'Neutral',
          effort: 'Low',
        },
      ],
      precautions: [
        'Avoid over-watering indoor planters during smog events to prevent excess humidity and mold spore growth in sealed spaces.',
      ],
      sources: [
        {
          title: 'Waring et al. (2019) Potted Plants Do Not Improve Indoor Air Quality',
          url: 'https://www.nature.com/articles/s41370-019-0175-9',
        },
      ],
      demoMode: true,
      errorNotice: errorMessage ? `Offline / fallback mode: ${errorMessage}` : undefined,
    };
  }

  if (q.includes('jog') || q.includes('run') || q.includes('exercise') || q.includes('walk') || q.includes('workout') || q.includes('play')) {
    const isHigh = pm25 === null || pm25 > 90;
    return {
      summary:
        pm25 === null
          ? `PM2.5 data for ${city} is unavailable. Prefer indoor or low-traffic activity until live atmospheric estimates can be checked.`
          : isHigh
          ? `Vigorous outdoor exercise or play is discouraged in ${city} at PM2.5 ${pm25} μg/m³. Move activity indoors into a filtered room.`
          : `Lower outdoor particulate levels in ${city} (PM2.5: ${pm25} μg/m³) permit lighter activity away from traffic corridors, though sensitive groups should stay cautious.`,
      pollutionContext:
        pm25 !== null
          ? `PM2.5 in ${city} is ${pm25} μg/m³ (${sourceLabel}; ${(pm25 / 15).toFixed(1)}× the WHO 24-hr guideline).`
          : `Live PM2.5 data for ${city} is unavailable.`,
      recommendations: [
        {
          action: isHigh ? 'Move Exercise Indoors with HEPA Filtration' : 'Schedule Lighter Activity Around Midday Away from Roads',
          reason: 'Aerobic exertion raises breathing minute-volume and pulls fine particles deeper into the lower airways.',
          personalExposureImpact: 'Reduces inhaled fine particulate dose during physical activity.',
          communityImpact: 'Neutral (Personal exposure mitigation choice).',
          effort: 'Low',
        },
      ],
      precautions: [
        'Children, seniors, and individuals with asthma should avoid outdoor exertion when PM2.5 exceeds 90 μg/m³ or readings are unavailable.',
        'This guidance provides environmental exposure mitigation strategies and is not a medical diagnosis.',
      ],
      sources: [
        {
          title: 'WHO Global Air Quality Guidelines',
          url: 'https://www.who.int/news-room/fact-sheets/detail/ambient-(outdoor)-air-quality-and-health',
        },
      ],
      demoMode: true,
      errorNotice: errorMessage ? `Offline / fallback mode: ${errorMessage}` : undefined,
    };
  }

  if (q.includes('mask') || q.includes('n95') || q.includes('ffp2') || q.includes('commute') || q.includes('two-wheeler') || q.includes('scooter') || q.includes('bike')) {
    return {
      summary:
        pm25 !== null
          ? `For commuting in ${city} (PM2.5: ${pm25} μg/m³), use a tightly sealed N95 or FFP2 respirator rather than cloth or loose surgical masks.`
          : `For road commuting in ${city}, use a tightly sealed N95 or FFP2 respirator during traffic exposure.`,
      pollutionContext:
        pm25 !== null
          ? `PM2.5 in ${city} is ${pm25} μg/m³ (${sourceLabel}). Open-vehicle commuters face direct roadside tailpipe plumes.`
          : `Live PM2.5 data for ${city} is unavailable.`,
      recommendations: [
        {
          action: 'Wear a NIOSH N95 or EN 149 FFP2 Respirator with Snug Nose-Bridge Seal',
          reason: 'Cloth and surgical masks have perimeter gaps; certified electrostatic N95/FFP2 media captures ≥95% of ≥0.3 μm particles when properly fitted (NIOSH 42 CFR Part 84).',
          personalExposureImpact: 'Filters inhaled particulates along congested corridors.',
          communityImpact: 'Neutral (Personal protective barrier; does not reduce ambient traffic emissions).',
          effort: 'Low',
        },
        {
          action: 'Shift Non-Essential Trips Toward Midday When Possible or Use Enclosed Electric Transit',
          reason: 'Midday solar mixing disperses nocturnal inversion plumes, and electric transit lowers tailpipe NO₂ and soot.',
          personalExposureImpact: 'Lowers peak roadside particulate intake.',
          communityImpact: 'Reduces direct urban tailpipe emissions when replacing solo fuel vehicles.',
          effort: 'Medium',
        },
      ],
      precautions: [
        'Check facial seal before stepping outside and replace damp or damaged respirators.',
        'This guidance provides environmental exposure mitigation strategies and is not a medical diagnosis.',
      ],
      sources: [
        {
          title: 'US EPA AirNow Health Guide for Particle Pollution',
          url: 'https://www.airnow.gov/air-quality-and-health/your-health/',
        },
      ],
      demoMode: true,
      errorNotice: errorMessage ? `Offline / fallback mode: ${errorMessage}` : undefined,
    };
  }

  if (q.includes('purifier') || q.includes('hepa') || q.includes('cadr') || q.includes('position') || q.includes('sleep') || q.includes('night')) {
    const cadrNote =
      typeof request.profile?.roomSizeSqft === 'number' && Number.isFinite(request.profile.roomSizeSqft) && request.profile.roomSizeSqft >= 50
        ? ` For your ${request.profile.roomSizeSqft} sq ft room, target CADR ≥ ${Math.ceil(request.profile.roomSizeSqft * 1.55)} CFM (AHAM AC-1).`
        : '';
    return {
      summary: `Place your HEPA air purifier with at least 1 foot of unobstructed 360° clearance inside a closed bedroom 30 minutes before sleep.${cadrNote}`,
      pollutionContext:
        pm25 !== null
          ? `Outdoor PM2.5 in ${city} is ${pm25} μg/m³ (${sourceLabel}). Closing bedroom doors keeps filtered air concentrated around sleepers.`
          : `Live PM2.5 data for ${city} is unavailable.${cadrNote}`,
      recommendations: [
        {
          action: 'Run Purifier on High 30 Minutes Before Bedtime, Then Switch to Sleep/Auto',
          reason: 'Purging settled and infiltrated indoor particles before sleep maintains lower overnight exposure without disruptive fan noise.',
          personalExposureImpact: 'Maintains a cleaner overnight breathing zone in bedrooms.',
          communityImpact: 'Neutral (Personal indoor filtration).',
          effort: 'Low',
        },
        {
          action: 'Vacuum Mesh Pre-Filter Every Two Weeks and Keep Doors/Windows Sealed at Night',
          reason: 'Removes coarse dust buildup so airflow and HEPA capture stay effective.',
          personalExposureImpact: 'Sustains purifier Clean Air Delivery Rate throughout winter smog.',
          communityImpact: 'Neutral',
          effort: 'Low',
        },
      ],
      precautions: [
        'Avoid ozone-generating ionizers; use mechanical H13/H14 HEPA filtration.',
      ],
      sources: [
        {
          title: 'US EPA Guide to Air Cleaners in the Home',
          url: 'https://www.epa.gov/indoor-air-quality-iaq/air-cleaners-and-air-filters-home',
        },
      ],
      demoMode: true,
      errorNotice: errorMessage ? `Offline / fallback mode: ${errorMessage}` : undefined,
    };
  }

  return {
    summary:
      pm25 !== null
        ? `Based on current ${isSimulated ? 'simulated ' : ''}conditions in ${city} (PM2.5: ${pm25} μg/m³), prioritize certified N95 respirators for outdoor transit and keep purifiers running in sealed bedrooms.`
        : `Live PM2.5 data for ${city} is currently unavailable. Prioritize certified N95 respirators in traffic corridors, kitchen exhaust use, and indoor HEPA filtration until live readings refresh.`,
    pollutionContext:
      pm25 !== null
        ? `Fine particulate (PM2.5) is ${pm25} μg/m³ via ${sourceLabel} (${(pm25 / 15).toFixed(1)}× the WHO 24-hr guideline).`
        : `Current PM2.5 reading for ${city} is unavailable.`,
    recommendations: [
      {
        action: 'Wear a Well-Fitted N95/FFP2 Respirator Outdoors',
        reason: 'Cloth and surgical masks have perimeter leakage. N95 masks provide tighter facial sealing against sub-micron particles.',
        personalExposureImpact: 'Filters fine particulates from reaching lower airways during outdoor exposure.',
        communityImpact: 'Neutral (Personal protective barrier; does not reduce outdoor ambient pollution).',
        effort: 'Low',
      },
      {
        action: 'Restrict Natural Ventilation to the Midday Window (1:00 PM – 2:30 PM) When Outdoor Levels Permit',
        reason: 'Midday solar warming expands the atmospheric boundary layer, dispersing the nocturnal inversion blanket.',
        personalExposureImpact: 'Clears accumulated indoor carbon dioxide while limiting early-morning soot ingress.',
        communityImpact: 'Neutral',
        effort: 'Low',
      },
      {
        action: 'Operate Kitchen Exhaust During All Cooking Sessions',
        reason: 'Oil frying and spice tempering release ultra-fine particulate matter that quickly migrates across living spaces.',
        personalExposureImpact: 'Prevents acute indoor particulate accumulation in bedrooms.',
        communityImpact: 'Reduces residential combustion emissions when paired with electric/induction cooking.',
        effort: 'Medium',
      },
    ],
    precautions: [
      'Children and seniors should avoid morning outdoor exercise during cold smog inversion peaks.',
      'This guidance provides environmental exposure mitigation strategies and is not a medical diagnosis.',
    ],
    sources: [
      {
        title: 'WHO Global Air Quality Guidelines',
        url: 'https://www.who.int/news-room/fact-sheets/detail/ambient-(outdoor)-air-quality-and-health',
      },
      {
        title: 'US EPA AirNow Health Guide for Particle Pollution',
        url: 'https://www.airnow.gov/air-quality-and-health/your-health/',
      },
    ],
    demoMode: true,
    errorNotice: errorMessage ? `Backend connection note: ${errorMessage}` : undefined,
  };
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

export function getForecastLowerExposureWindow(aq?: AirQualityData): string | undefined {
  const hourlyPm25 = aq?.hourly?.pm2_5 ?? [];
  const hourlyTimes = aq?.hourly?.time ?? [];
  const count = Math.min(24, hourlyPm25.length, hourlyTimes.length);
  if (count === 0) return undefined;

  let minVal = Infinity;
  let minIdx = -1;
  for (let i = 0; i < count; i++) {
    const v = hourlyPm25[i];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < minVal) {
      minVal = v;
      minIdx = i;
    }
  }

  if (minIdx < 0) return undefined;

  const currentPm25 = getValidPm25(aq);
  if (currentPm25 !== null && minVal >= currentPm25) {
    return undefined;
  }

  const hour = parseForecastHour(hourlyTimes[minIdx]);
  if (hour === null) return undefined;

  const guidelineNote = minVal > 15 ? ' — still above WHO 24-hr guideline; N95 advised' : '';
  return `${formatHour12(hour)}–${formatHour12(hour + 1)} (forecast PM2.5 ≈ ${minVal.toFixed(0)} μg/m³${guidelineNote})`;
}

export function generateLocalGroundedRoutine(
  profile: HouseholdProfile,
  aq: AirQualityData
): DailyPersonalizedRoutine {
  const pm25 = getValidPm25(aq);
  const isSevere = pm25 !== null && pm25 > 120;
  const isSimulated = Boolean(aq?.isFallback);
  const hasKidsOrElderly = Boolean(
    profile?.hasChildren || profile?.hasElderly || profile?.hasAsthmaOrRespiratory
  );
  const hasIndoorSmoke = Boolean(profile?.hasIncenseBurning || profile?.hasIndoorSmoking);
  const cityName = profile?.cityName || aq?.city || 'your area';

  const lowerWindowStr = getForecastLowerExposureWindow(aq);

  const commuteTimingLabel: Record<HouseholdProfile['commuteTiming'], string> = {
    early_morning: 'early morning (5–7 AM)',
    morning: 'morning (7–9 AM)',
    midday: 'midday (11 AM–1 PM)',
    evening: 'evening (5–8 PM)',
    night: 'night (8 PM–midnight)',
    flexible: 'flexible hours',
  };
  const timingLabel = commuteTimingLabel[profile?.commuteTiming ?? 'morning'] || 'morning (7–9 AM)';

  const commuteMode = profile?.commuteMode ?? 'metro_bus';
  const highExposureModes = ['two_wheeler', 'open_auto', 'walking_cycling'];
  const isHighExposureCommute = highExposureModes.includes(commuteMode);

  let purifierHint = profile?.hasAirPurifier
    ? 'Switch purifier to High in living room / kitchen area before breakfast.'
    : 'Keep inner doors shut to maintain a cleaner bedroom sanctuary.';
  if (profile?.hasAirPurifier && typeof profile.roomSizeSqft === 'number' && Number.isFinite(profile.roomSizeSqft) && profile.roomSizeSqft > 0) {
    const cadr = Math.ceil(profile.roomSizeSqft * 1.55);
    purifierHint += ` CADR guidance: your ${profile.roomSizeSqft} sq ft room needs ≥${cadr} CFM (Source: AHAM AC-1 standard).`;
  }

  const indoorSmokeWarning = hasIndoorSmoke
    ? `Your profile indicates indoor smoke sources${profile?.hasIncenseBurning ? ' (incense/agarbatti)' : ''}${profile?.hasIndoorSmoking ? ' (tobacco smoke)' : ''}. These create acute indoor PM2.5 spikes — avoid use during high outdoor pollution days and always run kitchen exhaust or air out briefly after.`
    : undefined;

  const morningCommuteAdvice = isHighExposureCommute
    ? `Your commute mode (${commuteMode.replace(/_/g, ' ')}) at ${timingLabel} offers minimal respiratory protection. Wear an airtight N95/FFP2 mask without exception. Avoid breathing through an open mouth at traffic signals.`
    : commuteMode === 'wfh'
    ? 'Working from home — minimal morning transit exposure. Focus on indoor air quality during meal preparation.'
    : `For ${commuteMode.replace(/_/g, ' ')} during ${timingLabel}, keep windows/doors rolled up with AC on internal recirculation mode.`;

  const earlyMorningAlert =
    profile?.commuteTiming === 'early_morning' && isHighExposureCommute
      ? 'Early morning commuters typically face dense particulate trapping before sunrise. An N95 respirator is critical.'
      : undefined;

  const overallAdvisory =
    pm25 === null
      ? `Live PM2.5 data for ${cityName} is currently unavailable. Apply precautionary indoor filtration and traffic-corridor masking until live estimates refresh.`
      : isSevere
      ? `${isSimulated ? 'Simulated severe winter smog scenario' : 'Elevated winter particulate accumulation'} in ${cityName} (PM2.5: ${pm25} μg/m³). High exposure risk during morning and evening rush hours.`
      : `Modelled PM2.5 in ${cityName} is ${pm25} μg/m³. Practice timed window management and wear masks on busy roads.`;

  return {
    date: new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }),
    location: cityName,
    severityLevel: pm25 === null ? 'Precautionary Advisory' : isSevere ? 'High Smog Alert' : 'Moderate Smog Advisory',
    overallAdvisory,
    slots: {
      morning: {
        timeRange: '06:00 AM – 11:00 AM',
        slotName: 'Morning',
        icon: 'SunDim',
        summary: 'Peak nocturnal smog trapping and low boundary layer.',
        commuteAdvice: morningCommuteAdvice,
        ventilationAdvice:
          'Keep exterior windows tightly shut. Smog often concentrates near ground level in early morning cold air.',
        indoorPurifierAdvice: purifierHint,
        saferTimeWindow: lowerWindowStr,
        indoorSmokeWarning,
        outdoorVulnerabilityAlert:
          earlyMorningAlert ??
          (hasKidsOrElderly
            ? 'Vulnerable family members (children, seniors, or asthmatics) should avoid morning outdoor play or walks.'
            : undefined),
        actionChecklist: [
          'Pre-check N95 mask seal before stepping outside',
          'Ensure exhaust fan is ON while preparing morning meals',
          'Keep bedroom air purifier running on sleep/auto',
          ...(hasIndoorSmoke
            ? ['Do not burn incense or smoke indoors — open a window + run exhaust for 15 mins instead']
            : []),
        ],
      },
      afternoon: {
        timeRange: '11:00 AM – 04:30 PM',
        slotName: 'Afternoon',
        icon: 'Sun',
        summary: 'Solar heating lifts the atmospheric boundary layer; typically lowest daily PM2.5 window.',
        commuteAdvice:
          profile?.commuteTiming === 'midday'
            ? `Midday generally offers lower particulate levels than morning or evening rush hours. ${isHighExposureCommute ? 'Still wear an N95 on busy roads.' : 'Keep vehicle windows closed in traffic.'}`
            : 'Relatively lower-exposure window of the day for essential errands or transit.',
        ventilationAdvice:
          pm25 !== null && pm25 < 150
            ? 'Quick cross-ventilation window (15–20 minutes) permitted around 1:30 PM to clear built-up indoor CO₂ and cooking moisture.'
            : 'Keep windows sealed or cracked slightly only if indoor stuffiness is high; otherwise maintain filtration.',
        indoorPurifierAdvice: 'Purifiers can run on Auto or Medium mode to conserve energy.',
        saferTimeWindow: lowerWindowStr,
        outdoorVulnerabilityAlert: undefined,
        actionChecklist: [
          'Brief 15-min airing out between 1:00 PM and 2:30 PM if outdoor PM2.5 allows',
          'Wipe window sills and flat surfaces with a damp microfiber cloth to pick up settled soot',
          'Stay hydrated to keep respiratory mucous membranes moist',
        ],
      },
      evening: {
        timeRange: '05:00 PM – 10:30 PM',
        slotName: 'Evening',
        icon: 'Moon',
        summary: 'Cooling ground traps smog again; dinner cooking creates indoor PM spikes.',
        commuteAdvice:
          profile?.commuteTiming === 'evening' || profile?.commuteTiming === 'night'
            ? `Your ${timingLabel} commute coincides with rising evening smog and traffic emissions. ${isHighExposureCommute ? 'N95 respirator is strongly advised — evening inversion is building.' : 'Keep vehicle cabin fully sealed and use AC recirculation.'}`
            : 'Evening rush hour traffic combines with cooling air. Wear an N95 mask during home commute.',
        ventilationAdvice: 'Seal all windows before sunset (around 5:30 PM) to limit incoming evening smog plumes.',
        indoorPurifierAdvice: 'Move air purifier to main sleeping area 30 minutes before sleep and run on High to scrub air.',
        saferTimeWindow: lowerWindowStr,
        indoorSmokeWarning,
        outdoorVulnerabilityAlert: hasKidsOrElderly
          ? 'Children outdoor sports after 5:30 PM should be moved indoors.'
          : undefined,
        actionChecklist: [
          'Operate kitchen exhaust fan on maximum during evening tadka or frying',
          'Seal doors and run bedroom air purifier before turning in',
          'Clean nose and face with fresh water after arriving home from commute',
          ...(hasIndoorSmoke
            ? ['Avoid incense or tobacco smoke indoors — peak evening smog makes indoor sources especially harmful']
            : []),
        ],
      },
    },
  };
}
