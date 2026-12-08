export type ImpactCategory = 'personal_exposure_reduction' | 'community_emission_reduction';

export interface ImpactActionLog {
  id: string;
  timestamp: string;
  recordedDateKey?: string; // Local YYYY-MM-DD
  createdAtIso?: string;
  category: ImpactCategory;
  title: string;
  description: string;
  estimatedMetric: string; // e.g., "~45 μg/m³ PM2.5 lung exposure avoided", "~1.2 kg CO2 eq emissions averted"
  badge: string;
  isCompleted: boolean;
  completedAt?: string;
  impactType: 'qualitative' | 'calculated';
  assumption?: string; // source/methodology for any numeric claim
}

export interface DailyPollutionObservation {
  dateKey: string; // Local 'YYYY-MM-DD'
  city: string;
  latitude: number;
  longitude: number;
  sampleCount: number;
  latestPm25: number;
  minPm25: number;
  maxPm25: number;
  meanPm25: number;
  latestPm10: number | null;
  firstObservedAt: string;
  lastObservedAt: string;
  source: string;
  isModelEstimate: true;
}

export interface ImpactSummary {
  exposureAvoidedEvents: number;
  emissionsAvoidedEvents: number;
  n95HoursLogged: number;
  purifierHoursLogged: number;
  activeTransitTrips: number;
  completedCount: number;
}
