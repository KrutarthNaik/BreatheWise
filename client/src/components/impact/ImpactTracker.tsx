import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  ShieldCheck,
  Leaf,
  Plus,
  Trash2,
  Info,
  CheckCircle2,
  CheckSquare,
  Square,
  BookOpen,
} from 'lucide-react';
import { ImpactActionLog, ImpactCategory } from '../../types/impact';
import { addImpactLog, clearImpactLogs, computeImpactSummary, toggleImpactLogCompleted } from '../../services/storage';
import { Card } from '../common/Card';
import { WeeklyInsightsPanel } from './WeeklyInsightsPanel';
import { useI18n } from '../../i18n/I18nContext';

interface ImpactTrackerProps {
  logs: ImpactActionLog[];
  onLogsUpdated: (logs: ImpactActionLog[]) => void;
  airQualityFetchedAt?: number;
  onHistoryCleared?: () => void;
}

export const ImpactTracker: React.FC<ImpactTrackerProps> = ({
  logs,
  onLogsUpdated,
  airQualityFetchedAt,
  onHistoryCleared,
}) => {
  const { t } = useI18n();
  const [showModal, setShowModal] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<ImpactCategory>('personal_exposure_reduction');
  const [actionTitle, setActionTitle] = useState('');
  const [actionDesc, setActionDesc] = useState('');
  const [metricEstimate, setMetricEstimate] = useState('');

  useEffect(() => {
    if (!showModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowModal(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showModal]);

  const summary = computeImpactSummary(logs);

  const personalLogs = logs.filter((l) => l.category === 'personal_exposure_reduction');
  const emissionLogs = logs.filter((l) => l.category === 'community_emission_reduction');

  const handleAddAction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionTitle.trim()) return;

    const updated = addImpactLog({
      category: selectedCategory,
      title: actionTitle,
      description: actionDesc || 'User-reported positive clean-air choice.',
      estimatedMetric:
        metricEstimate ||
        (selectedCategory === 'personal_exposure_reduction'
          ? 'Qualitative personal exposure reduction — no validated numeric estimate entered'
          : 'Qualitative emission avoidance — no validated numeric estimate entered'),
      badge: selectedCategory === 'personal_exposure_reduction' ? 'Personal Shield' : 'Emission Reduction',
      impactType: metricEstimate ? 'calculated' : 'qualitative',
      assumption: metricEstimate
        ? 'User-entered estimate. BreatheWise has not independently verified this figure.'
        : undefined,
    });

    onLogsUpdated(updated);
    setActionTitle('');
    setActionDesc('');
    setMetricEstimate('');
    setShowModal(false);
  };

  const handleClear = () => {
    if (window.confirm('Clear all recorded impact logs?')) {
      clearImpactLogs();
      onLogsUpdated([]);
    }
  };

  const handleToggleComplete = (id: string) => {
    const updated = toggleImpactLogCompleted(id);
    onLogsUpdated(updated);
  };

  const renderLog = (log: ImpactActionLog, accentClass: string, iconEl: React.ReactNode) => {
    return (
      <div
        key={log.id}
        className={`p-3 rounded-xl border space-y-1.5 transition-all ${
          log.isCompleted ? 'bg-emerald-50/60 border-emerald-200/70' : 'bg-slate-50 border-slate-100'
        }`}
      >
        <div className="flex items-start gap-2">
          <button
            type="button"
            onClick={() => handleToggleComplete(log.id)}
            aria-label={log.isCompleted ? `Mark "${log.title}" as not done` : `Mark "${log.title}" as done today`}
            aria-pressed={log.isCompleted}
            className="w-8 h-8 -ml-1 -mt-1 flex items-center justify-center rounded-lg cursor-pointer shrink-0 hover:bg-slate-200/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            title={log.isCompleted ? 'Mark as not done' : 'Mark as done today'}
          >
            {log.isCompleted ? (
              <CheckSquare className="w-4 h-4 text-emerald-600" />
            ) : (
              <Square className="w-4 h-4 text-slate-400" />
            )}
          </button>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className={`font-bold text-xs ${log.isCompleted ? 'text-emerald-900 line-through opacity-80' : 'text-slate-900'}`}>
                {log.title}
              </span>
              <span className="text-[10px] text-slate-400 font-mono shrink-0">{log.timestamp}</span>
            </div>
            <p className="text-[11px] text-slate-600">{log.description}</p>
            <div className={`pt-1 flex items-start gap-1.5 text-[11px] font-semibold ${accentClass}`}>
              {iconEl}
              <span>{log.estimatedMetric}</span>
            </div>
            {log.assumption && (
              <div className="mt-1.5 flex items-start gap-1.5 text-[10px] text-slate-500 bg-white/70 rounded-lg p-2 border border-slate-100">
                <BookOpen className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" />
                <span>
                  <strong>Basis:</strong> {log.assumption}
                </span>
              </div>
            )}
            {log.isCompleted && log.completedAt && !Number.isNaN(new Date(log.completedAt).getTime()) && (
              <p className="text-[10px] text-emerald-700 mt-1">
                ✓ Completed at {new Date(log.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-bw-border pb-4">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-bw-ink tracking-tight flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-bw-accent shrink-0" />
            <span className="break-words">{t('impact.title')}</span>
          </h2>
          <p className="text-xs text-bw-subtle mt-1 break-words">
            {t('impact.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-bw-accent hover:bg-bw-accent-strong text-white font-bold text-xs shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bw-accent"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{t('impact.logAction')}</span>
          </button>

          {logs.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              aria-label={t('impact.clearLogsTitle')}
              className="p-2 rounded-xl border border-bw-border bg-bw-surface text-bw-subtle hover:text-rose-600 hover:border-rose-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
              title={t('impact.clearLogsTitle')}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Crucial Scientific Distinction Banner */}
      <div className="p-4 bg-bw-accent-soft/85 border border-teal-200/80 rounded-2xl text-xs text-bw-accent-strong flex items-start gap-3">
        <Info className="w-5 h-5 text-bw-accent shrink-0 mt-0.5" />
        <div className="space-y-1 min-w-0">
          <strong className="font-bold text-bw-ink">{t('impact.principleTitle')}</strong>
          <p className="leading-relaxed break-words text-bw-secondary">
            {t('impact.principleBody')}
          </p>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 bw-tabular">
        <div className="p-4 rounded-[20px] bg-bw-surface border border-bw-border shadow-bw-card space-y-1 min-w-0">
          <span className="text-[11px] font-semibold text-bw-accent uppercase tracking-wider block break-words">{t('impact.kpiPersonal')}</span>
          <span className="text-2xl font-black text-bw-ink">{summary.exposureAvoidedEvents}</span>
          <span className="text-[11px] text-bw-subtle block break-words">{t('impact.kpiPersonalSub')}</span>
        </div>

        <div className="p-4 rounded-[20px] bg-bw-surface border border-bw-border shadow-bw-card space-y-1 min-w-0">
          <span className="text-[11px] font-semibold text-teal-700 uppercase tracking-wider block break-words">{t('impact.kpiN95')}</span>
          <span className="text-2xl font-black text-bw-ink">{summary.n95HoursLogged} hrs</span>
          <span className="text-[11px] text-bw-subtle block break-words">{t('impact.kpiN95Sub')}</span>
        </div>

        <div className="p-4 rounded-[20px] bg-bw-surface border border-bw-border shadow-bw-card space-y-1 min-w-0">
          <span className="text-[11px] font-semibold text-bw-secondary uppercase tracking-wider block break-words">{t('impact.kpiPurifier')}</span>
          <span className="text-2xl font-black text-bw-ink">{summary.purifierHoursLogged} hrs</span>
          <span className="text-[11px] text-bw-subtle block break-words">{t('impact.kpiPurifierSub')}</span>
        </div>

        <div className="p-4 rounded-[20px] bg-bw-surface border border-bw-border shadow-bw-card space-y-1 min-w-0">
          <span className="text-[11px] font-semibold text-emerald-700 uppercase tracking-wider block break-words">{t('impact.kpiEmission')}</span>
          <span className="text-2xl font-black text-bw-ink">{summary.emissionsAvoidedEvents}</span>
          <span className="text-[11px] text-bw-subtle block break-words">{t('impact.kpiEmissionSub')}</span>
        </div>

        <div className="p-4 rounded-[20px] bg-bw-accent-soft/50 border border-teal-200/80 shadow-bw-card space-y-1 min-w-0">
          <span className="text-[11px] font-semibold text-bw-accent-strong uppercase tracking-wider block break-words">{t('impact.kpiCompleted')}</span>
          <span className="text-2xl font-black text-bw-accent-strong">{summary.completedCount}</span>
          <span className="text-[11px] text-bw-subtle block break-words">{t('impact.kpiCompletedSub', { count: logs.length })}</span>
        </div>
      </div>

      {/* Lightweight Weekly Clean-Air Insights & CSV Export */}
      <WeeklyInsightsPanel
        logs={logs}
        refreshToken={airQualityFetchedAt}
        onHistoryCleared={() => {
          onLogsUpdated([]);
          onHistoryCleared?.();
        }}
      />

      {/* Two Column Comparative Ledger */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Column A: Personal Exposure Shield */}
        <Card className="space-y-4 border-t-4 border-t-bw-accent min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-bw-border/70 pb-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="w-5 h-5 text-bw-accent shrink-0" />
              <h3 className="text-sm font-bold text-bw-ink break-words">{t('impact.ledgerATitle')}</h3>
            </div>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-bw-accent-soft text-bw-accent-strong border border-teal-200 shrink-0 bw-tabular">
              {t('impact.actionsCount', { count: personalLogs.length })}
            </span>
          </div>

          <p className="text-xs text-slate-500 break-words">
            {t('impact.ledgerADesc')}
          </p>

          <div className="space-y-2.5">
            {personalLogs.length === 0 ? (
              <p className="text-xs text-slate-400 italic py-4 text-center">{t('impact.ledgerAEmpty')}</p>
            ) : (
              personalLogs.map((log) =>
                renderLog(log, 'text-sky-700', <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />)
              )
            )}
          </div>
        </Card>

        {/* Column B: Community Emission Reductions */}
        <Card className="space-y-4 border-t-4 border-t-emerald-600 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-bw-border/70 pb-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <Leaf className="w-5 h-5 text-emerald-600 shrink-0" />
              <h3 className="text-sm font-bold text-bw-ink break-words">{t('impact.ledgerBTitle')}</h3>
            </div>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0 bw-tabular">
              {t('impact.actionsCount', { count: emissionLogs.length })}
            </span>
          </div>

          <p className="text-xs text-slate-500 break-words">
            {t('impact.ledgerBDesc')}
          </p>

          <div className="space-y-2.5">
            {emissionLogs.length === 0 ? (
              <p className="text-xs text-slate-400 italic py-4 text-center">{t('impact.ledgerBEmpty')}</p>
            ) : (
              emissionLogs.map((log) =>
                renderLog(log, 'text-emerald-700', <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />)
              )
            )}
          </div>
        </Card>
      </div>

      {/* Log Action Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t('impact.modalTitle')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowModal(false);
          }}
        >
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 animate-scaleUp">
            <h3 className="text-base font-bold text-slate-900">{t('impact.modalTitle')}</h3>

            <form onSubmit={handleAddAction} className="space-y-4">
              <div>
                <span className="text-xs font-semibold text-slate-700 block mb-1.5">{t('impact.modalCategory')}</span>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <button
                    type="button"
                    aria-pressed={selectedCategory === 'personal_exposure_reduction'}
                    onClick={() => setSelectedCategory('personal_exposure_reduction')}
                    className={`p-2.5 rounded-xl border text-left font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                      selectedCategory === 'personal_exposure_reduction'
                        ? 'bg-sky-50 border-sky-300 text-sky-800'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    🛡️ {t('impact.modalPersonalOpt')}
                    <span className="block font-normal text-[11px] mt-0.5 opacity-70">{t('impact.modalPersonalSub')}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={selectedCategory === 'community_emission_reduction'}
                    onClick={() => setSelectedCategory('community_emission_reduction')}
                    className={`p-2.5 rounded-xl border text-left font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                      selectedCategory === 'community_emission_reduction'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    🌱 {t('impact.modalEmissionOpt')}
                    <span className="block font-normal text-[11px] mt-0.5 opacity-70">{t('impact.modalEmissionSub')}</span>
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="impact-action-title" className="text-xs font-semibold text-slate-700 block mb-1">
                  {t('impact.modalTitleLabel')}
                </label>
                <input
                  id="impact-action-title"
                  type="text"
                  required
                  placeholder={
                    selectedCategory === 'personal_exposure_reduction'
                      ? 'e.g., Wore N95 during 40-min motorcycle commute'
                      : 'e.g., Carpooled / took electric metro to work'
                  }
                  value={actionTitle}
                  onChange={(e) => setActionTitle(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                />
              </div>

              <div>
                <label htmlFor="impact-action-desc" className="text-xs font-semibold text-slate-700 block mb-1">
                  {t('impact.modalDetailsLabel')}
                </label>
                <input
                  id="impact-action-desc"
                  type="text"
                  placeholder="e.g., Maintained tight nose clip seal throughout rush hour"
                  value={actionDesc}
                  onChange={(e) => setActionDesc(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                />
              </div>

              <div>
                <label htmlFor="impact-metric-estimate" className="text-xs font-semibold text-slate-700 block mb-1">
                  {t('impact.modalMetricLabel')}{' '}
                  <span className="font-normal text-slate-400">(optional — cite source if entering a number)</span>
                </label>
                <input
                  id="impact-metric-estimate"
                  type="text"
                  placeholder={
                    selectedCategory === 'personal_exposure_reduction'
                      ? 'e.g., ~95% PM2.5 inhaled dose reduced (NIOSH 42 CFR 84)'
                      : 'e.g., Avoided tailpipe PM2.5/NOx for 12 km trip (qualitative)'
                  }
                  value={metricEstimate}
                  onChange={(e) => setMetricEstimate(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Leave blank to log as qualitative. BreatheWise does not validate user-entered figures.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                >
                  {t('impact.cancel')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-sky-600 text-white hover:bg-sky-700 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                >
                  {t('impact.saveAction')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
