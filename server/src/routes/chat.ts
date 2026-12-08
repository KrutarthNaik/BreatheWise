import { Router, Request, Response } from 'express';
import {
  genAI,
  geminiModelName,
  BREATHEWISE_SYSTEM_INSTRUCTION,
  parseGeminiJson,
  withTimeout,
} from '../gemini.js';

export const chatRouter = Router();

function getValidNonNegativeNumber(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : null;
}

chatRouter.post('/', async (req: Request, res: Response) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const { messages, profile, airQuality } = body;

  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'Messages array is required.' });
  }

  const rawContent = messages[messages.length - 1]?.content;
  const lastMessage = typeof rawContent === 'string' ? rawContent.trim() : '';

  if (!lastMessage) {
    return res.status(400).json({ error: 'A valid non-empty user message is required.' });
  }

  if (lastMessage.length > 2000) {
    return res.status(400).json({ error: 'Message exceeds maximum allowed length of 2,000 characters.' });
  }

  try {
    const pm25 = getValidNonNegativeNumber(airQuality?.current?.pm2_5);
    const pm10 = getValidNonNegativeNumber(airQuality?.current?.pm10);
    const city =
      (typeof profile?.cityName === 'string' && profile.cityName.trim()) ||
      (typeof airQuality?.city === 'string' && airQuality.city.trim()) ||
      'Delhi NCR';

    const priorHistory = messages
      .slice(0, -1)
      .filter((m: any) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
      .slice(-4)
      .map((m: any) => `${m.role === 'assistant' ? 'Assistant' : 'User'}: ${m.content.trim().slice(0, 280)}`)
      .join('\n');

    const vulnerable = [
      profile?.hasChildren ? 'Children' : null,
      profile?.hasElderly ? 'Elderly' : null,
      profile?.hasAsthmaOrRespiratory ? 'Respiratory-sensitive' : null,
    ].filter(Boolean);

    const contextPrompt = [
      `ENV (${city}): PM2.5=${pm25 !== null ? `${pm25} µg/m³` : 'Unavailable'}${
        pm10 !== null ? `, PM10=${pm10} µg/m³` : ''
      }; Source=${airQuality?.isFallback ? 'Simulated demo' : 'Open-Meteo model (not CPCB)'}`,
      `HOUSEHOLD: ${vulnerable.length > 0 ? `Vulnerable=${vulnerable.join(', ')}; ` : ''}Commute=${profile?.commuteMode || 'metro_bus'}; Purifiers=${profile?.purifierCount ?? 0}; N95=${profile?.hasN95Masks ? 'yes' : 'no'}`,
      priorHistory ? `HISTORY:\n${priorHistory}` : '',
      `QUERY: "${lastMessage}"`,
    ]
      .filter(Boolean)
      .join('\n');

    if (!genAI) {
      return res.json({
        reply: getMockAdvisorReply(lastMessage, profile, airQuality),
        isMock: true,
        responseSource: 'rule_based',
        usedExternalAi: false,
        notice: 'Gemini API key not detected in server/.env. Running on local grounded advisor engine.',
      });
    }

    const response = await withTimeout(
      genAI.models.generateContent({
        model: geminiModelName,
        contents: [
          {
            role: 'user',
            parts: [{ text: contextPrompt }],
          },
        ],
        config: {
          systemInstruction: BREATHEWISE_SYSTEM_INSTRUCTION,
          temperature: 0.3,
        },
      }),
      10000,
      'Gemini chat'
    );

    const rawText = response.text?.trim() || '';
    let reply = rawText || 'I could not generate a response at this moment.';
    if (rawText.startsWith('{') || rawText.startsWith('```')) {
      try {
        const parsed = parseGeminiJson(rawText);
        if (typeof parsed.summary === 'string' && parsed.summary.trim()) {
          reply = parsed.summary.trim();
        }
      } catch {
        // Keep plain text reply if not valid JSON
      }
    }

    return res.json({ reply, isMock: false });
  } catch (err: any) {
    console.error('Error calling Gemini API:', err);
    return res.json({
      reply: getMockAdvisorReply(lastMessage, profile, airQuality),
      isMock: true,
      errorNotice: err?.message || 'Gemini API call failed, fallback used.',
    });
  }
});

function getMockAdvisorReply(query: string, profile: any, airQuality: any): string {
  const q = query.toLowerCase();
  const pm25 = getValidNonNegativeNumber(airQuality?.current?.pm2_5);
  const city =
    (typeof profile?.cityName === 'string' && profile.cityName.trim()) ||
    (typeof airQuality?.city === 'string' && airQuality.city.trim()) ||
    'your area';
  const pm25Label = pm25 !== null ? `${pm25} μg/m³` : 'currently unavailable';

  if (q.includes('plant') || q.includes('snake plant') || q.includes('areca')) {
    return `🌱 **Regarding Houseplants & Severe Smog:**\n\nWhile indoor plants provide biophilic and aesthetic benefits, **scientific experiments show they do not measurably clear particulate matter (PM2.5 or PM10)** in typical household volumes.\n\nTo safeguard your family in ${city}, prioritize **certified H13 HEPA air purifiers** and sealed windows during inversion peaks.`;
  }

  if (q.includes('jog') || q.includes('run') || q.includes('exercise') || q.includes('workout')) {
    return `⚠️ **Exercise Advisory for ${city} (Current PM2.5: ${pm25Label}):**\n\nOutdoor cardiovascular exertion is **not recommended** during high-smog or unverified conditions. Heavy breathing pulls fine particulates deep into your lower airways.\n\n*Lower-exposure indoor alternative:* Exercise indoors in a closed room with a HEPA purifier operating on high.`;
  }

  return `Based on current ${airQuality?.isFallback ? 'simulated ' : ''}conditions in **${city}** (PM2.5: **${pm25Label}**):\n\n1. **Personal Exposure Defense:** Wear a properly fitted N95 respirator during outdoor transit.\n2. **Indoor Air Management:** Keep windows closed during early morning inversion peaks. Run your air purifier in the primary living space.\n3. **Safety Note:** This is environmental exposure guidance, not a medical diagnosis. For health symptoms, consult a medical practitioner.`;
}
