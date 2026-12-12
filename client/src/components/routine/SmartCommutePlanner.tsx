import React, { useMemo, useState } from 'react';
import {
  Navigation,
  Clock,
  Award,
  AlertTriangle,
  ShieldCheck,
  Info,
  Leaf,
} from 'lucide-react';
import { AirQualityData } from '../../types/airQuality';
import { HouseholdProfile } from '../../types/profile';
import { getAQIBand } from '../../utils/aqiBand';
import {
  buildCommuteComparisonPlan,
  CommutePlannerStatus,
  getDefaultDepartureTime,
} from '../../utils/commutePlanner';
import { sanitizeHouseholdProfile, saveStoredProfile } from '../../services/storage';
import { Card } from '../common/Card';
import { useI18n } from '../../i18n/I18nContext';

interface SmartCommutePlannerProps {
  airQuality?: AirQualityData | null;
  profile: HouseholdProfile;
  onProfileUpdated?: (profile: HouseholdProfile) => void;
}

const DURATION_PRESETS = [15, 30, 45, 60, 90, 120, 150, 180];

export const SmartCommutePlanner: React.FC<SmartCommutePlannerProps> = ({
  airQuality,
  profile,
  onProfileUpdated,
}) => {
  const { t } = useI18n();
  const [inspectedWindowId, setInspectedWindowId] = useState<string | null>(null);

  const selectedDepartureTime =
    profile.preferredDepartureTime ?? getDefaultDepartureTime(profile.commuteTiming);
  const tripDurationMinutes = Number.isFinite(profile.commuteDurationMinutes)
    ? profile.commuteDurationMinutes
    : 45;

  const durationOptions = useMemo(() => {
    if (tripDurationMinutes > 0 && !DURATION_PRESETS.includes(tripDurationMinutes)) {
      return [...DURATION_PRESETS, tripDurationMinutes].sort((a, b) => a - b);
    }
    return DURATION_PRESETS;
  }, [tripDurationMinutes]);

  const plan = useMemo(
    () =>
      buildCommuteComparisonPlan(airQuality, profile, {
        departureTimeHHMM: selectedDepartureTime,
        tripDurationMinutes,
        commuteMode: profile.commuteMode,
      }),
    [airQuality, profile, selectedDepartureTime, tripDurationMinutes]
  );

  const persistCommutePatch = (patch: Partial<HouseholdProfile>) => {
    const updated = sanitizeHouseholdProfile({ ...profile, ...patch });
    saveStoredProfile(updated);
    onProfileUpdated?.(updated);
    setInspectedWindowId(null);
  };

  const statusStyle: Record<CommutePlannerStatus, { badge: string; label: string; border: string }> = {
    comparison_ready: {
      badge: 'bg-teal-100 text-teal-900 border-teal-300',
      label: t('commute.status.comparison_ready'),
      border: 'border-t-4 border-t-sky-500',
    },
    high_pollution_caution: {
      badge: 'bg-amber-100 text-amber-900 border-amber-300',
      label: t('commute.status.high_pollution_caution'),
      border: 'border-t-4 border-t-amber-500',
    },
    stale_forecast: {
      badge: 'bg-amber-100 text-amber-900 border-amber-300',
      label: t('commute.status.stale_forecast'),
      border: 'border-t-4 border-t-amber-500',
    },
    insufficient_forecast: {
      badge: 'bg-slate-100 text-slate-800 border-slate-300',
      label: t('commute.status.insufficient_forecast'),
      border: 'border-t-4 border-t-slate-400',
    },
  };

  const maxIndex = Math.max(
    ...plan.windowsChronological.map((w) => w.ambientPm25TimeIndex ?? 0),
    30
  );

  const inspectedWindow =
    plan.windowsChronological.find((w) => w.id === inspectedWindowId) ??
    plan.recommendedWindow ??
    plan.windowsChronological[0] ??
    null;

  return (
    <Card className={`space-y-4 bw-tabular ${statusStyle[plan.status].border}`}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-bw-border/70 pb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-bw-accent-soft border border-teal-200 text-bw-accent flex items-center justify-center shrink-0">
            <Navigation className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-bw-ink break-words">{t('commute.title')}</h3>
            <p className="text-[11px] text-bw-subtle break-words">
              {t('commute.subtitle')}
            </p>
          </div>
        </div>

        <div className="flex items-center flex-wrap gap-1.5 shrink-0">
          <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full border ${statusStyle[plan.status].badge}`}>
            {statusStyle[plan.status].label}
          </span>
          {plan.isVulnerableHousehold && (
            <span className="text-[10px] font-semibold px-2 py-1 rounded-full bg-rose-50 text-rose-800 border border-rose-200">
              {t('commute.vulnerableBadge')}
            </span>
          )}
        </div>
      </div>

      {/* Interactive Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-bw-muted p-3.5 rounded-2xl border border-bw-border">
        <div>
          <label htmlFor="commute-departure-time" className="text-[11px] font-semibold text-bw-ink block mb-1">
            {t('commute.departureTime')}
          </label>
          <input
            id="commute-departure-time"
            type="time"
            aria-label={t('commute.departureTime')}
            value={selectedDepartureTime}
            onChange={(e) => {
              if (e.target.value) {
                persistCommutePatch({ preferredDepartureTime: e.target.value });
              }
            }}
            className="w-full min-h-[38px] p-2 rounded-xl border border-bw-border bg-bw-surface text-bw-ink text-xs focus:ring-2 focus:ring-bw-accent/20 focus:border-bw-accent"
          />
        </div>

        <div>
          <label htmlFor="commute-duration-select" className="text-[11px] font-semibold text-bw-ink block mb-1">
            {t('commute.travelDuration')}
          </label>
          <select
            id="commute-duration-select"
            aria-label={t('commute.travelDuration')}
            value={tripDurationMinutes}
            onChange={(e) =>
              persistCommutePatch({ commuteDurationMinutes: Number.parseInt(e.target.value, 10) || 45 })
            }
            className="w-full min-h-[38px] p-2 rounded-xl border border-bw-border bg-bw-surface text-bw-ink text-xs focus:ring-2 focus:ring-bw-accent/20 focus:border-bw-accent"
          >
            {tripDurationMinutes === 0 && <option value={0}>0 {t('profile.mins')}</option>}
            {durationOptions.map((mins) => (
              <option key={mins} value={mins}>
                {mins >= 60
                  ? `${mins} ${t('profile.mins')} (${Math.floor(mins / 60)}h${mins % 60 ? ` ${mins % 60}m` : ''})`
                  : `${mins} ${t('profile.mins')}`}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="commute-mode-select" className="text-[11px] font-semibold text-slate-700 block mb-1">
            {t('commute.transportMode')}
          </label>
          <select
            id="commute-mode-select"
            aria-label={t('commute.transportMode')}
            value={profile.commuteMode}
            onChange={(e) =>
              persistCommutePatch({
                commuteMode: e.target.value as HouseholdProfile['commuteMode'],
              })
            }
            className="w-full min-h-[38px] p-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
          >
            <option value="two_wheeler">{t('profile.modeTwoWheeler')}</option>
            <option value="open_auto">{t('profile.modeOpenAuto')}</option>
            <option value="walking_cycling">{t('profile.modeWalkCycle')}</option>
            <option value="metro_bus">{t('profile.modeMetroBus')}</option>
            <option value="car_cab">{t('profile.modeCarCab')}</option>
            <option value="wfh">{t('profile.modeWfh')}</option>
          </select>
        </div>
      </div>

      {/* Recommended Departure Banner */}
      <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200/80 space-y-1.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-sky-950">
            <Award className="w-4 h-4 text-sky-700 shrink-0" />
            <span>{plan.headline}</span>
          </div>
          {plan.recommendedWindow && (
            <span className="px-2.5 py-0.5 rounded-full bg-white border border-sky-200 text-sky-900 font-bold text-[11px]">
              Index: {plan.recommendedWindow.ambientPm25TimeIndex} µg/m³·hr
            </span>
          )}
        </div>
        <p className="text-sky-900 leading-relaxed">{plan.explanation}</p>
      </div>

      {plan.warning && (
        <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>{plan.warning}</span>
        </div>
      )}

      {/* Visual Window Comparison Chart & Ranked Cards */}
      {plan.windowsChronological.length > 0 && (
        <div className="space-y-3">
          {inspectedWindow && (
            <div
              aria-live="polite"
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/70 text-xs"
            >
              <span className="text-slate-700">
                <strong>{inspectedWindow.windowRangeLabel}</strong>{' '}
                {inspectedWindow.isComparable && inspectedWindow.rank
                  ? `(Rank #${inspectedWindow.rank})`
                  : `(Partial forecast: ${Math.round(inspectedWindow.coverageRatio * 100)}% — unranked)`}
                :{' '}
                <strong className="text-slate-900">
                  {inspectedWindow.ambientPm25TimeIndex !== null
                    ? `${inspectedWindow.ambientPm25TimeIndex} µg/m³·hr`
                    : 'N/A'}
                </strong>
                {inspectedWindow.meanPm25 !== null && ` (mean PM2.5 ~${inspectedWindow.meanPm25} µg/m³)`}
              </span>
              <span className="text-[11px] text-slate-500">{t('commute.chartHint')}</span>
            </div>
          )}

          {/* Vertical Bar Chart */}
          <div className="w-full overflow-x-auto pb-1">
            <div className="flex items-end gap-2 h-32 min-w-[460px] sm:min-w-0 pt-2 px-1">
              {plan.windowsChronological.map((win) => {
                const idxVal = win.ambientPm25TimeIndex ?? 0;
                const heightPercent =
                  win.ambientPm25TimeIndex !== null
                    ? Math.max(10, Math.min(100, Math.round((idxVal / maxIndex) * 100)))
                    : 8;
                const band = getAQIBand(win.meanPm25 ?? 0);
                const isInspected = inspectedWindow?.id === win.id;
                const isBest = plan.recommendedWindow?.id === win.id;

                return (
                  <button
                    key={win.id}
                    type="button"
                    onMouseEnter={() => setInspectedWindowId(win.id)}
                    onFocus={() => setInspectedWindowId(win.id)}
                    onClick={() => setInspectedWindowId(win.id)}
                    aria-label={`${win.departureTimeLabel} (${win.offsetLabel}): ${
                      win.isComparable && win.ambientPm25TimeIndex !== null
                        ? `Ambient index ${win.ambientPm25TimeIndex}, Rank #${win.rank}`
                        : `Partial coverage ${Math.round(win.coverageRatio * 100)}%, unranked`
                    }`}
                    className={`flex-1 min-w-[44px] h-full flex flex-col justify-end items-center group rounded-lg p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                      isInspected ? 'bg-sky-50/70' : ''
                    }`}
                  >
                    <span className="text-[9px] font-bold text-slate-600 mb-1 leading-none">
                      {isBest ? '#1' : win.isSelected ? 'You' : win.rank ? `#${win.rank}` : '—'}
                    </span>
                    <div className="w-full flex-1 flex items-end">
                      <div
                        className={`w-full rounded-t-md transition-all shadow-sm ${
                          !win.isComparable ? 'border border-dashed border-slate-400 opacity-65' : ''
                        } ${isBest ? 'ring-2 ring-teal-500' : isInspected ? 'ring-2 ring-sky-500' : ''}`}
                        style={{
                          height: `${heightPercent}%`,
                          backgroundColor: win.isComparable ? band.color : '#cbd5e1',
                        }}
                      />
                    </div>
                    <span className="text-[10px] font-mono text-slate-600 mt-1 leading-none whitespace-nowrap">
                      {win.departureTimeLabel.replace(' (+1d)', '+')}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Ranked Comparable Windows Strip */}
          {plan.rankedWindows.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
              {plan.rankedWindows.slice(0, 6).map((win) => (
                <div
                  key={win.id}
                  className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                    win.rank === 1
                      ? 'bg-bw-accent-soft border-teal-300 text-bw-accent-strong'
                      : win.isSelected
                      ? 'bg-bw-muted border-teal-200 text-bw-ink'
                      : 'bg-bw-surface border-bw-border text-bw-ink'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-[11px]">#{win.rank}</span>
                      <span className="font-semibold truncate">{win.windowRangeLabel}</span>
                      {win.isSelected && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 font-bold">
                          {t('commute.selectedTag')}
                        </span>
                      )}
                      {win.tag && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-teal-100 text-teal-800 font-bold">
                          {win.tag}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-slate-500 block mt-0.5">
                      {win.offsetLabel} • Mean ~{win.meanPm25} µg/m³ ({win.spannedHoursCount}h)
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-bold text-xs block">{win.ambientPm25TimeIndex}</span>
                    <span className="text-[9px] text-slate-500">µg/m³·hr</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Mode Precautions, Vulnerability & Methodology Disclaimers */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1.5">
          <div className="flex items-center gap-1.5 font-bold text-slate-800">
            <Clock className="w-3.5 h-3.5 text-sky-600 shrink-0" />
            <span>{t('commute.precautionsTitle')}</span>
          </div>
          <ul className="list-disc list-inside space-y-1 text-slate-600 leading-relaxed">
            {plan.modePrecautions.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
          <p className="text-[11px] text-emerald-800 bg-emerald-50/70 border border-emerald-200/70 rounded-lg p-2 flex items-start gap-1.5">
            <Leaf className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
            <span>{plan.modeEmissionNote}</span>
          </p>
        </div>

        <div className="space-y-2.5">
          {plan.vulnerabilityAdvisory && (
            <div className="p-3 rounded-xl bg-rose-50/80 border border-rose-200 text-rose-950 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <p className="leading-relaxed">{plan.vulnerabilityAdvisory}</p>
            </div>
          )}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 text-[11px] text-slate-600 space-y-1.5">
            <div className="flex items-start gap-1.5">
              <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-800">{t('commute.indexNoteTitle')}</strong> {plan.indexMethodologyNote}
              </span>
            </div>
            <p className="text-slate-500 pl-5">{plan.dataDisclaimer}</p>
          </div>
        </div>
      </div>
    </Card>
  );
};
