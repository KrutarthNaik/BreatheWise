import React, { useState } from 'react';
import {
  SunDim,
  Sun,
  Moon,
  CheckSquare,
  Square,
  AlertCircle,
  RefreshCw,
  Car,
  Wind,
  Shield,
  Clock,
  Flame,
  AlertTriangle,
  Info,
} from 'lucide-react';
import { DailyPersonalizedRoutine, RoutineSlot } from '../../types/routine';
import { AirQualityData } from '../../types/airQuality';
import { HouseholdProfile } from '../../types/profile';
import { buildVentilationPlan, VentilationPlan } from '../../utils/ventilationPlanner';
import { Card } from '../common/Card';
import { getRoutineCompleted, toggleRoutineItem } from '../../services/storage';
import { SmartCommutePlanner } from './SmartCommutePlanner';
import { FamilyProtectionPlans } from '../profile/FamilyProtectionPlans';
import { useI18n } from '../../i18n/I18nContext';

interface DailyRoutineCardProps {
  routine: DailyPersonalizedRoutine;
  airQuality?: AirQualityData;
  profile?: HouseholdProfile;
  onProfileUpdated?: (profile: HouseholdProfile) => void;
  onChecklistChange?: (completed: Record<string, boolean>) => void;
  onNavigateTab?: (tab: 'profile' | 'routine' | 'guide') => void;
  onRefreshRoutine?: () => void;
  isRefreshing?: boolean;
}

export const DailyRoutineCard: React.FC<DailyRoutineCardProps> = ({
  routine,
  airQuality,
  profile,
  onProfileUpdated,
  onChecklistChange,
  onNavigateTab,
  onRefreshRoutine,
  isRefreshing = false,
}) => {
  const { t } = useI18n();
  const [completedItems, setCompletedItems] = useState<Record<string, boolean>>(() => getRoutineCompleted());
  const ventilationPlan: VentilationPlan | undefined =
    routine.ventilationPlan ?? (airQuality ? buildVentilationPlan(airQuality, profile) : undefined);

  const ventilationStatusStyle: Record<
    VentilationPlan['status'],
    { badge: string; label: string; border: string }
  > = {
    recommended_window: {
      badge: 'bg-teal-100 text-teal-900 border-teal-300',
      label: t('routine.ventStatus.recommended_window'),
      border: 'border-t-4 border-t-teal-500',
    },
    caution_window: {
      badge: 'bg-amber-100 text-amber-900 border-amber-300',
      label: t('routine.ventStatus.caution_window'),
      border: 'border-t-4 border-t-amber-500',
    },
    no_suitable_window: {
      badge: 'bg-rose-100 text-rose-900 border-rose-300',
      label: t('routine.ventStatus.no_suitable_window'),
      border: 'border-t-4 border-t-rose-500',
    },
    fallback_stale: {
      badge: 'bg-amber-100 text-amber-900 border-amber-300',
      label: t('routine.ventStatus.fallback_stale'),
      border: 'border-t-4 border-t-amber-500',
    },
    fallback_missing: {
      badge: 'bg-slate-100 text-slate-800 border-slate-300',
      label: t('routine.ventStatus.fallback_missing'),
      border: 'border-t-4 border-t-slate-400',
    },
  };

  const handleToggle = (key: string) => {
    const updated = toggleRoutineItem(key);
    setCompletedItems(updated);
    onChecklistChange?.(updated);
  };

  const renderSlot = (slot: RoutineSlot, iconComponent: React.ReactNode, borderColor: string, badgeBg: string) => {
    return (
      <Card className={`border-l-4 ${borderColor} space-y-4`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${badgeBg}`}>
              {iconComponent}
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 break-words">
                {t('routine.slotHeading', { slot: slot.slotName })}
              </h3>
              <span className="text-xs text-slate-500 font-mono">{slot.timeRange}</span>
            </div>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-xl bg-slate-100 text-slate-700 leading-snug sm:max-w-sm break-words">
            {slot.summary}
          </span>
        </div>

        {/* Lowest forecast PM2.5 window callout */}
        {slot.saferTimeWindow && (
          <div className="flex items-center gap-2 p-2.5 rounded-xl bg-teal-50 border border-teal-200/70 text-xs text-teal-900">
            <Clock className="w-4 h-4 text-teal-600 shrink-0" />
            <span className="break-words">
              <strong>{t('routine.lowestWindow')}</strong> {slot.saferTimeWindow}
            </span>
          </div>
        )}

        {/* Indoor smoke precautions */}
        {slot.indoorSmokeWarning && (
          <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200/70 text-xs text-amber-900">
            <Flame className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span className="break-words">
              <strong>{t('routine.indoorSmokePrecaution')}</strong> {slot.indoorSmokeWarning}
            </span>
          </div>
        )}

        {/* Specific targeted advisories */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1 min-w-0">
            <div className="flex items-center gap-1.5 font-bold text-slate-700">
              <Car className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              <span>{t('routine.commuteGuidance')}</span>
            </div>
            <p className="text-slate-600 leading-relaxed break-words">{slot.commuteAdvice}</p>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1 min-w-0">
            <div className="flex items-center gap-1.5 font-bold text-slate-700">
              <Wind className="w-3.5 h-3.5 text-teal-600 shrink-0" />
              <span>{t('routine.ventWindowCard')}</span>
            </div>
            <p className="text-slate-600 leading-relaxed break-words">{slot.ventilationAdvice}</p>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1 min-w-0">
            <div className="flex items-center gap-1.5 font-bold text-slate-700">
              <Shield className="w-3.5 h-3.5 text-purple-600 shrink-0" />
              <span>{t('routine.purifierStrategy')}</span>
            </div>
            <p className="text-slate-600 leading-relaxed break-words">{slot.indoorPurifierAdvice}</p>
          </div>
        </div>

        {/* Vulnerable alert if any */}
        {slot.outdoorVulnerabilityAlert && (
          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200/80 text-rose-900 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span className="break-words">
              <strong>{t('routine.vulnerabilityAdvisory')}</strong> {slot.outdoorVulnerabilityAlert}
            </span>
          </div>
        )}

        {/* Interactive Checklist — persisted per day */}
        <div className="pt-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
            {t('routine.checklistFor', { slot: slot.slotName })}
          </h4>
          <div className="space-y-2">
            {(slot.actionChecklist ?? []).map((action, idx) => {
              const itemKey = `${slot.slotName}-${idx}`;
              const isDone = !!completedItems[itemKey];
              return (
                <button
                  type="button"
                  key={idx}
                  role="checkbox"
                  aria-checked={isDone}
                  onClick={() => handleToggle(itemKey)}
                  className={`w-full text-left flex items-start gap-2.5 min-h-[40px] p-2.5 rounded-lg cursor-pointer transition-all text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                    isDone
                      ? 'bg-emerald-50/70 text-emerald-900 line-through opacity-80'
                      : 'hover:bg-slate-50 text-slate-800'
                  }`}
                >
                  {isDone ? (
                    <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  )}
                  <span className="leading-snug">{action}</span>
                </button>
              );
            })}
          </div>
        </div>
      </Card>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-bw-border pb-4">
        <div className="min-w-0">
          <div className="flex items-center flex-wrap gap-2">
            <h2 className="text-xl font-bold text-bw-ink tracking-tight break-words">{t('routine.title')}</h2>
            <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-bw-accent-soft text-bw-accent-strong border border-teal-200">
              {routine.severityLevel}
            </span>
          </div>
          <p className="text-xs text-bw-subtle mt-1 break-words">
            {t('routine.subtitle', { location: routine.location })}
          </p>
        </div>

        {onRefreshRoutine && (
          <button
            type="button"
            onClick={onRefreshRoutine}
            disabled={isRefreshing}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-bw-surface border border-bw-border text-bw-ink hover:bg-bw-muted shadow-sm transition-all disabled:opacity-50 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bw-accent"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-bw-accent ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{t('routine.regenerate')}</span>
          </button>
        )}
      </div>

      {/* Overall advisory */}
      <div className="p-4 bg-bw-accent-soft/85 border border-teal-200/80 rounded-2xl text-xs text-bw-accent-strong break-words">
        <strong className="text-bw-ink">{t('routine.todaysAdvisory', { date: routine.date })}</strong> {routine.overallAdvisory}
      </div>

      {/* Forecast-Driven Ventilation Decision Card */}
      {ventilationPlan && (
        <Card className={`space-y-3.5 ${ventilationStatusStyle[ventilationPlan.status].border}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-bw-border/70 pb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-bw-accent-soft border border-teal-200 text-bw-accent flex items-center justify-center shrink-0">
                <Wind className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-bw-ink break-words">{t('routine.ventTitle')}</h3>
                <p className="text-[11px] text-bw-subtle break-words">
                  {t('routine.ventSubtitle')}
                </p>
              </div>
            </div>

            <div className="flex items-center flex-wrap gap-1.5 shrink-0">
              <span
                className={`text-[10px] font-bold px-2.5 py-1 rounded-full border ${
                  ventilationStatusStyle[ventilationPlan.status].badge
                }`}
              >
                {ventilationStatusStyle[ventilationPlan.status].label}
              </span>
              {ventilationPlan.isVulnerableHousehold && (
                <span className="text-[10px] font-semibold px-2 py-1 rounded-full bg-bw-accent-soft text-bw-accent-strong border border-teal-200">
                  {t('routine.stricterThresholds')}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 bg-bw-muted border border-bw-border rounded-xl p-3 text-xs bw-tabular">
            <div className="space-y-0.5 min-w-0">
              <strong className="text-bw-ink block break-words">{ventilationPlan.headline}</strong>
              <span className="text-[11px] text-bw-secondary block break-words">{ventilationPlan.concentrationSummary}</span>
            </div>
            {ventilationPlan.windowLabel && (
              <span className="px-2.5 py-1 rounded-lg bg-bw-surface border border-bw-border font-bold text-bw-ink text-xs shrink-0">
                {ventilationPlan.windowLabel}
              </span>
            )}
          </div>

          {ventilationPlan.warning && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span className="break-words">{ventilationPlan.warning}</span>
            </div>
          )}

          <p className="text-xs text-slate-700 leading-relaxed break-words">{ventilationPlan.explanation}</p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-teal-50/60 border border-teal-200/70 space-y-1 min-w-0">
              <strong className="text-teal-950 block">{t('routine.routineAirTitle')}</strong>
              <p className="text-teal-900 leading-relaxed break-words">{ventilationPlan.routineVentilationGuidance}</p>
            </div>
            <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200/70 space-y-1 min-w-0">
              <strong className="text-amber-950 block">{t('routine.sourceExhaustTitle')}</strong>
              <p className="text-amber-900 leading-relaxed break-words">{ventilationPlan.sourceControlGuidance}</p>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
            <span>{ventilationPlan.dataDisclaimer}</span>
          </p>
        </Card>
      )}

      {/* Smart Commute Departure Comparison */}
      {profile && (
        <SmartCommutePlanner
          airQuality={airQuality}
          profile={profile}
          onProfileUpdated={onProfileUpdated}
        />
      )}

      {/* Role-Based Personalized Family Protection Plans */}
      {profile && (
        <FamilyProtectionPlans
          profile={profile}
          airQuality={airQuality}
          onNavigateTab={onNavigateTab}
          showProfileEditLink
        />
      )}

      {/* Routine Cards Stack */}
      <div className="space-y-4">
        {renderSlot(
          routine.slots.morning,
          <SunDim className="w-5 h-5 text-amber-600" />,
          'border-amber-400',
          'bg-amber-100 text-amber-700'
        )}

        {renderSlot(
          routine.slots.afternoon,
          <Sun className="w-5 h-5 text-teal-600" />,
          'border-teal-400',
          'bg-teal-100 text-teal-700'
        )}

        {renderSlot(
          routine.slots.evening,
          <Moon className="w-5 h-5 text-indigo-600" />,
          'border-indigo-400',
          'bg-indigo-100 text-indigo-700'
        )}
      </div>

      <p className="text-[11px] text-slate-400 text-center">
        {t('routine.resetFooter')}
      </p>
    </div>
  );
};
