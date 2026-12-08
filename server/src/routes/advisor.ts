import { Router, Request, Response } from 'express';
import {
  genAI,
  geminiModelName,
  BREATHEWISE_SYSTEM_INSTRUCTION,
  parseGeminiJson,
  withTimeout,
} from '../gemini.js';
import { sanitizeCityName, sanitizeHouseholdForPrompt } from '../security.js';

export const advisorRouter = Router();
const GEMINI_TIMEOUT_MS = 10_000;

function getValidPm25(airQuality: any): number | null {
  const val = airQuality?.current?.pm2_5;
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : null;
}

function normalizeSlot(candidate: any, fallbackSlot: any) {
  if (!candidate || typeof candidate !== 'object') return fallbackSlot;
  return {
    timeRange: typeof candidate.timeRange === 'string' && candidate.timeRange.trim() ? candidate.timeRange : fallbackSlot.timeRange,
    slotName: fallbackSlot.slotName,
    icon: typeof candidate.icon === 'string' && candidate.icon.trim() ? candidate.icon : fallbackSlot.icon,
    summary: typeof candidate.summary === 'string' && candidate.summary.trim() ? candidate.summary : fallbackSlot.summary,
    commuteAdvice:
      typeof candidate.commuteAdvice === 'string' && candidate.commuteAdvice.trim()
        ? candidate.commuteAdvice
        : fallbackSlot.commuteAdvice,
    ventilationAdvice:
      typeof candidate.ventilationAdvice === 'string' && candidate.ventilationAdvice.trim()
        ? candidate.ventilationAdvice
        : fallbackSlot.ventilationAdvice,
    indoorPurifierAdvice:
      typeof candidate.indoorPurifierAdvice === 'string' && candidate.indoorPurifierAdvice.trim()
        ? candidate.indoorPurifierAdvice
        : fallbackSlot.indoorPurifierAdvice,
    outdoorVulnerabilityAlert:
      typeof candidate.outdoorVulnerabilityAlert === 'string' && candidate.outdoorVulnerabilityAlert.trim()
        ? candidate.outdoorVulnerabilityAlert
        : fallbackSlot.outdoorVulnerabilityAlert,
    saferTimeWindow:
      typeof candidate.saferTimeWindow === 'string' && candidate.saferTimeWindow.trim()
        ? candidate.saferTimeWindow
        : fallbackSlot.saferTimeWindow,
    indoorSmokeWarning:
      typeof candidate.indoorSmokeWarning === 'string' && candidate.indoorSmokeWarning.trim()
        ? candidate.indoorSmokeWarning
        : fallbackSlot.indoorSmokeWarning,
    actionChecklist: Array.isArray(candidate.actionChecklist)
      ? candidate.actionChecklist.filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0)
      : fallbackSlot.actionChecklist,
  };
}

function normalizeRoutineResponse(parsed: Record<string, any>, fallbackRoutine: any) {
  const slots = parsed.slots && typeof parsed.slots === 'object' ? parsed.slots : null;
  if (!slots || !slots.morning || !slots.afternoon || !slots.evening) {
    return fallbackRoutine;
  }

  return {
    date: typeof parsed.date === 'string' && parsed.date.trim() ? parsed.date : fallbackRoutine.date,
    location: typeof parsed.location === 'string' && parsed.location.trim() ? parsed.location : fallbackRoutine.location,
    severityLevel:
      typeof parsed.severityLevel === 'string' && parsed.severityLevel.trim()
        ? parsed.severityLevel
        : fallbackRoutine.severityLevel,
    overallAdvisory:
      typeof parsed.overallAdvisory === 'string' && parsed.overallAdvisory.trim()
        ? parsed.overallAdvisory
        : fallbackRoutine.overallAdvisory,
    slots: {
      morning: normalizeSlot(slots.morning, fallbackRoutine.slots.morning),
      afternoon: normalizeSlot(slots.afternoon, fallbackRoutine.slots.afternoon),
      evening: normalizeSlot(slots.evening, fallbackRoutine.slots.evening),
    },
  };
}

advisorRouter.post('/routine', async (req: Request, res: Response) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const { profile, airQuality } = body;
    const pm25 = getValidPm25(airQuality);
    const city = sanitizeCityName(profile?.cityName, sanitizeCityName(airQuality?.city, 'Delhi NCR'));
    const sanitizedProfile = sanitizeHouseholdForPrompt(profile);
    const dataNotice = airQuality?.isFallback
      ? 'Simulated winter smog demonstration dataset (NOT live sensor or live model reading)'
      : 'Open-Meteo dispersion model, not CPCB';

    const fallbackRoutine = getFallbackRoutine(profile, airQuality);

    if (genAI) {
      const prompt = `
Generate a structured daily clean-air routine in valid JSON for:
- Location: ${city}
- PM2.5: ${pm25 !== null ? `${pm25} μg/m³` : 'Unavailable'} (Data source: ${dataNotice})
- Household: ${JSON.stringify(sanitizedProfile)}

Return ONLY a raw JSON object with this exact schema:
{
  "date": "Today",
  "location": "${city}",
  "severityLevel": "High Smog Alert",
  "overallAdvisory": "string summary",
  "slots": {
    "morning": {
      "timeRange": "06:00 AM – 11:00 AM",
      "slotName": "Morning",
      "icon": "SunDim",
      "summary": "string",
      "commuteAdvice": "string",
      "ventilationAdvice": "string",
      "indoorPurifierAdvice": "string",
      "outdoorVulnerabilityAlert": "string or null",
      "actionChecklist": ["action 1", "action 2", "action 3"]
    },
    "afternoon": {
      "timeRange": "11:00 AM – 04:30 PM",
      "slotName": "Afternoon",
      "icon": "Sun",
      "summary": "string",
      "commuteAdvice": "string",
      "ventilationAdvice": "string",
      "indoorPurifierAdvice": "string",
      "outdoorVulnerabilityAlert": "string or null",
      "actionChecklist": ["action 1", "action 2", "action 3"]
    },
    "evening": {
      "timeRange": "05:00 PM – 10:30 PM",
      "slotName": "Evening",
      "icon": "Moon",
      "summary": "string",
      "commuteAdvice": "string",
      "ventilationAdvice": "string",
      "indoorPurifierAdvice": "string",
      "outdoorVulnerabilityAlert": "string or null",
      "actionChecklist": ["action 1", "action 2", "action 3"]
    }
  }
}
`;

      try {
        const response = await withTimeout(
          genAI.models.generateContent({
            model: geminiModelName,
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            config: {
              systemInstruction: BREATHEWISE_SYSTEM_INSTRUCTION,
              responseMimeType: 'application/json',
            },
          }),
          GEMINI_TIMEOUT_MS,
          'Gemini routine advisor'
        );

        const text = response.text;
        if (text) {
          const parsed = parseGeminiJson(text);
          return res.json({ routine: normalizeRoutineResponse(parsed, fallbackRoutine) });
        }
      } catch (geminiError) {
        console.warn('Gemini routine generation fallback triggered:', geminiError);
      }
    }

    return res.json({ routine: fallbackRoutine });
  } catch (err: any) {
    console.error('Advisor routine route error:', err);
    return res.status(500).json({ error: 'Failed to generate advisory routine' });
  }
});

function getFallbackRoutine(profile: any, airQuality: any) {
  const pm25 = getValidPm25(airQuality);
  const city = sanitizeCityName(profile?.cityName, sanitizeCityName(airQuality?.city, 'Delhi'));
  const isSevere = pm25 !== null && pm25 > 120;

  return {
    date: new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }),
    location: city,
    severityLevel: pm25 === null ? 'Precautionary Advisory' : isSevere ? 'High Smog Alert' : 'Moderate Smog Advisory',
    overallAdvisory:
      pm25 === null
        ? `Live PM2.5 data for ${city} is currently unavailable. Apply precautionary indoor filtration and traffic-corridor masking until live estimates refresh.`
        : isSevere
        ? `Elevated particulate accumulation in ${city} (PM2.5: ${pm25} μg/m³). Winter nocturnal inversion can trap pollution near ground level.`
        : `Modelled PM2.5 in ${city} is ${pm25} μg/m³. Practice timed ventilation and wear an N95 mask in traffic corridors.`,
    slots: {
      morning: {
        timeRange: '06:00 AM – 11:00 AM',
        slotName: 'Morning',
        icon: 'SunDim',
        summary: 'Nocturnal inversion layer traps particles near street level.',
        commuteAdvice:
          profile?.commuteMode === 'two_wheeler' || profile?.commuteMode === 'open_auto'
            ? 'High exposure risk on open transport. Wear a certified N95 mask with an airtight nose-pinch seal.'
            : 'Roll car windows up and set AC to internal air recirculation mode.',
        ventilationAdvice: 'Keep all windows tightly closed. Morning air typically has the highest particulate density.',
        indoorPurifierAdvice: 'Operate air purifiers in occupied living rooms on Medium/High.',
        outdoorVulnerabilityAlert:
          profile?.hasChildren || profile?.hasElderly
            ? 'Children and elderly should avoid outdoor morning walks, runs, or school sports.'
            : undefined,
        actionChecklist: [
          'Pre-check N95 respirator fit before stepping outside',
          'Turn on kitchen exhaust fan while cooking breakfast',
          'Keep home exterior doors shut',
        ],
      },
      afternoon: {
        timeRange: '11:00 AM – 04:30 PM',
        slotName: 'Afternoon',
        icon: 'Sun',
        summary: 'Sunlight warms the ground, raising the atmospheric boundary layer and dispersing smog.',
        commuteAdvice: 'Relatively lower particulate concentration window for running essential outdoor errands.',
        ventilationAdvice:
          pm25 !== null && pm25 < 150
            ? 'Use a brief 10–15 minute cross-ventilation window during the lowest-forecast PM2.5 hours, then re-seal with HEPA filtration. Keep source-control exhaust active for cooking plumes regardless.'
            : 'Pause routine outdoor airing while keeping brief controlled fresh-air exchange available if indoor stuffiness rises—never seal occupied rooms indefinitely, and run kitchen exhaust during cooking.',
        indoorPurifierAdvice: 'Purifiers can run on Auto mode to optimize filter life and power.',
        outdoorVulnerabilityAlert: undefined,
        actionChecklist: [
          'Time brief room airing to the lowest-PM2.5 window in the hourly forecast',
          'Wipe dusty surfaces with a damp cloth (avoid dry brooming which kicks up PM10)',
          'Drink warm fluids to maintain airway hydration',
        ],
      },
      evening: {
        timeRange: '05:00 PM – 10:30 PM',
        slotName: 'Evening',
        icon: 'Moon',
        summary: 'Atmosphere cools rapidly, trapping vehicle exhaust and evening cooking smoke.',
        commuteAdvice: 'Rush hour traffic combined with sinking cold air creates heavy smog. Use an N95 mask.',
        ventilationAdvice: 'Seal all windows by 5:00 PM to lock out descending smog plumes.',
        indoorPurifierAdvice:
          'Move purifier to bedrooms 30 minutes before bedtime and run on High, then switch to Sleep mode.',
        outdoorVulnerabilityAlert:
          profile?.hasChildren || profile?.hasElderly
            ? 'Children should play indoors in a filtered room rather than outside after 5:30 PM.'
            : undefined,
        actionChecklist: [
          'Use kitchen exhaust fan during dinner preparation',
          'Pre-filter bedroom before sleep',
          'Rinse face and eyes after returning from outside',
        ],
      },
    },
  };
}
