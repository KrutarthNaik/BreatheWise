import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  Download,
  Trash2,
  ShieldCheck,
  Leaf,
  CheckSquare,
  TrendingUp,
  Lightbulb,
  Info,
} from 'lucide-react';
import { ImpactActionLog } from '../../types/impact';
import { getAQIBand } from '../../utils/aqiBand';
import {
  clearWeeklyCleanAirHistory,
  getStoredDailyObservations,
  WEEKLY_HISTORY_RETENTION_DAYS,
} from '../../services/storage';
import {
  buildWeeklyCleanAirInsights,
  buildWeeklyHistoryCsv,
} from '../../utils/weeklyInsights';
import { Card } from '../common/Card';
import { useI18n } from '../../i18n/I18nContext';

interface WeeklyInsightsPanelProps {
  logs: ImpactActionLog[];
  refreshToken?: number;
  onHistoryCleared?: () => void;
}

export const WeeklyInsightsPanel: React.FC<WeeklyInsightsPanelProps> = ({
  logs,
  refreshToken,
  onHistoryCleared,
}) => {
  const { t } = useI18n();
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [localClearCounter, setLocalClearCounter] = useState(0);

  const observations = useMemo(
    () => getStoredDailyObservations(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [refreshToken, localClearCounter, logs]
  );

  const insights = useMemo(
    () =>
      buildWeeklyCleanAirInsights({
        observations,
        impactLogs: logs,
      }),
    [observations, logs]
  );

  const { currentWeek } = insights;
  const maxMeanPm25 = Math.max(
    ...currentWeek.days.map((d) => d.meanPm25 ?? 0),
    30
  );

  const inspectedDay =
    currentWeek.days.find((d) => d.dateKey === selectedDayKey) ??
    [...currentWeek.days].reverse().find((d) => d.observation !== null) ??
    currentWeek.days[currentWeek.days.length - 1];

  const handleExportCsv = () => {
    const csvContent = buildWeeklyHistoryCsv({
      observations,
      impactLogs: logs,
    });
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `breathewise-clean-air-history-${currentWeek.endDateKey}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleConfirmDeleteHistory = () => {
    clearWeeklyCleanAirHistory({ includeImpactLogs: true });
    setConfirmDeleteOpen(false);
    setLocalClearCounter((c) => c + 1);
    onHistoryCleared?.();
  };

  return (
    <Card className="space-y-4 bw-tabular">
      {/* Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-bw-border/70 pb-3.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-bw-accent-soft border border-teal-200 text-bw-accent flex items-center justify-center shrink-0">
            <CalendarDays className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-bw-ink break-words">{t('weekly.title')}</h3>
              <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-bw-muted text-bw-secondary border border-bw-border">
                {t('weekly.retentionBadge', { days: WEEKLY_HISTORY_RETENTION_DAYS })}
              </span>
            </div>
            <p className="text-xs text-bw-subtle mt-0.5 break-words">
              Aggregates locally saved Open-Meteo model snapshots and recorded precautions ({currentWeek.startDateKey} to{' '}
              {currentWeek.endDateKey})
            </p>
          </div>
        </div>

        <div className="flex items-center flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-bw-surface border border-bw-border text-bw-ink hover:bg-bw-muted font-semibold text-xs shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bw-accent"
          >
            <Download className="w-3.5 h-3.5 text-bw-accent shrink-0" />
            <span>{t('weekly.exportCsv')}</span>
          </button>

          {!confirmDeleteOpen ? (
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold text-xs shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>{t('weekly.deleteHistory')}</span>
            </button>
          ) : (
            <div className="inline-flex items-center flex-wrap gap-1.5 bg-rose-50 border border-rose-200 px-2 py-1 rounded-xl text-[11px]">
              <span className="font-semibold text-rose-900">{t('weekly.confirmErase')}</span>
              <button
                type="button"
                onClick={handleConfirmDeleteHistory}
                className="px-2 py-0.5 rounded-lg bg-rose-600 text-white font-bold hover:bg-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
              >
                {t('weekly.confirmDelete')}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-slate-600 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              >
                {t('impact.cancel')}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 5-Tile Dual-Ledger & 7-Day Activity Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-xs">
        <div className="p-3 rounded-xl bg-sky-50/60 border border-sky-200/70 space-y-0.5 min-w-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-sky-800 flex items-center gap-1">
            <ShieldCheck className="w-3 h-3 shrink-0" /> <span className="break-words">{t('weekly.personal7d')}</span>
          </span>
          <span className="text-lg font-black text-slate-900 block">{currentWeek.completedPersonalCount}</span>
          <span className="text-[10px] text-slate-500 block">
            completed ({currentWeek.personalActionsCount} logged)
          </span>
        </div>

        <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200/70 space-y-0.5 min-w-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 flex items-center gap-1">
            <Leaf className="w-3 h-3 shrink-0" /> <span className="break-words">{t('weekly.emission7d')}</span>
          </span>
          <span className="text-lg font-black text-slate-900 block">{currentWeek.completedCommunityCount}</span>
          <span className="text-[10px] text-slate-500 block">
            completed ({currentWeek.communityActionsCount} logged)
          </span>
        </div>

        <div className="p-3 rounded-xl bg-teal-50/60 border border-teal-200/70 space-y-0.5 min-w-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-teal-800 flex items-center gap-1">
            <CheckSquare className="w-3 h-3 shrink-0" /> <span className="break-words">{t('weekly.checklists7d')}</span>
          </span>
          <span className="text-lg font-black text-slate-900 block">{currentWeek.checklistCompletionsCount}</span>
          <span className="text-[10px] text-slate-500 block">
            Routine {currentWeek.routineCompletionsCount} • Family {currentWeek.familyPlanCompletionsCount}
          </span>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-0.5 min-w-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block break-words">
            {t('weekly.activeDays')}
          </span>
          <span className="text-lg font-black text-slate-900 block">{currentWeek.activeDaysCount} / 7</span>
          <span className="text-[10px] text-slate-500 block">days with actions ticked</span>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-0.5 min-w-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block break-words">
            {t('weekly.recordedDays')}
          </span>
          <span className="text-lg font-black text-slate-900 block">{currentWeek.recordedObservationDays} / 7</span>
          <span className="text-[10px] text-slate-500 block">
            {currentWeek.weeklyMeanPm25 !== null
              ? `Mean ~${currentWeek.weeklyMeanPm25} µg/m³`
              : 'No real obs saved yet'}
          </span>
        </div>
      </div>

      {/* 7-Day Recorded Pollution Chart (missing days never fabricated) */}
      <div className="space-y-2">
        {inspectedDay && (
          <div
            aria-live="polite"
            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/70 text-xs"
          >
            {inspectedDay.observation ? (
              <span className="text-slate-700">
                <strong>{inspectedDay.dateKey}</strong> ({inspectedDay.observation.city}): Mean PM2.5{' '}
                <strong className="text-slate-900">{inspectedDay.observation.meanPm25} µg/m³</strong> (range{' '}
                {inspectedDay.observation.minPm25}–{inspectedDay.observation.maxPm25}, {inspectedDay.observation.sampleCount}{' '}
                sample{inspectedDay.observation.sampleCount > 1 ? 's' : ''}) • Completed precautions:{' '}
                <strong>{inspectedDay.totalCompletedPrecautions}</strong>
              </span>
            ) : (
              <span className="text-slate-600">
                <strong>{inspectedDay.dateKey}</strong>: No live Open-Meteo observation recorded (missing days stay blank) • Completed precautions:{' '}
                <strong>{inspectedDay.totalCompletedPrecautions}</strong>
              </span>
            )}
            <span className="text-[11px] text-slate-400">{t('weekly.selectDayHint')}</span>
          </div>
        )}

        <div className="w-full overflow-x-auto pb-1">
          <div className="flex items-end gap-2 h-32 min-w-[440px] sm:min-w-0 pt-2 px-1">
            {currentWeek.days.map((day) => {
              const hasObs = day.meanPm25 !== null;
              const heightPercent = hasObs
                ? Math.max(12, Math.min(100, Math.round((day.meanPm25! / maxMeanPm25) * 100)))
                : 10;
              const band = getAQIBand(day.meanPm25 ?? 0);
              const isSelected = inspectedDay?.dateKey === day.dateKey;

              return (
                <button
                  key={day.dateKey}
                  type="button"
                  onMouseEnter={() => setSelectedDayKey(day.dateKey)}
                  onFocus={() => setSelectedDayKey(day.dateKey)}
                  onClick={() => setSelectedDayKey(day.dateKey)}
                  aria-label={
                    hasObs
                      ? `${day.dateKey}: recorded mean PM2.5 ${day.meanPm25} µg/m³, ${day.totalCompletedPrecautions} precautions`
                      : `${day.dateKey}: no pollution observation recorded, ${day.totalCompletedPrecautions} precautions`
                  }
                  className={`flex-1 min-w-[52px] h-full flex flex-col justify-end items-center rounded-lg p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                    isSelected ? 'bg-sky-50/70' : ''
                  }`}
                >
                  <span className="text-[9px] font-semibold text-slate-600 mb-1 leading-none">
                    {hasObs ? `${Math.round(day.meanPm25!)}` : 'No obs'}
                  </span>
                  <div className="w-full flex-1 flex items-end">
                    <div
                      className={`w-full rounded-t-md transition-all shadow-sm ${
                        !hasObs ? 'border border-dashed border-slate-300' : ''
                      } ${isSelected ? 'ring-2 ring-sky-500 ring-offset-1' : ''}`}
                      style={{
                        height: `${heightPercent}%`,
                        backgroundColor: hasObs ? band.color : '#f1f5f9',
                      }}
                    />
                  </div>
                  <span className="text-[10px] font-mono text-slate-500 mt-1 leading-none whitespace-nowrap">
                    {day.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Week-over-Week Comparison & Deterministic Improvement Suggestions */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="p-3.5 rounded-2xl bg-bw-muted border border-bw-border space-y-2">
          <div className="flex items-center gap-1.5 font-bold text-bw-ink">
            <TrendingUp className="w-3.5 h-3.5 text-bw-accent shrink-0" />
            <span>{t('weekly.wowTitle')}</span>
          </div>
          <p className="text-bw-secondary leading-relaxed">{insights.pollutionComparison.summary}</p>
          <p className="text-bw-secondary leading-relaxed">{insights.precautionComparison.summary}</p>
          {currentWeek.peakObservationDay && currentWeek.lowestObservationDay && (
            <p className="text-[11px] text-bw-subtle">
              Recorded range this week: highest {currentWeek.peakObservationDay.meanPm25} µg/m³ ({currentWeek.peakObservationDay.dateKey}) • lowest{' '}
              {currentWeek.lowestObservationDay.meanPm25} µg/m³ ({currentWeek.lowestObservationDay.dateKey}).
            </p>
          )}
        </div>

        <div className="p-3.5 rounded-2xl bg-bw-muted border border-bw-border space-y-2">
          <div className="flex items-center gap-1.5 font-bold text-bw-ink">
            <Lightbulb className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>{t('weekly.tipsTitle')}</span>
          </div>
          <ul className="list-disc list-inside space-y-1 text-bw-secondary leading-relaxed">
            {insights.suggestions.map((tip, idx) => (
              <li key={idx}>{tip}</li>
            ))}
          </ul>
        </div>
      </div>

      <p className="text-[11px] text-bw-subtle flex items-start gap-1.5 pt-1 border-t border-bw-border/70">
        <Info className="w-3.5 h-3.5 text-bw-subtle shrink-0 mt-0.5" />
        <span>{insights.disclaimer}</span>
      </p>
    </Card>
  );
};
