import React, { useState } from 'react';
import { TrendingUp, Info } from 'lucide-react';
import { AirQualityHourly } from '../../types/airQuality';
import { getAQIBand } from '../../utils/aqiBand';
import { Card } from '../common/Card';
import { useI18n } from '../../i18n/I18nContext';

interface HourlyAQIChartProps {
  hourly: AirQualityHourly;
}

type PollutantView = 'pm2_5' | 'pm10' | 'nitrogen_dioxide' | 'ozone';

export const HourlyAQIChart: React.FC<HourlyAQIChartProps> = ({ hourly }) => {
  const { t } = useI18n();
  const [selectedPollutant, setSelectedPollutant] = useState<PollutantView>('pm2_5');
  const [activeHourIndex, setActiveHourIndex] = useState<number | null>(null);

  const times = hourly?.time || [];
  const rawValues = (hourly?.[selectedPollutant] || []) as (number | null)[];
  const values: (number | null)[] = rawValues.map((v) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null
  );
  const validValues = values.filter((v): v is number => v !== null);
  const maxVal = Math.max(...validValues, 30);

  const pollutantLabels: Record<PollutantView, { label: string; shortLabel: string; unit: string; desc: string }> = {
    pm2_5: {
      label: t('chart.pm25Label'),
      shortLabel: 'PM2.5',
      unit: 'µg/m³',
      desc: t('chart.pm25Desc'),
    },
    pm10: {
      label: t('chart.pm10Label'),
      shortLabel: 'PM10',
      unit: 'µg/m³',
      desc: t('chart.pm10Desc'),
    },
    nitrogen_dioxide: {
      label: t('chart.no2Label'),
      shortLabel: 'NO₂',
      unit: 'µg/m³',
      desc: t('chart.no2Desc'),
    },
    ozone: {
      label: t('chart.o3Label'),
      shortLabel: 'O₃',
      unit: 'µg/m³',
      desc: t('chart.o3Desc'),
    },
  };

  const currentMeta = pollutantLabels[selectedPollutant];

  const inspectedIndex =
    activeHourIndex !== null && activeHourIndex >= 0 && activeHourIndex < values.length
      ? activeHourIndex
      : 0;
  const inspectedTimeLabel =
    values.length > 0
      ? times[inspectedIndex]
        ? times[inspectedIndex].slice(11, 16) || `${inspectedIndex}:00`
        : `${inspectedIndex}:00`
      : null;
  const inspectedValue = values.length > 0 ? values[inspectedIndex] : null;

  const whoThreshold =
    selectedPollutant === 'pm2_5' ? 15 : selectedPollutant === 'pm10' ? 45 : null;
  const whoBottomPercent =
    whoThreshold !== null && maxVal > 0 ? Math.min(Math.round((whoThreshold / maxVal) * 100), 96) : null;

  return (
    <Card className="space-y-4 bw-tabular">
      {/* Chart Header & Pollutant Selector Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-bw-border/70 pb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-bw-accent shrink-0" />
            <h3 className="text-base font-bold text-bw-ink break-words">{t('chart.title')}</h3>
          </div>
          <p className="text-xs text-bw-subtle mt-0.5 break-words">{currentMeta.desc}</p>
        </div>

        {/* Pollutant Selector Pills */}
        <div
          className="flex flex-wrap items-center gap-1 bg-bw-muted border border-bw-border p-1 rounded-[14px] self-start md:self-auto text-xs w-full sm:w-auto"
          role="group"
          aria-label={t('chart.selectorAria')}
        >
          {(['pm2_5', 'pm10', 'nitrogen_dioxide', 'ozone'] as PollutantView[]).map((key) => {
            const isSelected = selectedPollutant === key;
            return (
              <button
                type="button"
                key={key}
                aria-pressed={isSelected}
                onClick={() => {
                  setSelectedPollutant(key);
                  setActiveHourIndex(null);
                }}
                className={`flex-1 sm:flex-initial min-h-[34px] px-3 py-1 rounded-[10px] font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bw-accent ${
                  isSelected
                    ? 'bg-bw-surface text-bw-accent shadow-sm border border-bw-border font-bold'
                    : 'text-bw-secondary hover:text-bw-ink'
                }`}
              >
                {pollutantLabels[key].shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Hourly Bar Visualizer or Empty State */}
      {validValues.length === 0 ? (
        <div className="py-10 px-4 text-center rounded-xl bg-bw-muted border border-bw-border text-xs text-bw-subtle">
          {t('chart.empty', { pollutant: currentMeta.label })}
        </div>
      ) : (
        <div className="space-y-2.5">
          {/* Accessible Readout Bar + WHO Reference Tag */}
          <div
            aria-live="polite"
            className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-bw-muted border border-bw-border text-xs"
          >
            <span className="text-bw-secondary">
              {activeHourIndex !== null ? t('chart.selectedHour') : t('chart.currentHour')} ({inspectedTimeLabel}):{' '}
              <strong className="text-bw-ink">
                {inspectedValue !== null ? `${inspectedValue} ${currentMeta.unit}` : t('aqi.unavailable')}
              </strong>
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              {whoThreshold !== null && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-bw-accent-soft text-bw-accent-strong border border-teal-200/80">
                  WHO 24h Ref: {whoThreshold} {currentMeta.unit}
                </span>
              )}
              <span className="text-[11px] text-bw-subtle">
                {t('chart.inspectHint')}
              </span>
            </div>
          </div>

          <div className="w-full overflow-x-auto pb-1">
            <div className="relative flex items-stretch gap-2 min-w-[540px] sm:min-w-0 pt-2">
              {/* Y-Axis Scale Ticks */}
              <div
                aria-hidden="true"
                className="flex flex-col justify-between items-end pr-1.5 pb-6 text-[10px] font-mono text-bw-subtle shrink-0 select-none"
              >
                <span>{Math.round(maxVal)}</span>
                <span>{Math.round(maxVal / 2)}</span>
                <span>0</span>
              </div>

              <div className="relative flex-1 flex items-end gap-1 sm:gap-1.5 h-44 px-1">
                {whoBottomPercent !== null && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-bw-accent/70 z-10"
                    style={{ bottom: `calc(${whoBottomPercent}% * 0.82 + 22px)` }}
                  />
                )}
                {values.map((val, idx) => {
                  const timeLabel = times[idx] ? times[idx].slice(11, 16) || `${idx}:00` : `${idx}:00`;
                  const isMissing = val === null;
                  const band = getAQIBand(val === null ? 0 : selectedPollutant === 'pm10' ? val / 1.6 : val);
                  const heightPercent = isMissing ? 8 : Math.min(Math.round((val / maxVal) * 100), 100);
                  const isInspected = inspectedIndex === idx && activeHourIndex !== null;

                  return (
                    <button
                      key={idx}
                      type="button"
                      onMouseEnter={() => setActiveHourIndex(idx)}
                      onFocus={() => setActiveHourIndex(idx)}
                      onClick={() => setActiveHourIndex(idx)}
                      aria-label={`${timeLabel} ${currentMeta.shortLabel}: ${isMissing ? 'Unavailable' : `${val} ${currentMeta.unit}`}`}
                      className={`flex-1 min-w-[20px] h-full flex flex-col justify-end items-center group rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bw-accent ${
                        isInspected ? 'bg-bw-accent-soft/60' : ''
                      }`}
                    >
                      <div className="w-full flex-1 flex items-end">
                        <div
                          className={`w-full rounded-t-md transition-all group-hover:brightness-110 shadow-sm ${
                            isMissing ? 'border border-dashed border-slate-300' : ''
                          } ${isInspected ? 'ring-2 ring-bw-accent ring-offset-1' : ''}`}
                          style={{
                            height: `${Math.max(heightPercent, 6)}%`,
                            backgroundColor: isMissing
                              ? '#e2e8f0'
                              : selectedPollutant === 'pm2_5'
                              ? band.color
                              : selectedPollutant === 'pm10'
                              ? '#475569'
                              : selectedPollutant === 'nitrogen_dioxide'
                              ? '#b45309'
                              : '#0f766e',
                          }}
                        />
                      </div>

                      <span className="text-[10px] text-bw-subtle mt-1.5 font-mono leading-none group-hover:text-bw-ink group-hover:font-semibold">
                        {idx % 3 === 0 ? timeLabel : '·'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Diurnal Atmospheric Science Note */}
      <div className="p-3.5 bg-bw-accent-soft/80 border border-teal-200/70 rounded-xl text-xs text-bw-accent-strong flex items-start gap-2.5 leading-relaxed">
        <Info className="w-4 h-4 text-bw-accent shrink-0 mt-0.5" />
        <p className="min-w-0 break-words text-bw-secondary">
          <strong className="font-semibold text-bw-ink">{t('chart.scienceTitle')}</strong> {t('chart.scienceBody')}
        </p>
      </div>
    </Card>
  );
};
