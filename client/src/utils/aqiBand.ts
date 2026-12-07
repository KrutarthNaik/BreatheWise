import { AQIBandInfo } from '../types/airQuality';

export function getAQIBand(pm25: number): AQIBandInfo {
  if (typeof pm25 !== 'number' || !Number.isFinite(pm25) || pm25 < 0) {
    return {
      category: 'Moderate',
      color: '#f59e0b',
      bgLight: 'bg-amber-50',
      textColor: 'text-amber-800',
      badgeBg: 'bg-amber-100',
      badgeBorder: 'border-amber-300',
      summary: 'Live PM2.5 data is currently unavailable or invalid. Exercise general smog-season precautions.',
      maskRecommendation: 'Sensitive groups should keep N95 masks ready for traffic corridors until live data loads.',
      purifierRecommendation: 'Run mechanical HEPA filtration on low/auto in occupied rooms.',
      outdoorRecommendation: 'Verify live atmospheric conditions before intense outdoor exercise.',
    };
  }

  if (pm25 <= 30) {
    return {
      category: 'Good',
      color: '#10b981',
      bgLight: 'bg-emerald-50',
      textColor: 'text-emerald-700',
      badgeBg: 'bg-emerald-100',
      badgeBorder: 'border-emerald-300',
      summary:
        pm25 <= 15
          ? 'Relatively low particulate concentration (within WHO 24-hr guideline of 15 μg/m³).'
          : 'Relatively lower particulate concentration, though still above the WHO 24-hr guideline (15 μg/m³).',
      maskRecommendation:
        pm25 <= 15
          ? 'No mask generally needed outdoors; sensitive individuals may still wear one in heavy traffic.'
          : 'Sensitive individuals should consider a mask near heavy traffic corridors.',
      purifierRecommendation: 'Purifiers optional; natural ventilation is lower-risk during midday.',
      outdoorRecommendation: 'Favorable window for outdoor activities, while avoiding congested roadside exhaust.',
    };
  } else if (pm25 <= 60) {
    return {
      category: 'Moderate',
      color: '#f59e0b',
      bgLight: 'bg-amber-50',
      textColor: 'text-amber-800',
      badgeBg: 'bg-amber-100',
      badgeBorder: 'border-amber-300',
      summary: 'Moderate particulate concentration. Minor breathing discomfort possible for sensitive individuals.',
      maskRecommendation: 'Sensitive groups (asthmatics, seniors) should consider N95 masks during high-traffic commute.',
      purifierRecommendation: 'Keep purifiers on low/auto during night hours.',
      outdoorRecommendation: 'Light outdoor activities lower-risk; sensitive individuals should moderate intense cardio.',
    };
  } else if (pm25 <= 90) {
    return {
      category: 'Poor',
      color: '#f97316',
      bgLight: 'bg-orange-50',
      textColor: 'text-orange-800',
      badgeBg: 'bg-orange-100',
      badgeBorder: 'border-orange-300',
      summary: 'Breathing discomfort to people with lung/heart disease, children and older adults.',
      maskRecommendation: 'N95 or equivalent respirator strongly advised on two-wheelers and busy roads.',
      purifierRecommendation: 'Operate HEPA purifiers in living and sleeping zones.',
      outdoorRecommendation: 'Avoid strenuous morning outdoor jogs during temperature inversion periods.',
    };
  } else if (pm25 <= 150) {
    return {
      category: 'Unhealthy',
      color: '#ef4444',
      bgLight: 'bg-rose-50',
      textColor: 'text-rose-800',
      badgeBg: 'bg-rose-100',
      badgeBorder: 'border-rose-300',
      summary: 'Respiratory irritation likely on prolonged exposure; significant effect on vulnerable groups.',
      maskRecommendation: 'Well-fitted N95/FFP2 respirator mandatory for any outdoor exposure.',
      purifierRecommendation: 'Keep doors and windows sealed. Run purifiers on medium/high.',
      outdoorRecommendation: 'Cancel outdoor fitness sessions. Children and seniors should remain indoors.',
    };
  } else if (pm25 <= 250) {
    return {
      category: 'Severe',
      color: '#8b5cf6',
      bgLight: 'bg-purple-50',
      textColor: 'text-purple-800',
      badgeBg: 'bg-purple-100',
      badgeBorder: 'border-purple-300',
      summary: 'Severe respiratory risk to healthy people; serious impact on sensitive groups.',
      maskRecommendation: 'Strict N95 respirator adherence. Avoid any unsealed or loose masks.',
      purifierRecommendation: 'Continuous HEPA filtration in sealed rooms. Run kitchen exhaust during all cooking.',
      outdoorRecommendation: 'Strictly avoid all non-essential outdoor transit and outdoor recreation.',
    };
  } else {
    return {
      category: 'Hazardous',
      color: '#7f1d1d',
      bgLight: 'bg-red-100',
      textColor: 'text-red-950',
      badgeBg: 'bg-red-200',
      badgeBorder: 'border-red-400',
      summary: 'Emergency atmospheric conditions. Immediate systemic exposure hazard for all inhabitants.',
      maskRecommendation: 'Do not step outdoors without an N95 respirator. Limit outdoor time to absolute minimum.',
      purifierRecommendation: 'Create a clean-air sanctuary room with continuous filtration; seal gaps with moist towels.',
      outdoorRecommendation: 'Complete suspension of outdoor workouts, school sports, and unnecessary travel.',
    };
  }
}
