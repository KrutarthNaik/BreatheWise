import React from 'react';
import { Shield, Wind, Activity, CheckCircle2 } from 'lucide-react';
import { AirQualityData } from '../../types/airQuality';
import { getAQIBand } from '../../utils/aqiBand';
import { Card } from '../common/Card';
import { useI18n } from '../../i18n/I18nContext';
import { getLocalizedPm25BandCopy } from '../../i18n/translations';

interface QuickRecommendationsProps {
  data: AirQualityData;
}

export const QuickRecommendations: React.FC<QuickRecommendationsProps> = ({ data }) => {
  const { language, t } = useI18n();
  const pm25 = typeof data.current?.pm2_5 === 'number' && Number.isFinite(data.current.pm2_5) ? data.current.pm2_5 : NaN;
  const band = getAQIBand(pm25);
  const localizedBand = getLocalizedPm25BandCopy(language, pm25, band);

  const cards = [
    {
      title: t('quick.maskTitle'),
      icon: Shield,
      rec: localizedBand.maskRecommendation,
      badge: pm25 > 90 ? t('quick.maskRequired') : t('quick.maskStandard'),
      badgeColor: pm25 > 90 ? 'bg-rose-100 text-rose-800 border-rose-200' : 'bg-emerald-100 text-emerald-800 border-emerald-200',
    },
    {
      title: t('quick.purifierTitle'),
      icon: Wind,
      rec: localizedBand.purifierRecommendation,
      badge: pm25 > 120 ? t('quick.purifierHigh') : t('quick.purifierAuto'),
      badgeColor: pm25 > 120 ? 'bg-purple-100 text-purple-800 border-purple-200' : 'bg-sky-100 text-sky-800 border-sky-200',
    },
    {
      title: t('quick.outdoorTitle'),
      icon: Activity,
      rec: localizedBand.outdoorRecommendation,
      badge: pm25 > 150 ? t('quick.outdoorStrict') : t('quick.outdoorModified'),
      badgeColor: pm25 > 150 ? 'bg-amber-100 text-amber-800 border-amber-200' : 'bg-teal-100 text-teal-800 border-teal-200',
    },
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {cards.map((item, idx) => {
        const Icon = item.icon;
        return (
          <Card key={idx} className="flex flex-col justify-between hover:shadow-md transition-shadow min-w-0">
            <div className="space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="w-9 h-9 rounded-xl bg-bw-accent-soft border border-teal-200/70 flex items-center justify-center text-bw-accent shrink-0">
                  <Icon className="w-4 h-4" />
                </div>
                <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border break-words ${item.badgeColor}`}>
                  {item.badge}
                </span>
              </div>
              <h4 className="text-sm font-bold text-bw-ink break-words">{item.title}</h4>
              <p className="text-xs text-bw-secondary leading-relaxed break-words">{item.rec}</p>
            </div>

            <div className="mt-4 pt-3 border-t border-bw-border/70 flex items-center gap-1.5 text-[11px] font-medium text-bw-accent">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span className="break-words">{t('quick.evidenceFooter')}</span>
            </div>
          </Card>
        );
      })}
    </div>
  );
};
