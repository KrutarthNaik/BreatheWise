import { AirQualityData } from '../types/airQuality';

export type IndianPollutantId = 'pm2_5' | 'pm10' | 'no2' | 'o3' | 'co' | 'so2' | 'nh3' | 'pb';

export type IndianAQICategory =
  | 'Good'
  | 'Satisfactory'
  | 'Moderate'
  | 'Poor'
  | 'Very Poor'
  | 'Severe';

export interface IndianAQICategoryInfo {
  category: IndianAQICategory;
  rangeLabel: string;
  color: string;
  swatchTextColor: string;
  officialHex: string;
  badgeBg: string;
  badgeBorder: string;
  textColor: string;
  advisory: string;
}

export interface BreakpointRange {
  bLo: number;
  bHi: number;
  iLo: number;
  iHi: number;
}

export interface PollutantSubIndexResult {
  pollutant: IndianPollutantId;
  label: string;
  unit: 'μg/m³' | 'mg/m³';
  averagingPeriod: '24h' | '8h' | '1h';
  requiredMinSamples: number;
  validSamples: number;
  windowSamples: number;
  averageConcentration: number | null;
  subIndex: number | null;
  excludedReason?: string;
}

export interface IndianNAQIHourlyInput {
  pm2_5?: (number | null | undefined)[];
  pm10?: (number | null | undefined)[];
  no2?: (number | null | undefined)[];
  o3?: (number | null | undefined)[];
  co?: (number | null | undefined)[];
  so2?: (number | null | undefined)[];
  nh3?: (number | null | undefined)[];
  pb?: (number | null | undefined)[];
}

export interface IndianNAQIResult {
  available: boolean;
  aqi: number | null;
  category: IndianAQICategory | null;
  categoryInfo: IndianAQICategoryInfo | null;
  prominentPollutant: {
    id: IndianPollutantId;
    label: string;
    subIndex: number;
  } | null;
  validPollutantCount: number;
  hasParticulateRequirement: boolean;
  isModelEstimate: boolean;
  isSimulated: boolean;
  methodology: string;
  unavailableReason?: string;
  subIndices: Record<IndianPollutantId, PollutantSubIndexResult>;
}

const POLLUTANT_ORDER: IndianPollutantId[] = [
  'pm2_5',
  'pm10',
  'no2',
  'o3',
  'co',
  'so2',
  'nh3',
  'pb',
];

const POLLUTANT_META: Record<
  IndianPollutantId,
  {
    label: string;
    unit: 'μg/m³' | 'mg/m³';
    averagingHours: 24 | 8;
    minSamples: number;
  }
> = {
  pm2_5: { label: 'PM2.5', unit: 'μg/m³', averagingHours: 24, minSamples: 16 },
  pm10: { label: 'PM10', unit: 'μg/m³', averagingHours: 24, minSamples: 16 },
  no2: { label: 'NO₂', unit: 'μg/m³', averagingHours: 24, minSamples: 16 },
  o3: { label: 'O₃', unit: 'μg/m³', averagingHours: 8, minSamples: 6 },
  co: { label: 'CO', unit: 'mg/m³', averagingHours: 8, minSamples: 6 },
  so2: { label: 'SO₂', unit: 'μg/m³', averagingHours: 24, minSamples: 16 },
  nh3: { label: 'NH₃', unit: 'μg/m³', averagingHours: 24, minSamples: 16 },
  pb: { label: 'Pb', unit: 'μg/m³', averagingHours: 24, minSamples: 16 },
};

// Official CPCB (CUPS/82/2014-15) sub-index breakpoint tables
export const CPCB_BREAKPOINTS: Record<IndianPollutantId, BreakpointRange[]> = {
  pm10: [
    { bLo: 0, bHi: 50, iLo: 0, iHi: 50 },
    { bLo: 51, bHi: 100, iLo: 51, iHi: 100 },
    { bLo: 101, bHi: 250, iLo: 101, iHi: 200 },
    { bLo: 251, bHi: 350, iLo: 201, iHi: 300 },
    { bLo: 351, bHi: 430, iLo: 301, iHi: 400 },
    { bLo: 431, bHi: 510, iLo: 401, iHi: 500 },
  ],
  pm2_5: [
    { bLo: 0, bHi: 30, iLo: 0, iHi: 50 },
    { bLo: 31, bHi: 60, iLo: 51, iHi: 100 },
    { bLo: 61, bHi: 90, iLo: 101, iHi: 200 },
    { bLo: 91, bHi: 120, iLo: 201, iHi: 300 },
    { bLo: 121, bHi: 250, iLo: 301, iHi: 400 },
    { bLo: 251, bHi: 380, iLo: 401, iHi: 500 },
  ],
  no2: [
    { bLo: 0, bHi: 40, iLo: 0, iHi: 50 },
    { bLo: 41, bHi: 80, iLo: 51, iHi: 100 },
    { bLo: 81, bHi: 180, iLo: 101, iHi: 200 },
    { bLo: 181, bHi: 280, iLo: 201, iHi: 300 },
    { bLo: 281, bHi: 400, iLo: 301, iHi: 400 },
    { bLo: 401, bHi: 520, iLo: 401, iHi: 500 },
  ],
  o3: [
    { bLo: 0, bHi: 50, iLo: 0, iHi: 50 },
    { bLo: 51, bHi: 100, iLo: 51, iHi: 100 },
    { bLo: 101, bHi: 168, iLo: 101, iHi: 200 },
    { bLo: 169, bHi: 208, iLo: 201, iHi: 300 },
  ],
  co: [
    { bLo: 0, bHi: 1.0, iLo: 0, iHi: 50 },
    { bLo: 1.1, bHi: 2.0, iLo: 51, iHi: 100 },
    { bLo: 2.1, bHi: 10.0, iLo: 101, iHi: 200 },
    { bLo: 10.1, bHi: 17.0, iLo: 201, iHi: 300 },
    { bLo: 17.1, bHi: 34.0, iLo: 301, iHi: 400 },
    { bLo: 34.1, bHi: 51.0, iLo: 401, iHi: 500 },
  ],
  so2: [
    { bLo: 0, bHi: 40, iLo: 0, iHi: 50 },
    { bLo: 41, bHi: 80, iLo: 51, iHi: 100 },
    { bLo: 81, bHi: 380, iLo: 101, iHi: 200 },
    { bLo: 381, bHi: 800, iLo: 201, iHi: 300 },
    { bLo: 801, bHi: 1600, iLo: 301, iHi: 400 },
    { bLo: 1601, bHi: 2400, iLo: 401, iHi: 500 },
  ],
  nh3: [
    { bLo: 0, bHi: 200, iLo: 0, iHi: 50 },
    { bLo: 201, bHi: 400, iLo: 51, iHi: 100 },
    { bLo: 401, bHi: 800, iLo: 101, iHi: 200 },
    { bLo: 801, bHi: 1200, iLo: 201, iHi: 300 },
    { bLo: 1201, bHi: 1800, iLo: 301, iHi: 400 },
    { bLo: 1801, bHi: 2400, iLo: 401, iHi: 500 },
  ],
  pb: [
    { bLo: 0, bHi: 0.5, iLo: 0, iHi: 50 },
    { bLo: 0.6, bHi: 1.0, iLo: 51, iHi: 100 },
    { bLo: 1.1, bHi: 2.0, iLo: 101, iHi: 200 },
    { bLo: 2.1, bHi: 3.0, iLo: 201, iHi: 300 },
    { bLo: 3.1, bHi: 3.5, iLo: 301, iHi: 400 },
    { bLo: 3.6, bHi: 4.0, iLo: 401, iHi: 500 },
  ],
};

// CPCB assigns 1-hour O3 breakpoints when 1-hr ozone exceeds 208 ug/m3 (Very Poor / Severe)
export const CPCB_O3_1HR_HIGH_BREAKPOINTS: BreakpointRange[] = [
  { bLo: 209, bHi: 748, iLo: 301, iHi: 400 },
  { bLo: 749, bHi: 1288, iLo: 401, iHi: 500 },
];

export function getIndianAQICategoryInfo(aqi: number): IndianAQICategoryInfo {
  if (!Number.isFinite(aqi) || aqi <= 50) {
    return {
      category: 'Good',
      rangeLabel: '0–50',
      color: '#047857',
      swatchTextColor: '#ffffff',
      officialHex: '#00B050',
      badgeBg: 'bg-emerald-50',
      badgeBorder: 'border-emerald-300',
      textColor: 'text-emerald-900',
      advisory: 'Minimal respiratory impact under typical exposure conditions; sensitive individuals should still watch traffic corridors.',
    };
  }
  if (aqi <= 100) {
    return {
      category: 'Satisfactory',
      rangeLabel: '51–100',
      color: '#4D7C0F',
      swatchTextColor: '#ffffff',
      officialHex: '#92D050',
      badgeBg: 'bg-lime-50',
      badgeBorder: 'border-lime-300',
      textColor: 'text-lime-900',
      advisory: 'Minor breathing discomfort possible for unusually sensitive people.',
    };
  }
  if (aqi <= 200) {
    return {
      category: 'Moderate',
      rangeLabel: '101–200',
      color: '#FACC15',
      swatchTextColor: '#0F172A',
      officialHex: '#FFFF00',
      badgeBg: 'bg-yellow-50',
      badgeBorder: 'border-yellow-300',
      textColor: 'text-yellow-950',
      advisory: 'Breathing discomfort possible for people with lung or heart disease, children, and older adults.',
    };
  }
  if (aqi <= 300) {
    return {
      category: 'Poor',
      rangeLabel: '201–300',
      color: '#C2410C',
      swatchTextColor: '#ffffff',
      officialHex: '#FF9900',
      badgeBg: 'bg-orange-50',
      badgeBorder: 'border-orange-300',
      textColor: 'text-orange-950',
      advisory: 'Breathing discomfort on prolonged exposure; N95/FFP2 protection and indoor filtration advised.',
    };
  }
  if (aqi <= 400) {
    return {
      category: 'Very Poor',
      rangeLabel: '301–400',
      color: '#DC2626',
      swatchTextColor: '#ffffff',
      officialHex: '#FF0000',
      badgeBg: 'bg-rose-50',
      badgeBorder: 'border-rose-300',
      textColor: 'text-rose-950',
      advisory: 'Respiratory irritation likely on prolonged exposure; limit outdoor exertion and keep rooms sealed with HEPA filtration.',
    };
  }
  return {
    category: 'Severe',
    rangeLabel: '401–500',
    color: '#7F1D1D',
    swatchTextColor: '#ffffff',
    officialHex: '#C00000',
    badgeBg: 'bg-red-100',
    badgeBorder: 'border-red-400',
    textColor: 'text-red-950',
    advisory: 'Severe exposure hazard affecting even healthy individuals; avoid non-essential outdoor activity.',
  };
}

function interpolateRanges(value: number, ranges: BreakpointRange[]): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return null;
  }

  for (let i = 0; i < ranges.length; i++) {
    const band = ranges[i];
    if (value >= band.bLo && value <= band.bHi) {
      const ratio = (band.iHi - band.iLo) / (band.bHi - band.bLo);
      return Math.round(ratio * (value - band.bLo) + band.iLo);
    }

    // Bridge decimal gap between consecutive discrete CPCB bands (e.g., 30.4 between 30 and 31)
    if (i + 1 < ranges.length) {
      const next = ranges[i + 1];
      if (value > band.bHi && value < next.bLo) {
        const ratio = (next.iLo - band.iHi) / (next.bLo - band.bHi);
        return Math.round(ratio * (value - band.bHi) + band.iHi);
      }
    }
  }

  const last = ranges[ranges.length - 1];
  if (value > last.bHi) {
    return last.iHi;
  }
  return null;
}

export function interpolateCPCBSubIndex(
  pollutant: IndianPollutantId,
  concentrationInTargetUnit: number
): number | null {
  if (typeof concentrationInTargetUnit !== 'number' || !Number.isFinite(concentrationInTargetUnit) || concentrationInTargetUnit < 0) {
    return null;
  }

  if (pollutant === 'o3' && concentrationInTargetUnit > 208) {
    return interpolateRanges(concentrationInTargetUnit, CPCB_O3_1HR_HIGH_BREAKPOINTS);
  }

  return interpolateRanges(concentrationInTargetUnit, CPCB_BREAKPOINTS[pollutant]);
}

function extractValidWindowSamples(
  series: (number | null | undefined)[] | undefined,
  windowHours: number,
  scale = 1
): { valid: number[]; windowLength: number } {
  if (!Array.isArray(series) || series.length === 0) {
    return { valid: [], windowLength: 0 };
  }
  const windowSlice = series.slice(-windowHours);
  const valid: number[] = [];
  for (const val of windowSlice) {
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      valid.push(val * scale);
    }
  }
  return { valid, windowLength: windowSlice.length };
}

export function calculateIndianNAQI(
  input: IndianNAQIHourlyInput,
  options?: {
    coUnit?: 'ug/m3' | 'mg/m3';
    isModelEstimate?: boolean;
    isSimulated?: boolean;
  }
): IndianNAQIResult {
  const coUnit = options?.coUnit ?? 'mg/m3';
  const isModelEstimate = options?.isModelEstimate ?? false;
  const isSimulated = options?.isSimulated ?? false;

  const subIndices = {} as Record<IndianPollutantId, PollutantSubIndexResult>;

  for (const pollutant of POLLUTANT_ORDER) {
    const meta = POLLUTANT_META[pollutant];
    const scale = pollutant === 'co' && coUnit === 'ug/m3' ? 0.001 : 1;
    const { valid, windowLength } = extractValidWindowSamples(
      input[pollutant],
      meta.averagingHours,
      scale
    );

    if (valid.length < meta.minSamples) {
      subIndices[pollutant] = {
        pollutant,
        label: meta.label,
        unit: meta.unit,
        averagingPeriod: `${meta.averagingHours}h`,
        requiredMinSamples: meta.minSamples,
        validSamples: valid.length,
        windowSamples: windowLength,
        averageConcentration: null,
        subIndex: null,
        excludedReason: `Requires ≥${meta.minSamples} valid hourly readings in ${meta.averagingHours}h window (received ${valid.length})`,
      };
      continue;
    }

    const avg = valid.reduce((sum, v) => sum + v, 0) / valid.length;
    let avgRounded = Math.round(avg * 100) / 100;
    let averagingPeriod: '24h' | '8h' | '1h' = `${meta.averagingHours}h`;
    let subIndex: number | null;

    if (pollutant === 'o3') {
      // CPCB uses 8-hr O3 up to 208 ug/m3 and 1-hr O3 above 208 ug/m3
      const max1Hr = Math.max(...valid);
      if (max1Hr > 208) {
        const sub1Hr = interpolateRanges(max1Hr, CPCB_O3_1HR_HIGH_BREAKPOINTS);
        const sub8Hr = interpolateRanges(Math.min(avgRounded, 208), CPCB_BREAKPOINTS.o3);
        if (sub1Hr !== null && (sub8Hr === null || sub1Hr >= sub8Hr)) {
          subIndex = sub1Hr;
          avgRounded = Math.round(max1Hr * 100) / 100;
          averagingPeriod = '1h';
        } else {
          subIndex = sub8Hr;
        }
      } else {
        subIndex = interpolateRanges(avgRounded, CPCB_BREAKPOINTS.o3);
      }
    } else {
      subIndex = interpolateCPCBSubIndex(pollutant, avgRounded);
    }

    subIndices[pollutant] = {
      pollutant,
      label: meta.label,
      unit: meta.unit,
      averagingPeriod,
      requiredMinSamples: meta.minSamples,
      validSamples: valid.length,
      windowSamples: windowLength,
      averageConcentration: avgRounded,
      subIndex,
    };
  }

  const validSubIndices = POLLUTANT_ORDER.map((id) => subIndices[id]).filter(
    (entry): entry is PollutantSubIndexResult & { subIndex: number } => entry.subIndex !== null
  );

  const hasParticulateRequirement =
    subIndices.pm2_5.subIndex !== null || subIndices.pm10.subIndex !== null;
  const validPollutantCount = validSubIndices.length;

  const methodology =
    'CPCB National AQI (CUPS/82/2014-15): 24h average (≥16/24h) for PM2.5, PM10, NO₂, SO₂, NH₃, Pb; 8h average (≥6/8h) for CO (mg/m³) & O₃ (or 1h O₃ >208 μg/m³); max sub-index across ≥3 pollutants including PM2.5 or PM10.';

  if (validPollutantCount < 3 || !hasParticulateRequirement) {
    const reasons: string[] = [];
    if (!hasParticulateRequirement) {
      reasons.push('requires at least one valid 24h particulate average (PM2.5 or PM10 with ≥16 hourly readings)');
    }
    if (validPollutantCount < 3) {
      reasons.push(`requires ≥3 pollutants meeting CPCB completeness rules (found ${validPollutantCount})`);
    }
    return {
      available: false,
      aqi: null,
      category: null,
      categoryInfo: null,
      prominentPollutant: null,
      validPollutantCount,
      hasParticulateRequirement,
      isModelEstimate,
      isSimulated,
      methodology,
      unavailableReason: `Indian NAQI unavailable: ${reasons.join('; ')}.`,
      subIndices,
    };
  }

  let prominent = validSubIndices[0];
  for (const item of validSubIndices) {
    if (item.subIndex > prominent.subIndex) {
      prominent = item;
    }
  }

  const aqi = prominent.subIndex;
  const categoryInfo = getIndianAQICategoryInfo(aqi);

  return {
    available: true,
    aqi,
    category: categoryInfo.category,
    categoryInfo,
    prominentPollutant: {
      id: prominent.pollutant,
      label: prominent.label,
      subIndex: prominent.subIndex,
    },
    validPollutantCount,
    hasParticulateRequirement,
    isModelEstimate,
    isSimulated,
    methodology,
    subIndices,
  };
}

export function calculateIndianNAQIFromAirQuality(data: AirQualityData): IndianNAQIResult {
  const trailing = data?.trailingHourly;
  const input: IndianNAQIHourlyInput = trailing
    ? {
        pm2_5: trailing.pm2_5,
        pm10: trailing.pm10,
        no2: trailing.nitrogen_dioxide,
        o3: trailing.ozone,
        co: trailing.carbon_monoxide,
        so2: trailing.sulphur_dioxide,
        nh3: trailing.ammonia,
      }
    : {};

  return calculateIndianNAQI(input, {
    coUnit: 'ug/m3',
    isModelEstimate: true,
    isSimulated: Boolean(data?.isFallback),
  });
}

export interface StandardAQIBandDisplay {
  category: string;
  color: string;
  swatchTextColor: string;
  badgeBg: string;
  badgeBorder: string;
  textColor: string;
  summary: string;
}

export function getUSEPAAQIBandInfo(usAqi: number | null | undefined): StandardAQIBandDisplay | null {
  if (typeof usAqi !== 'number' || !Number.isFinite(usAqi) || usAqi < 0) return null;
  if (usAqi <= 50) {
    return {
      category: 'Good',
      color: '#047857',
      swatchTextColor: '#ffffff',
      badgeBg: 'bg-emerald-50',
      badgeBorder: 'border-emerald-300',
      textColor: 'text-emerald-900',
      summary: 'US EPA AQI 0–50: Lower ambient risk; sensitive individuals should still watch roadside traffic.',
    };
  }
  if (usAqi <= 100) {
    return {
      category: 'Moderate',
      color: '#FACC15',
      swatchTextColor: '#0F172A',
      badgeBg: 'bg-yellow-50',
      badgeBorder: 'border-yellow-300',
      textColor: 'text-yellow-950',
      summary: 'US EPA AQI 51–100: Sensitive individuals should moderate prolonged outdoor exertion.',
    };
  }
  if (usAqi <= 150) {
    return {
      category: 'Unhealthy for Sensitive Groups',
      color: '#C2410C',
      swatchTextColor: '#ffffff',
      badgeBg: 'bg-orange-50',
      badgeBorder: 'border-orange-300',
      textColor: 'text-orange-950',
      summary: 'US EPA AQI 101–150: Children, seniors, and people with respiratory conditions should reduce outdoor exposure.',
    };
  }
  if (usAqi <= 200) {
    return {
      category: 'Unhealthy',
      color: '#DC2626',
      swatchTextColor: '#ffffff',
      badgeBg: 'bg-rose-50',
      badgeBorder: 'border-rose-300',
      textColor: 'text-rose-950',
      summary: 'US EPA AQI 151–200: Elevated exposure risk for everyone; wear an N95 outdoors and filter indoor air.',
    };
  }
  if (usAqi <= 300) {
    return {
      category: 'Very Unhealthy',
      color: '#7C3AED',
      swatchTextColor: '#ffffff',
      badgeBg: 'bg-purple-50',
      badgeBorder: 'border-purple-300',
      textColor: 'text-purple-950',
      summary: 'US EPA AQI 201–300: High exposure alert; avoid outdoor exercise and maintain sealed HEPA filtration.',
    };
  }
  return {
    category: 'Hazardous',
    color: '#7f1d1d',
    swatchTextColor: '#ffffff',
    badgeBg: 'bg-red-100',
    badgeBorder: 'border-red-400',
    textColor: 'text-red-950',
    summary: 'US EPA AQI 301+: Emergency exposure conditions; remain indoors with air filtration whenever possible.',
  };
}

export function getEuropeanAQIBandInfo(euAqi: number | null | undefined): StandardAQIBandDisplay | null {
  if (typeof euAqi !== 'number' || !Number.isFinite(euAqi) || euAqi < 0) return null;
  if (euAqi <= 20) {
    return {
      category: 'Good',
      color: '#0F766E',
      swatchTextColor: '#ffffff',
      badgeBg: 'bg-teal-50',
      badgeBorder: 'border-teal-300',
      textColor: 'text-teal-900',
      summary: 'European AQI 0–20: Relatively low modelled pollutant load.',
    };
  }
  if (euAqi <= 40) {
    return {
      category: 'Fair',
      color: '#4D7C0F',
      swatchTextColor: '#ffffff',
      badgeBg: 'bg-lime-50',
      badgeBorder: 'border-lime-300',
      textColor: 'text-lime-900',
      summary: 'European AQI 21–40: Fair conditions; avoid congested roadside corridors.',
    };
  }
  if (euAqi <= 60) {
    return {
      category: 'Moderate',
      color: '#FACC15',
      swatchTextColor: '#0F172A',
      badgeBg: 'bg-yellow-50',
      badgeBorder: 'border-yellow-300',
      textColor: 'text-yellow-950',
      summary: 'European AQI 41–60: Sensitive groups should consider reducing intense outdoor activity.',
    };
  }
  if (euAqi <= 80) {
    return {
      category: 'Poor',
      color: '#C2410C',
      swatchTextColor: '#ffffff',
      badgeBg: 'bg-orange-50',
      badgeBorder: 'border-orange-300',
      textColor: 'text-orange-950',
      summary: 'European AQI 61–80: Reduce outdoor physical exertion; N95 protection advised in traffic.',
    };
  }
  if (euAqi <= 100) {
    return {
      category: 'Very Poor',
      color: '#DC2626',
      swatchTextColor: '#ffffff',
      badgeBg: 'bg-rose-50',
      badgeBorder: 'border-rose-300',
      textColor: 'text-rose-950',
      summary: 'European AQI 81–100: Avoid strenuous outdoor activity and run HEPA purifiers indoors.',
    };
  }
  return {
    category: 'Extremely Poor',
    color: '#7f1d1d',
    swatchTextColor: '#ffffff',
    badgeBg: 'bg-red-100',
    badgeBorder: 'border-red-400',
    textColor: 'text-red-950',
    summary: 'European AQI >100: Extremely poor modelled air quality; minimize outdoor exposure.',
  };
}
