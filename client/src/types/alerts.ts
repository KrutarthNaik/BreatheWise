import { AQIStandardId } from './airQuality';

export type AlertCategory =
  | 'severe_aqi'
  | 'vulnerable_precaution'
  | 'forecast_worsening'
  | 'clean_window';

export type AlertSeverity = 'critical' | 'warning' | 'info';

export interface PollutionAlert {
  id: string;
  dedupeKey: string;
  category: AlertCategory;
  severity: AlertSeverity;
  title: string;
  message: string;
  actionHint: string;
  city: string;
  aqiStandard: AQIStandardId;
  metricLabel: string;
  createdAt: string;
  isRead: boolean;
  isSimulated: boolean;
  isModelEstimate: boolean;
}

export interface AlertPreferences {
  enabled: boolean;
  severeAqiEnabled: boolean;
  vulnerablePrecautionsEnabled: boolean;
  forecastWorseningEnabled: boolean;
  lowerPollutionWindowEnabled: boolean;
  indianAqiThreshold: number;
  usAqiThreshold: number;
  euAqiThreshold: number;
  cooldownMinutes: number;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  browserNotificationsEnabled: boolean;
}

export const DEFAULT_ALERT_PREFERENCES: AlertPreferences = {
  enabled: true,
  severeAqiEnabled: true,
  vulnerablePrecautionsEnabled: true,
  forecastWorseningEnabled: true,
  lowerPollutionWindowEnabled: true,
  indianAqiThreshold: 201,
  usAqiThreshold: 151,
  euAqiThreshold: 61,
  cooldownMinutes: 180,
  quietHoursEnabled: false,
  quietHoursStart: '22:00',
  quietHoursEnd: '07:00',
  browserNotificationsEnabled: false,
};
