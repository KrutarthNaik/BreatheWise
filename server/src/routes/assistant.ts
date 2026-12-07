import { Router, Request, Response } from 'express';
import {
  genAI,
  geminiModelName,
  BREATHEWISE_ASSISTANT_SYSTEM_INSTRUCTION,
  parseGeminiJson,
} from '../gemini.js';

export const assistantRouter = Router();

// Basic in-memory rate limiting per client IP (30 requests per 60 seconds)
const rateLimitMap = new Map<string, number[]>();
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 30;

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

    // 3. Assemble Grounding Context
    const city =
      (typeof profile?.cityName === 'string' && profile.cityName.trim()) ||
      (typeof airQuality?.city === 'string' && airQuality.city.trim()) ||
      'Delhi NCR';

    const hasValidCoords =
      typeof airQuality?.latitude === 'number' &&
      Number.isFinite(airQuality.latitude) &&
      typeof airQuality?.longitude === 'number' &&
      Number.isFinite(airQuality.longitude);
    const coords = hasValidCoords
      ? `${airQuality.latitude.toFixed(3)}°, ${airQuality.longitude.toFixed(3)}°`
      : 'Coordinates unavailable';

    const pm25 = getValidNonNegativeNumber(airQuality?.current?.pm2_5);
    const pm10 = getValidNonNegativeNumber(airQuality?.current?.pm10);
    const sourceNotice = describeSource(airQuality);
    const retrievalTime = airQuality?.retrievalTimestamp || airQuality?.lastUpdated || 'Recent';

    const householdSummary = profile && typeof profile === 'object'
      ? `Dwelling: ${profile.homeType || 'Apartment'}, Members: [${[
          profile.hasChildren ? 'Children' : null,
          profile.hasElderly ? 'Elderly (60+)' : null,
          profile.hasAsthmaOrRespiratory ? 'Asthma/Respiratory History' : null,
          profile.hasPets ? 'Pets' : null,
        ]
          .filter(Boolean)
          .join(', ') || 'No vulnerable groups declared'}], Commute: ${
          typeof profile.commuteMode === 'string' ? profile.commuteMode.replace('_', ' ') : 'Metro/Transit'
        } (${typeof profile.commuteDurationMinutes === 'number' ? profile.commuteDurationMinutes : 30} mins), Cooking: ${
          profile.cookingFuel || 'LPG'
        } (Exhaust fan: ${profile.hasKitchenExhaust ? 'Yes' : 'No'}), Equipment: ${
          profile.purifierCount ?? (profile.hasAirPurifier ? 1 : 0)
        } Purifiers (HEPA: ${profile.hasHEPAFilter ? 'Yes' : 'No'}), N95 Masks: ${
          profile.hasN95Masks ? 'Stocked' : 'Not stocked'
        }`
      : 'Default urban family profile';

    const promptContext = `
CURRENT ENVIRONMENTAL CONTEXT:
- Location: ${city} (${coords})
- Current PM2.5: ${pm25 !== null ? `${pm25} μg/m³` : 'PM2.5 data currently unavailable'}
- Current PM10: ${pm10 !== null ? `${pm10} μg/m³` : 'PM10 data currently unavailable'}
- Data Provider: ${sourceNotice}
- Last Retrieved: ${retrievalTime}

USER HOUSEHOLD PROFILE:
${householdSummary}

USER'S INQUIRY:
"${userQuery}"
`;

    // 4. Demo Mode when API key is not configured
    if (!genAI) {
      const demoResponse = generateDemoStructuredResponse(userQuery, profile, airQuality);
      return res.json({
        ...demoResponse,
        demoMode: true,
        notice: 'Gemini API key is not configured in server/.env. Running on BreatheWise grounded demo mode.',
      });
    }

    // 5. Call Google Gemini via official @google/genai SDK
    try {
      const result = await genAI.models.generateContent({
        model: geminiModelName,
        contents: [
          {
            role: 'user',
            parts: [{ text: promptContext }],
          },
        ],
        config: {
          systemInstruction: BREATHEWISE_ASSISTANT_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          temperature: 0.3,
        },
      });

      const responseText = result.text;
      if (!responseText) {
        throw new Error('Empty response received from Gemini model');
      }

      const parsed = parseGeminiJson(responseText);

      const recommendations = Array.isArray(parsed.recommendations)
        ? parsed.recommendations
            .filter((item: unknown): item is Record<string, any> => Boolean(item && typeof item === 'object'))
            .map((item) => ({
              action: typeof item.action === 'string' && item.action.trim() ? item.action : 'Follow clean-air exposure guidance',
              reason: typeof item.reason === 'string' ? item.reason : '',
              personalExposureImpact: typeof item.personalExposureImpact === 'string' ? item.personalExposureImpact : '',
              communityImpact: typeof item.communityImpact === 'string' ? item.communityImpact : 'Neutral',
              effort: sanitizeEffort(item.effort),
            }))
        : [];

      const precautions = Array.isArray(parsed.precautions)
        ? parsed.precautions.filter((p: unknown): p is string => typeof p === 'string' && p.trim().length > 0)
        : [];

      const sources = Array.isArray(parsed.sources)
        ? parsed.sources
            .filter(
              (s: unknown): s is Record<string, any> =>
                Boolean(s && typeof s === 'object' && typeof (s as Record<string, any>).title === 'string')
            )
            .map((s) => ({
              title: s.title,
              url: typeof s.url === 'string' && /^https?:\/\//i.test(s.url) ? s.url : undefined,
            }))
        : [];

      const sanitized = {
        summary:
          typeof parsed.summary === 'string' && parsed.summary.trim()
            ? parsed.summary
            : 'Clean-air advice based on current atmospheric conditions.',
        pollutionContext:
          typeof parsed.pollutionContext === 'string' && parsed.pollutionContext.trim()
            ? parsed.pollutionContext
            : pm25 !== null
            ? `Current PM2.5 in ${city} is ${pm25} μg/m³ (${airQuality?.isFallback ? 'Simulated demo dataset' : 'Open-Meteo dispersion model'}).`
            : `Live PM2.5 data for ${city} is currently unavailable.`,
        recommendations,
        precautions,
        sources,
        demoMode: false,
      };

      return res.json(sanitized);
    } catch (geminiError: any) {
      console.warn('Gemini API call failed, activating graceful demo fallback:', geminiError?.message);
      const fallbackData = generateDemoStructuredResponse(userQuery, profile, airQuality);
      return res.json({
        ...fallbackData,
        demoMode: true,
        errorNotice: `Gemini API query could not be completed (${geminiError?.message || 'Check API key/quota'}). Showing grounded demo response.`,
      });
    }
  } catch (err: any) {
    console.error('Unhandled error in /api/assistant/chat:', err);
    return res.status(500).json({ error: 'Internal server error processing assistant request.' });
  }
});

/**
 * Grounded fallback generator matching the exact structured schema without inventing pollutant readings.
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
  const pm25Display = pm25 !== null ? `${pm25} μg/m³` : 'currently unavailable';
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
      ],
      sources: [
        {
          title: 'Waring et al. (2019) Potted Plants Do Not Improve Indoor Air Quality',
          url: 'https://www.nature.com/articles/s41370-019-0175-9',
        },
        {
          title: 'US EPA Guide to Air Cleaners in the Home',
          url: 'https://www.epa.gov/indoor-air-quality-iaq/air-cleaners-and-air-filters-home',
        },
      ],
    };
  }

  if (q.includes('jog') || q.includes('run') || q.includes('exercise') || q.includes('walk') || q.includes('workout')) {
    const contextText =
      pm25 !== null
        ? `PM2.5 in ${city} is ${pm25} μg/m³ via ${sourceTag} (${(pm25 / 15).toFixed(1)}× the WHO 24-hour guideline).`
        : `Live PM2.5 data for ${city} is currently unavailable. Use caution before intense outdoor exertion during smog season.`;

    return {
      summary:
        pm25 === null
          ? `Current PM2.5 data for ${city} is unavailable. Prefer indoor or low-traffic exercise until live atmospheric conditions can be verified.`
          : isHigh
          ? `Outdoor cardiovascular exercise is strongly discouraged in ${city} due to elevated fine particulates (PM2.5: ${pm25} μg/m³).`
          : `Lighter outdoor physical activity has lower particulate exposure in ${city} (PM2.5: ${pm25} μg/m³), though avoiding rush-hour traffic corridors remains advisable.`,
      pollutionContext: contextText,
      recommendations: [
        {
          action: isHigh ? 'Transition Workouts Indoors in a Filtered Room' : 'Choose Midday Hours (1:00 PM – 3:30 PM) Away from Traffic',
          reason: isHigh
            ? 'Vigorous aerobic exertion multiplies breathing minute-volume and shifts breathing toward mouth inhalation, drawing unfiltered PM2.5 deeper into airways.'
            : 'Solar radiation expands the atmospheric boundary layer by midday, typically yielding lower ground-level particle concentrations than cold mornings.',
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
        'Individuals with asthma, hypertension, or heart disease should avoid outdoor exertion when PM2.5 is elevated or unavailable.',
        'Consult a licensed clinician or seek urgent medical care if experiencing chest tightness, persistent wheezing, or shortness of breath.',
      ],
      sources: [
        {
          title: 'WHO Global Air Quality Guidelines (2021)',
          url: 'https://www.who.int/news-room/fact-sheets/detail/ambient-(outdoor)-air-quality-and-health',
        },
        {
          title: 'American Heart Association Scientific Statement on Particulate Pollution',
          url: 'https://www.ahajournals.org/doi/10.1161/CIR.0b013e3181dbece1',
        },
      ],
    };
  }

  return {
    summary:
      pm25 !== null
        ? `Based on current ${isSimulated ? 'simulated ' : ''}conditions in ${city} (PM2.5: ${pm25} μg/m³), prioritizing personal inhalation barriers and timed ventilation helps reduce household exposure.`
        : `Live PM2.5 measurements for ${city} are currently unavailable. Prioritize precautionary indoor filtration, kitchen exhaust use, and N95 protection during traffic exposure.`,
    pollutionContext:
      pm25 !== null
        ? `Fine particulate (PM2.5) is ${pm25} μg/m³ via ${sourceTag}. Thermal ground inversions often trap vehicle and combustion smoke near ground level during night and morning hours.`
        : `PM2.5 data is currently unavailable for ${city}. Refresh Open-Meteo data when online to verify current dispersion estimates.`,
    recommendations: [
      {
        action: 'Wear a Certified, Sealed N95 or FFP2 Mask During Any Transit',
        reason:
          'Surgical and cloth masks allow fine sub-micron particles to bypass edges. N95 respirators provide a tighter facial seal and electrostatic filtration.',
        personalExposureImpact: 'Filters airborne particulates (≥95% of particles ≥0.3 μm per NIOSH 42 CFR 84 when properly fitted) during road-level exposure.',
        communityImpact: 'Neutral (Personal protective barrier; does not reduce outdoor ambient pollution).',
        effort: 'Low',
      },
      {
        action: 'Adopt the Midday Ventilation Window (1:00 PM – 2:30 PM) When Outdoor Levels Permit',
        reason:
          'Sunlight warms the ground surface and lifts the boundary layer. Brief airing clears indoor CO2 while avoiding peak nocturnal smog plumes.',
        personalExposureImpact: 'Helps manage indoor CO2 buildup while limiting morning/evening PM2.5 ingress.',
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
    sources: [
      {
        title: 'WHO Factsheet on Ambient Air Quality & Health',
        url: 'https://www.who.int/news-room/fact-sheets/detail/ambient-(outdoor)-air-quality-and-health',
      },
      {
        title: 'US EPA AirNow Health Guide for Particle Pollution',
        url: 'https://www.airnow.gov/air-quality-and-health/your-health/',
      },
    ],
  };
}
