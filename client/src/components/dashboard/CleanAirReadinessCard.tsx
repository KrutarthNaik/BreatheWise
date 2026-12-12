import React, { useState } from 'react';
import {
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Info,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  ArrowRight,
} from 'lucide-react';
import {
  HouseholdReadinessReport,
  ReadinessTargetTab,
} from '../../utils/readinessScore';
import { Card } from '../common/Card';
import { useI18n } from '../../i18n/I18nContext';
import { TranslationKey } from '../../i18n/translations';

interface CleanAirReadinessCardProps {
  report: HouseholdReadinessReport;
  onNavigateTab?: (tab: ReadinessTargetTab) => void;
}

const TAB_LABEL_KEYS: Record<ReadinessTargetTab, TranslationKey> = {
  profile: 'nav.profile',
  guide: 'nav.guide',
  routine: 'nav.routine',
  impact: 'nav.impact',
};

export const CleanAirReadinessCard: React.FC<CleanAirReadinessCardProps> = ({
  report,
  onNavigateTab,
}) => {
  const { t } = useI18n();
  const [showMethodology, setShowMethodology] = useState(false);

  const scoreAccent =
    report.totalScore >= 80
      ? 'text-bw-accent-strong bg-bw-accent-soft border-teal-200'
      : report.totalScore >= 55
      ? 'text-bw-accent bg-bw-accent-soft/80 border-teal-200/80'
      : 'text-amber-900 bg-amber-50 border-amber-200';

  const barAccent =
    report.totalScore >= 80
      ? 'bg-bw-accent'
      : report.totalScore >= 55
      ? 'bg-teal-600'
      : 'bg-amber-500';

  const ringStroke = report.totalScore >= 55 ? '#0f766e' : '#d97706';
  const clampedPct = Math.max(0, Math.min(100, (report.totalScore / Math.max(report.maxScore, 1)) * 100));
  const ringRadius = 26;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - clampedPct / 100);

  return (
    <Card className="space-y-4 bw-tabular">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-bw-border/70 pb-3.5">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-bw-accent-soft border border-teal-200 text-bw-accent flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-bold text-bw-ink break-words">{t('readiness.title')}</h3>
              <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${scoreAccent}`}>
                {report.levelLabel}
              </span>
            </div>
            <p className="text-xs text-bw-subtle mt-0.5 break-words">
              {t('readiness.subtitle')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto shrink-0">
          <div className="flex items-center gap-3 px-3.5 py-2 rounded-2xl bg-bw-muted border border-bw-border">
            <svg width="58" height="58" viewBox="0 0 64 64" className="shrink-0" aria-hidden="true">
              <circle cx="32" cy="32" r={ringRadius} fill="none" stroke="#dde4e2" strokeWidth="6" />
              <circle
                cx="32"
                cy="32"
                r={ringRadius}
                fill="none"
                stroke={ringStroke}
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                transform="rotate(-90 32 32)"
              />
            </svg>
            <div className="text-right">
              <div className="text-xl font-black text-bw-ink leading-none">
                {report.totalScore}
                <span className="text-xs font-semibold text-bw-subtle"> / {report.maxScore}</span>
              </div>
              <span className="text-[10px] text-bw-subtle block mt-1">{t('readiness.indexLabel')}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Status Counts & Overall Progress */}
      <div className="space-y-2">
        <div
          role="progressbar"
          aria-valuenow={report.totalScore}
          aria-valuemin={0}
          aria-valuemax={report.maxScore}
          aria-label={t('readiness.title')}
          className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden"
        >
          <div
            className={`h-full rounded-full transition-all ${barAccent}`}
            style={{ width: `${Math.max(report.totalScore, 2)}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1 text-teal-800 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
              {t('readiness.recordedPositive', { count: report.recordedPositiveCount })}
            </span>
            <span className="inline-flex items-center gap-1 text-amber-900 font-semibold">
              <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              {t('readiness.confirmedGaps', { count: report.confirmedNegativeCount })}
            </span>
            <span className="inline-flex items-center gap-1 text-slate-600 font-medium">
              <HelpCircle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              {t('readiness.notYetRecorded', { count: report.missingInfoCount })}
            </span>
          </div>
        </div>
      </div>

      {/* 4-Category Breakdown */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        {report.categories.map((cat) => {
          const pct = Math.round((cat.earnedPoints / cat.maxPoints) * 100);
          return (
            <div
              key={cat.id}
              className="p-3.5 rounded-2xl bg-bw-muted border border-bw-border space-y-2 min-w-0"
            >
              <div className="flex items-start justify-between gap-2">
                <h4 className="font-bold text-bw-ink leading-snug break-words">
                  {t(`readiness.cat.${cat.id}`) || cat.title}
                </h4>
                <span className="font-black text-bw-accent shrink-0">
                  {cat.earnedPoints}/{cat.maxPoints}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-bw-border overflow-hidden">
                <div className="h-full bg-bw-accent rounded-full transition-all" style={{ width: `${pct}%` }} />
              </div>
              <p className="text-[11px] text-bw-secondary leading-snug break-words">{cat.description}</p>
            </div>
          );
        })}
      </div>

      {/* Actionable Suggestions */}
      {report.suggestions.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {t('readiness.nextStepsHeading')}
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
            {report.suggestions.slice(0, 4).map((item) => (
              <div
                key={item.criterionId}
                className="p-2.5 rounded-xl bg-white border border-slate-200/80 flex flex-wrap sm:flex-nowrap items-start justify-between gap-2.5 min-w-0"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        item.status === 'confirmed_negative'
                          ? 'bg-amber-50 text-amber-900 border-amber-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {item.status === 'confirmed_negative' ? t('readiness.confirmedGapBadge') : t('readiness.notRecordedBadge')}
                    </span>
                    <span className="text-[10px] font-semibold text-sky-700">
                      {t('readiness.pts', { count: item.potentialPoints })}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-700 leading-snug break-words">{item.actionText}</p>
                </div>

                {onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab(item.targetTab)}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-bw-accent-soft border border-teal-200 text-bw-accent-strong font-semibold text-[11px] hover:bg-teal-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bw-accent"
                  >
                    <span>{t(TAB_LABEL_KEYS[item.targetTab])}</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Expandable Methodology & Mandatory Product Indicator Disclaimer */}
      <div className="pt-2 border-t border-slate-100 space-y-2 text-[11px]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2 text-slate-600 min-w-0">
            <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
            <span className="break-words">{report.disclaimer}</span>
          </div>

          <button
            type="button"
            onClick={() => setShowMethodology((prev) => !prev)}
            aria-expanded={showMethodology}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200/70 text-slate-700 font-semibold shrink-0 self-start sm:self-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            <span>{showMethodology ? t('readiness.hideMethodology') : t('readiness.showMethodology')}</span>
            {showMethodology ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {showMethodology && (
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2 text-slate-600">
            <p className="leading-relaxed text-slate-700">{report.methodologySummary}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {report.categories.map((cat) => (
                <div key={cat.id} className="p-2 rounded-lg bg-white border border-slate-200/60 space-y-1">
                  <strong className="text-slate-800 block">
                    {t(`readiness.cat.${cat.id}`) || cat.title} ({cat.earnedPoints}/{cat.maxPoints})
                  </strong>
                  <ul className="space-y-0.5 text-[10px]">
                    {cat.criteria.map((c) => (
                      <li key={c.id} className="flex items-center justify-between gap-2">
                        <span className="truncate">{c.label}</span>
                        <span className="font-mono shrink-0">
                          {c.earnedPoints}/{c.maxPoints} ({c.status.replace('_', ' ')})
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
};
