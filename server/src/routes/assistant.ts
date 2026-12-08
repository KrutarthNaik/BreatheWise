import { Router, Request, Response } from 'express';
import {
  genAI,
  geminiModelName,
  BREATHEWISE_ASSISTANT_SYSTEM_INSTRUCTION,
  parseGeminiJson,
  resolveVerifiedSources,
  withTimeout,
} from '../gemini.js';

export const assistantRouter = Router();

export type GeminiGenerateFn = (params: {
  model: string;
  contents: Array<{ role: string; parts: Array<{ text: string }> }>;
  config: Record<string, unknown>;
}) => Promise<{ text?: string }>;

let geminiGenerateOverride: GeminiGenerateFn | null = null;

export function setGeminiGenerateOverrideForTests(fn: GeminiGenerateFn | null): void {
  geminiGenerateOverride = fn;
}

// Basic in-memory rate limiting per client IP (30 requests per 60 seconds)
const rateLimitMap = new Map<string, number[]>();
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 30;

// Bounded non-sensitive response cache & in-flight request deduplication
interface CachedAssistantEntry {
  payload: Record<string, any>;
  expiresAt: number;
}
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 40;
const GEMINI_TIMEOUT_MS = 10_000;
const MAX_HISTORY_TURNS = 4;
const MAX_HISTORY_CHARS = 280;

const responseCache = new Map<string, CachedAssistantEntry>();
const inFlightGeminiRequests = new Map<string, Promise<Record<string, any>>>();

export function resetAssistantStateForTests(): void {
  rateLimitMap.clear();
  responseCache.clear();
  inFlightGeminiRequests.clear();
  geminiGenerateOverride = null;
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const timestamps = rateLimitMap.get(ip) || [];
  const validTimestamps = timestamps.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);

  if (validTimestamps.length >= MAX_REQUESTS_PER_WINDOW) {
    return false;
  }

  validTimestamps.push(now);
  rateLimitMap.set(ip, validTimestamps);
  return true;
}

function getValidNonNegativeNumber(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : null;
}

function describeSource(airQuality: any): string {
  if (airQuality?.isFallback) {
    return 'Simulated winter smog demonstration dataset (NOT live sensor or live model reading)';
  }
  const base =
    typeof airQuality?.source === 'string' && airQuality.source.trim()
      ? airQuality.source.trim()
      : 'Open-Meteo European/US Atmospheric Dispersion Model';
  const statusFlags: string[] = [];
  if (airQuality?.isStale) statusFlags.push('stale cached estimate');
  else if (airQuality?.isCached) statusFlags.push('cached estimate');
  const suffix = statusFlags.length > 0 ? ` (${statusFlags.join(', ')})` : '';
  return `${base}${suffix} — Note: Modelled atmospheric dispersion, NOT official CPCB ground-sensor data`;
}

function sanitizeEffort(effort: unknown): 'Low' | 'Medium' | 'High' {
  if (effort === 'Low' || effort === 'Medium' || effort === 'High') return effort;
  return 'Medium';
}

export function containsSensitiveText(text: string): boolean {
  const q = text.toLowerCase();
  if (/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(text)) return true;
  if (/\b\d{7,}\b/.test(text)) return true;
  return (
    q.includes('my name is') ||
    q.includes('medical record') ||
    q.includes('prescription') ||
    q.includes('diagnosis') ||
    q.includes('hospital')
  );
}

function isDisqualifiedFromCannedRouting(query: string, priorHistoryCount: number): boolean {
  const q = query.toLowerCase();
  if (query.length > 140) return true;
  if ((query.match(/\?/g) || []).length > 1) return true;
  if (priorHistoryCount > 0) return true;
  const complexSignals = [
    'compare',
    'explain why',
    'what if',
    'elaborate',
    'previous',
    'earlier',
    'symptom',
    'wheez',
    'cough',
    'inhaler',
    'medication',
    'doctor',
    'pregnant',
    'landlord',
    'office',
    'radon',
    'mold',
    'wildfire',
    'voc',
    'formaldehyde',
    'pet',
    'dog',
    'cat',
  ];
  return complexSignals.some((term) => q.includes(term));
}

function scopeHouseholdContextForQuery(
  query: string,
  profile: any
): { summaryText: string; sharedFields: string[]; cacheFingerprint: string } {
  const sharedFields: string[] = ['city'];
  if (!profile || typeof profile !== 'object') {
    return {
      summaryText: 'Default household (no custom profile flags shared)',
      sharedFields,
      cacheFingerprint: 'default',
    };
  }

  const q = query.toLowerCase();
  const isOutdoorOrGeneral =
    /\b(outdoor|jog|run|exercise|play|walk|school|child|senior|elderly|asthma|safe|today|smog)\b/.test(q) ||
    !/\b(plant|mask|n95|purifier|hepa|cadr|cook|kitchen|window|ventilat)\b/.test(q);
  const isCommuteOrMask = /\b(commut|transit|two-wheeler|scooter|bike|auto|metro|car|mask|n95|ffp2)\b/.test(q);
  const isIndoorOrFiltration =
    /\b(purifier|hepa|cadr|indoor|bedroom|sleep|night|cook|kitchen|exhaust|incense|smoke|window|ventilat|plant)\b/.test(q);
  const isCookingOrSource = /\b(cook|kitchen|exhaust|tadka|fry|incense|agarbatti|smoke|vent)\b/.test(q);

  const lines: string[] = [];

  if (isOutdoorOrGeneral || isIndoorOrFiltration) {
    const groups = [
      profile.hasChildren ? 'Children' : null,
      profile.hasElderly ? 'Seniors(60+)' : null,
      profile.hasAsthmaOrRespiratory ? 'Respiratory-sensitive' : null,
    ].filter(Boolean);
    if (groups.length > 0) {
      lines.push(`Vulnerabilities: ${groups.join(', ')}`);
      sharedFields.push('vulnerability flags');
    }
  }

  if (isCommuteOrMask) {
    const mode = typeof profile.commuteMode === 'string' ? profile.commuteMode.replace(/_/g, ' ') : 'metro_bus';
    const dur = typeof profile.commuteDurationMinutes === 'number' ? profile.commuteDurationMinutes : 30;
    lines.push(`Commute: ${mode} (${dur}m)`);
    sharedFields.push('commute mode & duration');
  }

  if (isCookingOrSource) {
    lines.push(
      `Cooking: ${profile.cookingFuel || 'lpg'}, exhaust=${profile.hasKitchenExhaust ? 'yes' : 'no'}, incense=${
        profile.hasIncenseBurning ? 'yes' : 'no'
      }`
    );
    sharedFields.push('cooking & indoor smoke flags');
  }

  if (isIndoorOrFiltration || isCommuteOrMask) {
    const equip: string[] = [];
    if (isIndoorOrFiltration) {
      equip.push(`purifiers=${profile.purifierCount ?? (profile.hasAirPurifier ? 1 : 0)} (HEPA:${profile.hasHEPAFilter ? 'y' : 'n'})`);
      sharedFields.push('purifier/HEPA status');
      if (typeof profile.roomSizeSqft === 'number' && profile.roomSizeSqft >= 50) {
        equip.push(`room=${Math.round(profile.roomSizeSqft)}sqft`);
        sharedFields.push('room size');
      }
    }
    if (isCommuteOrMask) {
      equip.push(`N95_stocked=${profile.hasN95Masks ? 'y' : 'n'}`);
      sharedFields.push('N95 stock flag');
    }
    if (equip.length > 0) {
      lines.push(`Equipment: ${equip.join(', ')}`);
    }
  }

  const summaryText = lines.length > 0 ? lines.join('; ') : 'Minimal city context only';
  return {
    summaryText,
    sharedFields: Array.from(new Set(sharedFields)),
    cacheFingerprint: summaryText.toLowerCase(),
  };
}

function buildBoundedHistorySnippet(messages: unknown): { text: string; priorCount: number } {
  if (!Array.isArray(messages) || messages.length <= 1) {
    return { text: '', priorCount: 0 };
  }
  // Exclude current last turn since userQuery carries it cleanly
  const prior = messages
    .slice(0, -1)
    .filter(
      (m: any) =>
        m &&
        typeof m === 'object' &&
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.content === 'string' &&
        m.content.trim().length > 0
    )
    .slice(-MAX_HISTORY_TURNS);

  if (prior.length === 0) return { text: '', priorCount: 0 };

  const formatted = prior
    .map((m: any) => `${m.role === 'assistant' ? 'Assistant' : 'User'}: ${m.content.trim().slice(0, MAX_HISTORY_CHARS)}`)
    .join('\n');

  return { text: formatted, priorCount: prior.length };
}

function buildCacheKey(params: {
  userQuery: string;
  historyText: string;
  city: string;
  pm25: number | null;
  sourceMode: string;
  profileFingerprint: string;
}): string {
  const pmBucket = params.pm25 === null ? 'na' : String(Math.floor(params.pm25 / 10) * 10);
  const normQuery = params.userQuery.toLowerCase().replace(/\s+/g, ' ').trim();
  const normHist = params.historyText.toLowerCase().replace(/\s+/g, ' ').slice(0, 200);
  return `${params.city.toLowerCase()}|pm:${pmBucket}|${params.sourceMode}|${params.profileFingerprint}|h:${normHist}|q:${normQuery}`;
}

function putCachedResponse(key: string, payload: Record<string, any>): void {
  const now = Date.now();
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, { payload, expiresAt: now + CACHE_TTL_MS });
}

function getCachedResponse(key: string): Record<string, any> | null {
  const hit = responseCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return hit.payload;
}

assistantRouter.post('/chat', async (req: Request, res: Response) => {
  try {
    // 1. Basic Rate Limiting
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown-client';
    if (!checkRateLimit(clientIp)) {
      return res.status(429).json({
        error: 'Rate limit exceeded. Please wait a minute before sending another request.',
      });
    }

    // 2. Input Validation
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const { message, messages, profile, airQuality } = body;

    const lastMsgContent =
      Array.isArray(messages) && messages.length > 0 ? messages[messages.length - 1]?.content : '';

    const userQuery =
      typeof message === 'string' && message.trim()
        ? message.trim()
        : typeof lastMsgContent === 'string' && lastMsgContent.trim()
        ? lastMsgContent.trim()
        : '';

    if (!userQuery) {
      return res.status(400).json({ error: 'A valid user message is required.' });
    }

    if (userQuery.length > 2000) {
      return res.status(400).json({
        error: 'Message exceeds maximum allowed length of 2,000 characters.',
      });
    }

    const city =
      (typeof profile?.cityName === 'string' && profile.cityName.trim()) ||
      (typeof airQuality?.city === 'string' && airQuality.city.trim()) ||
      'Delhi NCR';

    const pm25 = getValidNonNegativeNumber(airQuality?.current?.pm2_5);
    const pm10 = getValidNonNegativeNumber(airQuality?.current?.pm10);
    const no2 = getValidNonNegativeNumber(airQuality?.current?.nitrogen_dioxide);
    const o3 = getValidNonNegativeNumber(airQuality?.current?.ozone);
    const sourceNotice = describeSource(airQuality);
    const retrievalTime = airQuality?.retrievalTimestamp || airQuality?.lastUpdated || 'Recent';

    const { text: historyText, priorCount } = buildBoundedHistorySnippet(messages);

    // 3. Conservative Deterministic Local Routing (saves Gemini quota on well-defined single-topic queries)
    const deterministicHit = tryDeterministicRuleResponse(userQuery, profile, airQuality, priorCount);
    if (deterministicHit) {
      return res.json({
        ...deterministicHit,
        demoMode: true,
        responseSource: 'rule_based',
        usedExternalAi: false,
        notice: 'Answered locally via BreatheWise rule-based environmental engine (no external AI call made).',
      });
    }

    // 4. Fallback if Gemini is neither configured nor mocked for complex queries
    const activeGenerate: GeminiGenerateFn | null =
      geminiGenerateOverride ??
      (genAI
        ? (p) => genAI!.models.generateContent(p as any) as Promise<{ text?: string }>
        : null);

    if (!activeGenerate) {
      const demoResponse = generateDemoStructuredResponse(userQuery, profile, airQuality);
      return res.json({
        ...demoResponse,
        demoMode: true,
        responseSource: 'rule_based',
        usedExternalAi: false,
        notice: 'Gemini API key is not configured in server/.env. Running on BreatheWise grounded rule engine.',
      });
    }

    // 5. Scope Context & Assemble Minimal Prompt
    const scopedProfile = scopeHouseholdContextForQuery(userQuery, profile);
    const sourceMode = airQuality?.isFallback ? 'sim' : airQuality?.isStale ? 'stale' : 'live';
    const isSensitive = containsSensitiveText(userQuery);
    const cacheKey = buildCacheKey({
      userQuery,
      historyText,
      city,
      pm25,
      sourceMode,
      profileFingerprint: scopedProfile.cacheFingerprint,
    });

    if (!isSensitive) {
      const cached = getCachedResponse(cacheKey);
      if (cached) {
        return res.json({
          ...cached,
          cacheHit: true,
        });
      }
    }

    const promptLines = [
      `ENV (${city}): PM2.5=${pm25 !== null ? `${pm25} µg/m³` : 'Unavailable'}${
        pm10 !== null ? `, PM10=${pm10} µg/m³` : ''
      }${no2 !== null ? `, NO2=${no2} µg/m³` : ''}${o3 !== null ? `, O3=${o3} µg/m³` : ''}; Source=${sourceNotice}; Updated=${retrievalTime}`,
      `HOUSEHOLD: ${scopedProfile.summaryText}`,
    ];
    if (historyText) {
      promptLines.push(`RECENT HISTORY (capped ${MAX_HISTORY_TURNS} turns):\n${historyText}`);
    }
    promptLines.push(`QUERY: "${userQuery}"`);
    const promptContext = promptLines.join('\n');

    // 6. Deduplicate concurrent identical Gemini requests
    const runGeminiQuery = async (): Promise<Record<string, any>> => {
      const result = await withTimeout(
        activeGenerate({
          model: geminiModelName,
          contents: [{ role: 'user', parts: [{ text: promptContext }] }],
          config: {
            systemInstruction: BREATHEWISE_ASSISTANT_SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            temperature: 0.25,
          },
        }),
        GEMINI_TIMEOUT_MS,
        'Gemini assistant'
      );

      const responseText = result?.text;
      if (!responseText || typeof responseText !== 'string') {
        throw new Error('Empty response received from Gemini model');
      }

      const parsed = parseGeminiJson(responseText);
      if (typeof parsed.summary !== 'string' || !parsed.summary.trim()) {
        throw new Error('Gemini JSON missing valid summary');
      }
      if (!Array.isArray(parsed.recommendations) || parsed.recommendations.length === 0) {
        throw new Error('Gemini JSON missing structured recommendations');
      }

      const recommendations = parsed.recommendations
        .filter((item: unknown): item is Record<string, any> => Boolean(item && typeof item === 'object'))
        .map((item) => ({
          action:
            typeof item.action === 'string' && item.action.trim()
              ? item.action.trim()
              : 'Follow clean-air exposure guidance',
          reason: typeof item.reason === 'string' ? item.reason.trim() : '',
          personalExposureImpact:
            typeof item.personalExposureImpact === 'string' ? item.personalExposureImpact.trim() : '',
          communityImpact:
            typeof item.communityImpact === 'string' && item.communityImpact.trim()
              ? item.communityImpact.trim()
              : 'Neutral (Personal exposure barrier)',
          effort: sanitizeEffort(item.effort),
        }));

      if (recommendations.length === 0) {
        throw new Error('Gemini recommendations array contained no valid items');
      }

      const rawPrecautions = Array.isArray(parsed.precautions)
        ? parsed.precautions.filter((p: unknown): p is string => typeof p === 'string' && p.trim().length > 0)
        : [];
      const hasMedicalBoundary = rawPrecautions.some((p) => p.toLowerCase().includes('not a medical'));
      const precautions = hasMedicalBoundary
        ? rawPrecautions
        : [...rawPrecautions, 'Environmental exposure mitigation only — not a medical diagnosis or treatment plan.'];

      const verifiedSources = resolveVerifiedSources(parsed.sources, userQuery);

      const sanitized = {
        summary: parsed.summary.trim(),
        pollutionContext:
          typeof parsed.pollutionContext === 'string' && parsed.pollutionContext.trim()
            ? parsed.pollutionContext.trim()
            : pm25 !== null
            ? `Current PM2.5 in ${city} is ${pm25} µg/m³ (${airQuality?.isFallback ? 'Simulated demo dataset' : 'Open-Meteo dispersion model'}).`
            : `Live PM2.5 data for ${city} is currently unavailable.`,
        recommendations: recommendations.slice(0, 4),
        precautions: precautions.slice(0, 4),
        sources: verifiedSources,
        demoMode: false,
        responseSource: 'gemini_ai',
        usedExternalAi: true,
        sharedContextFields: scopedProfile.sharedFields,
      };

      if (!isSensitive) {
        putCachedResponse(cacheKey, sanitized);
      }

      return sanitized;
    };

    try {
      let pending = inFlightGeminiRequests.get(cacheKey);
      if (!pending) {
        pending = runGeminiQuery();
        inFlightGeminiRequests.set(cacheKey, pending);
      }
      const sanitized = await pending;
      return res.json(sanitized);
    } catch (geminiError: any) {
      console.warn('Gemini API call failed, activating graceful deterministic fallback:', geminiError?.message);
      const fallbackData = generateDemoStructuredResponse(userQuery, profile, airQuality);
      return res.json({
        ...fallbackData,
        demoMode: true,
        responseSource: 'rule_based',
        usedExternalAi: false,
        errorNotice: `Gemini API query could not be completed (${geminiError?.message || 'Check API key/quota'}). Showing grounded rule-based guidance.`,
      });
    } finally {
      inFlightGeminiRequests.delete(cacheKey);
    }
  } catch (err: any) {
    console.error('Unhandled error in /api/assistant/chat:', err);
    return res.status(500).json({ error: 'Internal server error processing assistant request.' });
  }
});

/**
 * Conservative topic router for well-defined single-topic questions so Gemini
 * quota is preserved while complex/multi-turn queries still route to AI.
 */
function tryDeterministicRuleResponse(
  query: string,
  profile: any,
  airQuality: any,
  priorHistoryCount: number
) {
  if (isDisqualifiedFromCannedRouting(query, priorHistoryCount)) {
    return null;
  }

  const q = query.toLowerCase();
  const matchesPlant =
    q.includes('plant') || q.includes('snake plant') || q.includes('areca') || q.includes('spider');
  const matchesExercise =
    q.includes('jog') || q.includes('run') || q.includes('exercise') || q.includes('play outdoor') || q.includes('workout');
  const matchesMask =
    q.includes('which mask') || q.includes('type of mask') || (q.includes('mask') && (q.includes('n95') || q.includes('pm2.5') || q.includes('surgical') || q.includes('cloth')));
  const matchesPurifier =
    (q.includes('purifier') || q.includes('hepa') || q.includes('cadr')) &&
    !q.includes('cook') &&
    !q.includes('ventilat');
  const matchesCommute =
    q.includes('commute') || q.includes('two-wheeler') || q.includes('scooter') || q.includes('motorcycle');

  if (!matchesPlant && !matchesExercise && !matchesMask && !matchesPurifier && !matchesCommute) {
    return null;
  }

  return generateDemoStructuredResponse(query, profile, airQuality);
}

/**
 * Grounded deterministic fallback matching the exact structured schema without inventing pollutant readings.
 */
function generateDemoStructuredResponse(query: string, profile: any, airQuality: any) {
  const q = query.toLowerCase();
  const city =
    (typeof profile?.cityName === 'string' && profile.cityName.trim()) ||
    (typeof airQuality?.city === 'string' && airQuality.city.trim()) ||
    'your area';
  const pm25 = getValidNonNegativeNumber(airQuality?.current?.pm2_5);
  const isSimulated = Boolean(airQuality?.isFallback);
  const sourceTag = isSimulated
    ? 'simulated demonstration dataset (NOT live sensor or live model reading)'
    : 'Open-Meteo European/US atmospheric dispersion model (not official CPCB sensor data)';
  const pm25Display = pm25 !== null ? `${pm25} µg/m³` : 'currently unavailable';
  const isHigh = pm25 === null || pm25 > 90;

  if (q.includes('plant') || q.includes('snake plant') || q.includes('areca') || q.includes('spider')) {
    return {
      summary:
        'Scientific consensus demonstrates that houseplants, while biophilic, do not provide measurable particulate (PM2.5/PM10) reduction in domestic living volumes during winter smog episodes.',
      pollutionContext:
        pm25 !== null
          ? `PM2.5 in ${city} is ${pm25Display} (${sourceTag}). Biological absorption rates of plants are negligible compared to room air volume and ambient particulate loading.`
          : `Current PM2.5 data for ${city} is unavailable. Regardless of outdoor readings, potted plants do not substitute for mechanical HEPA filtration.`,
      recommendations: [
        {
          action: 'Rely on Certified H13+ HEPA Air Filtration',
          reason:
            'Mechanical HEPA filters utilize dense microfiber webs that capture 99.97% of particles down to 0.3 microns at high air exchange rates.',
          personalExposureImpact: 'Substantially lowers indoor particulate concentration in sealed bedrooms and living areas.',
          communityImpact: 'Neutral (Personal protective barrier; does not alter ambient outdoor city airshed).',
          effort: 'Medium',
        },
        {
          action: 'Appreciate Houseplants for Biophilic Greenery, Not Air Scrubbing',
          reason:
            'The 1989 NASA Clean Air Study examined gaseous VOCs (benzene) in tiny airtight chambers, which does not translate to fine particulate smog in homes.',
          personalExposureImpact: 'Enhances indoor greenery without reducing inhaled particulate load.',
          communityImpact: 'Neutral',
          effort: 'Low',
        },
      ],
      precautions: [
        'Avoid over-watering indoor plants during smog episodes, as excess soil moisture in closed rooms can encourage fungal mold spores.',
        'Never replace mask-wearing or HEPA filtration with potted vegetation.',
        'This guidance provides environmental exposure mitigation only and is not a medical diagnosis.',
      ],
      sources: resolveVerifiedSources(null, 'plant'),
    };
  }

  if (q.includes('jog') || q.includes('run') || q.includes('exercise') || q.includes('play') || q.includes('workout')) {
    const contextText =
      pm25 !== null
        ? `PM2.5 in ${city} is ${pm25} µg/m³ via ${sourceTag} (${(pm25 / 15).toFixed(1)}× the WHO 24-hour guideline).`
        : `Live PM2.5 data for ${city} is currently unavailable. Use caution before intense outdoor exertion during smog season.`;

    return {
      summary:
        pm25 === null
          ? `Current PM2.5 data for ${city} is unavailable. Prefer indoor or low-traffic exercise until live atmospheric conditions can be verified.`
          : isHigh
          ? `Outdoor cardiovascular exercise is strongly discouraged in ${city} due to elevated fine particulates (PM2.5: ${pm25} µg/m³).`
          : `Lighter outdoor physical activity has lower particulate exposure in ${city} (PM2.5: ${pm25} µg/m³), though avoiding rush-hour traffic corridors remains advisable.`,
      pollutionContext: contextText,
      recommendations: [
        {
          action: isHigh ? 'Transition Workouts Indoors in a Filtered Room' : 'Shift Lighter Activity to Lower-PM2.5 Forecast Hours Away from Traffic',
          reason: isHigh
            ? 'Vigorous aerobic exertion multiplies breathing minute-volume and shifts breathing toward mouth inhalation, drawing unfiltered PM2.5 deeper into airways.'
            : 'Using the hourly forecast helps identify lower ground-level particle periods than morning/evening rush plumes.',
          personalExposureImpact: 'Reduces inhaled particulate dose during physical activity.',
          communityImpact: 'Neutral (Personal exposure mitigation choice).',
          effort: 'Low',
        },
        {
          action: 'Substitute High-Intensity Outdoor Cardio with Indoor Mobility Training',
          reason: 'Lowers inhaled particulate exposure during winter inversion periods.',
          personalExposureImpact: 'Limits exposure to outdoor fine particulate spikes.',
          communityImpact: 'Neutral',
          effort: 'Low',
        },
      ],
      precautions: [
        'Vulnerable household members should avoid outdoor exertion when PM2.5 is elevated or unavailable.',
        'This guidance is environmental exposure mitigation, not a medical diagnosis or treatment plan.',
      ],
      sources: resolveVerifiedSources(null, 'outdoor exercise'),
    };
  }

  if (q.includes('mask') || q.includes('n95') || q.includes('ffp2') || q.includes('commute') || q.includes('two-wheeler') || q.includes('scooter')) {
    return {
      summary:
        pm25 !== null
          ? `For commuting in ${city} (PM2.5: ${pm25} µg/m³), wear a tightly sealed N95 or FFP2 respirator rather than cloth or loose surgical masks.`
          : `For road commuting in ${city}, wear a tightly sealed N95 or FFP2 respirator during traffic exposure.`,
      pollutionContext:
        pm25 !== null
          ? `PM2.5 in ${city} is ${pm25} µg/m³ via ${sourceTag}. Roadside riders face concentrated vehicle exhaust plumes.`
          : `Live PM2.5 data for ${city} is currently unavailable.`,
      recommendations: [
        {
          action: 'Wear a NIOSH N95 or EN 149 FFP2 Respirator with Snug Nose-Bridge Seal',
          reason:
            'Cloth and surgical masks allow sub-micron particles through side gaps; properly fitted N95 respirators filter ≥95% of ≥0.3 µm particles (NIOSH 42 CFR Part 84).',
          personalExposureImpact: 'Filters inhaled particulates along congested traffic corridors.',
          communityImpact: 'Neutral (Personal protective barrier; does not reduce ambient city smog).',
          effort: 'Low',
        },
        {
          action: 'Compare Departure Windows & Consider Enclosed Electric Transit Where Practical',
          reason: 'Using BreatheWise’s Smart Commute comparison helps avoid peak morning/evening buildup, and electric metro reduces street emissions.',
          personalExposureImpact: 'Lowers time spent in elevated roadside particulate plumes.',
          communityImpact: 'Reduces direct urban tailpipe emissions when replacing solo fuel vehicles.',
          effort: 'Medium',
        },
      ],
      precautions: [
        'Check facial seal before stepping outside and replace damp or damaged respirators.',
        'This guidance provides environmental exposure mitigation, not a medical diagnosis.',
      ],
      sources: resolveVerifiedSources(null, 'mask n95 commute'),
    };
  }

  if (q.includes('purifier') || q.includes('hepa') || q.includes('cadr')) {
    const cadrNote =
      typeof profile?.roomSizeSqft === 'number' && Number.isFinite(profile.roomSizeSqft) && profile.roomSizeSqft >= 50
        ? ` For your ${Math.round(profile.roomSizeSqft)} sq ft room, target CADR ≥ ${Math.ceil(profile.roomSizeSqft * 1.55)} CFM (AHAM AC-1).`
        : '';
    return {
      summary: `Place your mechanical HEPA purifier at least 1 foot from walls/curtains inside a sleeping room 30 minutes before rest, keeping interior doors closed.${cadrNote}`,
      pollutionContext:
        pm25 !== null
          ? `Outdoor PM2.5 in ${city} is ${pm25} µg/m³ via ${sourceTag}.`
          : `Live PM2.5 data for ${city} is currently unavailable.${cadrNote}`,
      recommendations: [
        {
          action: 'Run HEPA on High 30 Minutes Before Sleep, Then Switch to Quiet Auto/Sleep Mode',
          reason: 'Rapidly exchanges bedroom air before sleep without disruptive overnight fan noise.',
          personalExposureImpact: 'Maintains a lower-particulate sleeping zone.',
          communityImpact: 'Neutral (Personal indoor filtration).',
          effort: 'Low',
        },
        {
          action: 'Vacuum Mesh Pre-Filter Every 2 Weeks and Avoid Ionizers',
          reason: 'Keeps airflow unblocked and avoids ozone-generating electronics.',
          personalExposureImpact: 'Preserves sustained Clean Air Delivery Rate.',
          communityImpact: 'Neutral',
          effort: 'Low',
        },
      ],
      precautions: [
        'Use mechanical H13/H14 or MERV-13 HEPA filtration; avoid sealing occupied rooms indefinitely without occasional controlled fresh-air exchange.',
        'This guidance provides environmental exposure mitigation, not a medical diagnosis.',
      ],
      sources: resolveVerifiedSources(null, 'purifier hepa cadr'),
    };
  }

  return {
    summary:
      pm25 !== null
        ? `Based on current ${isSimulated ? 'simulated ' : ''}conditions in ${city} (PM2.5: ${pm25} µg/m³), prioritizing personal inhalation barriers and forecast-timed ventilation helps reduce household exposure.`
        : `Live PM2.5 measurements for ${city} are currently unavailable. Prioritize precautionary indoor filtration, kitchen exhaust use, and N95 protection during traffic exposure.`,
    pollutionContext:
      pm25 !== null
        ? `Fine particulate (PM2.5) is ${pm25} µg/m³ via ${sourceTag}.`
        : `PM2.5 data is currently unavailable for ${city}. Refresh Open-Meteo data when online to verify current dispersion estimates.`,
    recommendations: [
      {
        action: 'Wear a Certified, Sealed N95 or FFP2 Mask During Any Transit',
        reason:
          'Surgical and cloth masks allow fine sub-micron particles to bypass edges. N95 respirators provide a tighter facial seal and electrostatic filtration.',
        personalExposureImpact: 'Filters airborne particulates during road-level exposure.',
        communityImpact: 'Neutral (Personal protective barrier; does not reduce outdoor ambient pollution).',
        effort: 'Low',
      },
      {
        action: 'Check the Forecast Ventilation Planner Before Opening Windows & Use Kitchen Exhaust Separately',
        reason:
          'Using hourly forecast troughs avoids peak inversion plumes while keeping cooking/smoke exhaust independent from whole-home airing.',
        personalExposureImpact: 'Allows brief fresh-air exchange when needed while limiting morning/evening PM2.5 ingress.',
        communityImpact: 'Neutral',
        effort: 'Low',
      },
      {
        action: 'Contain Cooking Combustion with Exhaust Fans & Covered Cookware',
        reason: 'Oil frying and spice tempering generate acute indoor PM2.5 spikes.',
        personalExposureImpact: 'Reduces indoor particulate accumulation in bedrooms and living areas.',
        communityImpact: 'Reduces residential combustion emissions when paired with cleaner electric/induction cooking.',
        effort: 'Medium',
      },
    ],
    precautions: [
      'Children and seniors should limit non-essential outdoor transit during morning inversion peaks.',
      'This guidance provides environmental exposure mitigation strategies and does not constitute medical diagnosis.',
    ],
    sources: resolveVerifiedSources(null, 'general'),
  };
}
