import React, { useMemo, useState } from 'react';
import {
  Users,
  Baby,
  HeartHandshake,
  Wind,
  Bike,
  PawPrint,
  CheckSquare,
  Square,
  ShieldAlert,
  Info,
  BookOpen,
} from 'lucide-react';
import { AirQualityData } from '../../types/airQuality';
import { HouseholdProfile } from '../../types/profile';
import {
  buildFamilyProtectionPlans,
  FamilyRoleId,
  PollutionConditionTier,
} from '../../utils/familyProtectionPlans';
import { getFamilyPlanCompleted, toggleFamilyPlanItem } from '../../services/storage';
import { Card } from '../common/Card';
import { useI18n } from '../../i18n/I18nContext';

interface FamilyProtectionPlansProps {
  profile: HouseholdProfile;
  airQuality?: AirQualityData | null;
  onNavigateTab?: (tab: 'profile' | 'routine' | 'guide') => void;
  showProfileEditLink?: boolean;
}

const ROLE_ICONS: Record<FamilyRoleId, React.ReactNode> = {
  children_infants: <Baby className="w-4 h-4 text-sky-600" />,
  senior_citizens: <HeartHandshake className="w-4 h-4 text-teal-600" />,
  respiratory_adults: <Wind className="w-4 h-4 text-indigo-600" />,
  daily_commuters: <Bike className="w-4 h-4 text-amber-600" />,
  household_pets: <PawPrint className="w-4 h-4 text-purple-600" />,
};

const TIER_BADGE_STYLES: Record<PollutionConditionTier, string> = {
  severe: 'bg-rose-100 text-rose-900 border-rose-200',
  elevated: 'bg-amber-100 text-amber-900 border-amber-200',
  moderate_or_lower: 'bg-teal-100 text-teal-900 border-teal-200',
  missing_or_stale: 'bg-slate-100 text-slate-800 border-slate-200',
};

export const FamilyProtectionPlans: React.FC<FamilyProtectionPlansProps> = ({
  profile,
  airQuality,
  onNavigateTab,
  showProfileEditLink = false,
}) => {
  const { t } = useI18n();
  const [completed, setCompleted] = useState<Record<string, boolean>>(() => getFamilyPlanCompleted());

  const report = useMemo(
    () => buildFamilyProtectionPlans(profile, airQuality),
    [profile, airQuality]
  );

  const handleToggle = (actionId: string) => {
    const updated = toggleFamilyPlanItem(actionId);
    setCompleted(updated);
  };

  const totalActions = report.plans.reduce((acc, p) => acc + p.actions.length, 0);
  const completedCount = report.plans.reduce(
    (acc, p) => acc + p.actions.filter((a) => Boolean(completed[a.id])).length,
    0
  );

  return (
    <Card className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-bw-border/70 pb-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-bw-accent-soft border border-teal-200 text-bw-accent flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-bw-ink break-words">
              {t('family.title')}
            </h3>
            <p className="text-[11px] text-bw-subtle break-words">
              {t('family.subtitle', { count: report.plans.length })}
            </p>
          </div>
        </div>

        <div className="flex items-center flex-wrap gap-2 shrink-0 bw-tabular">
          {totalActions > 0 && (
            <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-bw-muted text-bw-ink border border-bw-border">
              {t('family.completedToday', { done: completedCount, total: totalActions })}
            </span>
          )}
          {showProfileEditLink && onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('profile')}
              className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-bw-accent-soft text-bw-accent-strong border border-teal-200 hover:bg-teal-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bw-accent"
            >
              {t('family.adjustRoles')}
            </button>
          )}
        </div>
      </div>

      {/* Empty State when no roles are active */}
      {report.plans.length === 0 ? (
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70 text-xs text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="break-words">
            {t('family.empty')}
          </span>
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('profile')}
              className="shrink-0 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-800 font-semibold hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            >
              {t('family.configureCategories')}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {report.plans.map((plan) => (
            <div
              key={plan.roleId}
              className="rounded-2xl border border-bw-border bg-bw-muted/70 p-4 space-y-3 flex flex-col justify-between min-w-0"
            >
              <div className="space-y-2.5">
                {/* Role Header */}
                <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 mt-0.5">
                      {ROLE_ICONS[plan.roleId]}
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs font-bold text-slate-900 leading-snug break-words">
                        {t(`family.role.${plan.roleId}`) || plan.title}
                      </h4>
                      <p className="text-[11px] text-slate-500 break-words">{plan.subtitle}</p>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                      TIER_BADGE_STYLES[report.conditionTier]
                    }`}
                  >
                    {plan.conditionBadge}
                  </span>
                </div>

                <p className="text-[11px] text-slate-700 leading-relaxed">{plan.environmentalSummary}</p>

                {/* Guardrail Notice */}
                <div className="p-2 rounded-lg bg-amber-50/70 border border-amber-200/70 text-[11px] text-amber-950 flex items-start gap-1.5 leading-relaxed">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                  <span>{plan.keyGuardrail}</span>
                </div>

                {/* Morning / Afternoon / Evening Checkable Actions */}
                <div className="space-y-1.5 pt-1">
                  {plan.actions.map((item) => {
                    const isDone = Boolean(completed[item.id]);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="checkbox"
                        aria-checked={isDone}
                        onClick={() => handleToggle(item.id)}
                        className={`w-full text-left flex items-start gap-2 min-h-[40px] p-2 rounded-lg border transition-all text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                          isDone
                            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950 line-through opacity-85'
                            : 'bg-white border-slate-200/80 text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        {isDone ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                        )}
                        <span className="leading-snug min-w-0 flex-1">
                          <strong className="text-slate-900 no-underline">{item.slot} ({item.timeHint}):</strong>{' '}
                          {item.action}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {onNavigateTab && (
                <div className="pt-2 border-t border-slate-200/70 flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      onNavigateTab(plan.roleId === 'daily_commuters' ? 'routine' : 'guide')
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:text-sky-900"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>{plan.linkedGuideLabel}</span>
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Privacy, Non-Clinical & Atmospheric Model Disclaimers */}
      <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500 space-y-1">
        <p className="flex items-start gap-1.5">
          <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
          <span>{report.privacyAndScopeNotice}</span>
        </p>
        <p className="pl-5 text-slate-400">{report.dataDisclaimer}</p>
      </div>
    </Card>
  );
};
