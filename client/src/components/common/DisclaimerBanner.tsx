import React, { useState } from 'react';
import { Info, X, ChevronDown, ChevronUp } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';

export const DisclaimerBanner: React.FC = () => {
  const [dismissed, setDismissed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const { t } = useI18n();

  if (dismissed) return null;

  return (
    <aside
      aria-label={t('disclaimer.ariaLabel')}
      className="bg-sky-50/95 border-b border-sky-200/70 py-2 px-3 sm:px-6 text-xs text-sky-950"
    >
      <div className="max-w-7xl mx-auto space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Info className="w-4 h-4 text-sky-700 shrink-0" />
            <p className="text-[11px] sm:text-xs leading-snug min-w-0 break-words">
              <strong className="font-semibold text-sky-950">{t('disclaimer.prefix')}</strong>{' '}
              {t('disclaimer.summary')}
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              aria-controls="disclaimer-full-details"
              className="inline-flex items-center gap-1 px-2 min-h-[32px] rounded-lg text-[11px] font-semibold text-sky-800 hover:bg-sky-100/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            >
              <span>{expanded ? t('disclaimer.less') : t('disclaimer.details')}</span>
              {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              className="inline-flex items-center justify-center min-h-[32px] min-w-[32px] text-sky-700 hover:text-sky-950 hover:bg-sky-100/80 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              title={t('disclaimer.dismissAria')}
              aria-label={t('disclaimer.dismissAria')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {expanded && (
          <p
            id="disclaimer-full-details"
            className="text-[11px] text-sky-900 leading-relaxed pl-6 pr-2 pb-0.5 border-t border-sky-200/60 pt-1.5 break-words"
          >
            {t('disclaimer.fullBeforeModel')}{' '}
            <span className="underline decoration-sky-400">{t('disclaimer.fullModelName')}</span>{' '}
            {t('disclaimer.fullGridSuffix')}{' '}
            <strong>{t('disclaimer.fullNotCpcb')}</strong>.{' '}
            {t('disclaimer.fullEnd')}
          </p>
        )}
      </div>
    </aside>
  );
};
