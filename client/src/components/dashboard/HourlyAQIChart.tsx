import React, { useState } from 'react';
import { TrendingUp, Info } from 'lucide-react';
import { AirQualityHourly } from '../../types/airQuality';
import { getAQIBand } from '../../utils/aqiBand';
import { Card } from '../common/Card';

interface HourlyAQIChartProps {
  hourly: AirQualityHourly;
}

type PollutantView = 'pm2_5' | 'pm10' | 'nitrogen_dioxide' | 'ozone';

export const HourlyAQIChart: React.FC<HourlyAQIChartProps> = ({ hourly }) => {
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
      label: 'PM2.5 Fine Particles',
      shortLabel: 'PM2.5',
      unit: 'µg/m³',
      desc: 'Inhalable particulate (<2.5 µm) penetrating deep lung tissue & bloodstream',
    },
    pm10: {
      label: 'PM10 Coarse Particles',
      shortLabel: 'PM10',
      unit: 'µg/m³',
      desc: 'Respirable dust, road fly-ash, and mechanical debris (<10 µm)',
    },
    nitrogen_dioxide: {
      label: 'NO₂ (Nitrogen Dioxide)',
      shortLabel: 'NO₂',
      unit: 'µg/m³',
      desc: 'Traffic tailpipe emissions and combustion gases',
    },
    ozone: {
      label: 'O₃ (Ground-Level Ozone)',
      shortLabel: 'O₃',
      unit: 'µg/m³',
      desc: 'Photochemical smog formed by sunlight reacting with hydrocarbons',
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

  return (
    <Card className="space-y-4">
      {/* Chart Header & Pollutant Selector Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-sky-600 shrink-0" />
            <h3 className="text-base font-bold text-slate-900">Next 24-Hour Forecast &amp; Diurnal Trend</h3>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">{currentMeta.desc}</p>
        </div>

        {/* Pollutant Selector Pills */}
        <div
          className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl self-start md:self-auto text-xs w-full sm:w-auto"
          role="group"
          aria-label="Hourly chart pollutant selector"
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
                className={`flex-1 sm:flex-initial min-h-[34px] px-2.5 py-1 rounded-lg font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                  isSelected
                    ? 'bg-white text-sky-900 shadow-sm border border-slate-200/70 font-bold'
                    : 'text-slate-600 hover:text-slate-900'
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
        <div className="py-10 px-4 text-center rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-500">
          Hourly forecast data is unavailable for {currentMeta.label}. Try selecting another pollutant tab or refreshing live data.
        </div>
      ) : (
        <div className="space-y-2">
          {/* Accessible Readout Bar (replaces clipped absolute hover tooltips) */}
          <div
            aria-live="polite"
            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/70 text-xs"
          >
            <span className="text-slate-600">
              {activeHourIndex !== null ? 'Selected hour' : 'Current hour'} ({inspectedTimeLabel}):{' '}
              <strong className="text-slate-900">
                {inspectedValue !== null ? `${inspectedValue} ${currentMeta.unit}` : 'Unavailable'}
              </strong>
            </span>
            <span className="text-[11px] text-slate-400">
              Hover, tap, or focus any bar to inspect hourly values
            </span>
          </div>

          <div className="w-full overflow-x-auto pb-1">
            <div className="flex items-end gap-1 sm:gap-1.5 h-40 min-w-[540px] sm:min-w-0 pt-2 px-1">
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
                    className={`flex-1 min-w-[20px] h-full flex flex-col justify-end items-center group rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                      isInspected ? 'bg-sky-50/70' : ''
                    }`}
                  >
                    <div className="w-full flex-1 flex items-end">
                      <div
                        className={`w-full rounded-t-md transition-all group-hover:brightness-110 shadow-sm ${
                          isMissing ? 'border border-dashed border-slate-300' : ''
                        } ${isInspected ? 'ring-2 ring-sky-500 ring-offset-1' : ''}`}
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
                            : '#0369a1',
                        }}
                      />
                    </div>

                    <span className="text-[10px] text-slate-500 mt-1.5 font-mono leading-none group-hover:text-slate-900 group-hover:font-semibold">
                      {idx % 3 === 0 ? timeLabel : '·'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Diurnal Atmospheric Science Note */}
      <div className="p-3 bg-sky-50/70 border border-sky-100 rounded-xl text-xs text-sky-950 flex items-start gap-2.5 leading-relaxed">
        <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
        <p>
          <strong className="font-semibold">Diurnal Inversion Dynamics:</strong> Ground radiative cooling during winter nights forms a low thermal inversion lid, concentrating vehicle and biomass smoke near breathing height. Solar insolation between <strong>12:00 PM and 3:30 PM</strong> warms the surface and expands the vertical boundary layer, offering a relatively lower particulate concentration window of the day.
        </p>
      </div>
    </Card>
  );
};
