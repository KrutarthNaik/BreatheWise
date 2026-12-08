import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config();
if (!process.env.GEMINI_API_KEY) {
  dotenv.config({ path: path.resolve(__dirname, '../.env') });
}
if (!process.env.GEMINI_API_KEY) {
  dotenv.config({ path: path.resolve(process.cwd(), 'server/.env') });
}

const PLACEHOLDER_API_KEYS = new Set([
  'your_gemini_api_key_here',
  'your_api_key_here',
  'your-api-key',
  'placeholder',
  'changeme',
  '<your-api-key>',
]);

export function isConfiguredApiKey(raw?: string): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  return !PLACEHOLDER_API_KEYS.has(trimmed.toLowerCase());
}

export function parseGeminiJson(rawText: string): Record<string, any> {
  const trimmed = rawText.trim();
  const withoutFence = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const parsed: unknown = JSON.parse(withoutFence);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Gemini response was not a JSON object');
  }
  return parsed as Record<string, any>;
}

export const apiKey = isConfiguredApiKey(process.env.GEMINI_API_KEY)
  ? process.env.GEMINI_API_KEY!.trim()
  : '';
export const geminiModelName = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';

export const genAI = apiKey ? new GoogleGenAI({ apiKey }) : null;
export const isGeminiConfigured = Boolean(genAI);

export const BREATHEWISE_ASSISTANT_SYSTEM_INSTRUCTION = `You are BreatheWise, a clean-air exposure assistant for families facing winter smog.

RULES:
- Ground strictly in supplied pollutant numbers; never invent readings or CPCB data. If missing/stale/simulated, state it.
- Separate Personal Exposure (N95, HEPA purifiers — filters inhaled air only, does NOT clean outdoor city air) from Community Emissions (electric transit, zero waste burning).
- Houseplants never substitute for mechanical HEPA CADR during smog (Waring et al., 2019).
- Provide non-clinical exposure guidance only — no medical diagnoses, medication dosages, or unverified mortality/CO2 reduction percentages.
- Cite only reputable agencies/studies (WHO, US EPA, CPCB, NIOSH, peer-reviewed indoor air studies).

Return ONLY valid JSON:
{
  "summary": "2-3 clear sentences directly answering the user.",
  "pollutionContext": "Short summary of provided PM2.5/PM10 and data source.",
  "recommendations": [
    {
      "action": "Practical step",
      "reason": "Brief rationale",
      "personalExposureImpact": "Individual airway effect",
      "communityImpact": "Airshed impact or Neutral (Personal barrier)",
      "effort": "Low"
    }
  ],
  "precautions": ["Vulnerable group or non-clinical medical boundary note"],
  "sources": [{"title": "Agency/study name", "url": "https://..."}]
}`;

export const BREATHEWISE_SYSTEM_INSTRUCTION = BREATHEWISE_ASSISTANT_SYSTEM_INSTRUCTION;

export interface VerifiedReferenceEntry {
  id: string;
  title: string;
  url: string;
  topics: string[];
}

export const VERIFIED_REFERENCE_CATALOG: VerifiedReferenceEntry[] = [
  {
    id: 'who_2021',
    title: 'WHO Global Air Quality Guidelines (2021)',
    url: 'https://www.who.int/news-room/fact-sheets/detail/ambient-(outdoor)-air-quality-and-health',
    topics: ['pm2.5', 'outdoor', 'jog', 'run', 'exercise', 'child', 'elderly', 'general', 'health'],
  },
  {
    id: 'epa_airnow',
    title: 'US EPA AirNow Health Guide for Particle Pollution',
    url: 'https://www.airnow.gov/air-quality-and-health/your-health/',
    topics: ['mask', 'commute', 'outdoor', 'transit', 'exercise', 'general'],
  },
  {
    id: 'epa_air_cleaners',
    title: 'US EPA Guide to Air Cleaners in the Home',
    url: 'https://www.epa.gov/indoor-air-quality-iaq/air-cleaners-and-air-filters-home',
    topics: ['purifier', 'hepa', 'cadr', 'indoor', 'bedroom', 'ventilation', 'cooking', 'smoke'],
  },
  {
    id: 'waring_2019',
    title: 'Waring et al. (2019) Potted Plants Do Not Improve Indoor Air Quality',
    url: 'https://www.nature.com/articles/s41370-019-0175-9',
    topics: ['plant', 'snake', 'areca', 'houseplant'],
  },
  {
    id: 'niosh_respirators',
    title: 'NIOSH 42 CFR Part 84 Approved Particulate Respirators (N95)',
    url: 'https://www.cdc.gov/niosh/npptl/topics/respirators/disp_part/n95list1.html',
    topics: ['mask', 'n95', 'ffp2', 'respirator', 'commute'],
  },
  {
    id: 'cpcb_naqi',
    title: 'CPCB National Air Quality Index Standard (CUPS/82/2014-15)',
    url: 'https://cpcb.nic.in/National-Air-Quality-Index/',
    topics: ['naqi', 'cpcb', 'india', 'aqi'],
  },
  {
    id: 'christopherson_2021',
    title: 'Christopherson et al. (2021) DIY Box Fan Air Cleaners',
    url: 'https://www.sciencedirect.com/journal/building-and-environment',
    topics: ['corsi', 'diy', 'purifier', 'box fan'],
  },
];

const VERIFIED_BY_URL = new Map<string, VerifiedReferenceEntry>(
  VERIFIED_REFERENCE_CATALOG.map((entry) => [entry.url.toLowerCase(), entry])
);

export function resolveVerifiedSources(
  rawSources: unknown,
  queryText: string
): Array<{ title: string; url: string }> {
  const matched: Array<{ title: string; url: string }> = [];
  const seenUrls = new Set<string>();

  if (Array.isArray(rawSources)) {
    for (const s of rawSources) {
      if (!s || typeof s !== 'object') continue;
      const rawUrl = typeof (s as any).url === 'string' ? (s as any).url.trim().toLowerCase() : '';
      const rawTitle = typeof (s as any).title === 'string' ? (s as any).title.trim().toLowerCase() : '';

      const byExactUrl = rawUrl ? VERIFIED_BY_URL.get(rawUrl) : undefined;
      const byHostMatch =
        byExactUrl ??
        VERIFIED_REFERENCE_CATALOG.find(
          (entry) =>
            (rawUrl && rawUrl.startsWith('https://') && rawUrl.includes(new URL(entry.url).hostname)) ||
            (rawTitle.includes('who') && entry.id === 'who_2021') ||
            (rawTitle.includes('waring') && entry.id === 'waring_2019') ||
            (rawTitle.includes('niosh') && entry.id === 'niosh_respirators') ||
            (rawTitle.includes('airnow') && entry.id === 'epa_airnow') ||
            (rawTitle.includes('air cleaner') && entry.id === 'epa_air_cleaners') ||
            (rawTitle.includes('cpcb') && entry.id === 'cpcb_naqi')
        );

      if (byHostMatch && !seenUrls.has(byHostMatch.url)) {
        seenUrls.add(byHostMatch.url);
        matched.push({ title: byHostMatch.title, url: byHostMatch.url });
      }
    }
  }

  if (matched.length > 0) {
    return matched.slice(0, 3);
  }

  const q = queryText.toLowerCase();
  const topicMatches = VERIFIED_REFERENCE_CATALOG.filter((entry) =>
    entry.topics.some((kw) => q.includes(kw))
  );
  const fallbackList =
    topicMatches.length > 0
      ? topicMatches.slice(0, 2)
      : [VERIFIED_REFERENCE_CATALOG[0], VERIFIED_REFERENCE_CATALOG[1]];

  return fallbackList.map((entry) => ({ title: entry.title, url: entry.url }));
}

export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label = 'Gemini API request'
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
