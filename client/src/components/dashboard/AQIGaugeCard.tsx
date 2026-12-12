import React, { useState } from 'react';
import {
  ShieldAlert,
  Clock,
  Database,
  RefreshCw,
  AlertTriangle,
  MapPin,
  Layers,
  WifiOff,
  Radio,
  Info,
} from 'lucide-react';
import { AirQualityData, AQIStandardId } from '../../types/airQuality';
import { getAQIBand } from '../../utils/aqiBand';
import {
  calculateIndianNAQIFromAirQuality,
  getEuropeanAQIBandInfo,
  getUSEPAAQIBandInfo,
  IndianPollutantId,
} from '../../utils/indianAqi';
import { getStoredAQIStandard, saveStoredAQIStandard } from '../../services/storage';
import { Card } from '../common/Card';
import { useI18n } from '../../i18n/I18nContext';
import {
  getLocalizedPm25BandCopy,
  translatePollutionCategory,
} from '../../i18n/translations';
import { getNextRovingIndex } from '../../utils/a11y';

interface AQIGaugeCardProps {
  data: AirQualityData;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  isOffline?: boolean;
  aqiStandard?: AQIStandardId;
  onAqiStandardChange?: (standard: AQIStandardId) => void;
}

const STANDARD_TABS: { id: AQIStandardId; label: string }[] = [
  { id: 'india_naqi', label: 'Indian NAQI (CPCB)' },
  { id: 'us_epa', label: 'US EPA AQI' },
  { id: 'eu_eaqi', label: 'European EAQI' },
];

const DISPLAY_POLLUTANT_IDS: IndianPollutantId[] = ['pm2_5', 'pm10', 'no2', 'o3', 'co', 'so2', 'nh3'];

export const AQIGaugeCard: React.FC<AQIGaugeCardProps> = ({
  data,
  onRefresh,
  isRefreshing = false,
  isOffline = false,
  aqiStandard,
  onAqiStandardChange,
}) => {
  const { language, t } = useI18n();
  const [localStandard, setLocalStandard] = useState<AQIStandardId>(() => getStoredAQIStandard());
  const selectedStandard = aqiStandard ?? localStandard;

  const pm25 = typeof data.current?.pm2_5 === 'number' && Number.isFinite(data.current.pm2_5) ? data.current.pm2_5 : null;
  const pm10 = typeof data.current?.pm10 === 'number' && Number.isFinite(data.current.pm10) ? data.current.pm10 : null;
  const band = getAQIBand(pm25 ?? NaN);
  const localizedBand = getLocalizedPm25BandCopy(language, pm25 ?? NaN, band);

  const naqi = calculateIndianNAQIFromAirQuality(data);
  const usBand = getUSEPAAQIBandInfo(data.current?.us_aqi);
  const euBand = getEuropeanAQIBandInfo(data.current?.european_aqi);

  const no2 = data.current?.nitrogen_dioxide;
  const o3 = data.current?.ozone;
  const so2 = data.current?.sulphur_dioxide;

  const latText = Number.isFinite(data.latitude) ? data.latitude.toFixed(3) : 'N/A';
  const lonText = Number.isFinite(data.longitude) ? data.longitude.toFixed(3) : 'N/A';

  const formatAgeLabel = (minutes?: number): string => {
    if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes < 1) {
      return t('aqi.ageJustNow');
    }
    if (minutes < 60) return t('aqi.ageMinutes', { count: minutes });
    const hours = Math.round(minutes / 60);
    return t('aqi.ageHours', { count: hours });
  };
  const ageLabel = formatAgeLabel(data.cacheAgeMinutes);

  const handleSelectStandard = (standard: AQIStandardId) => {
    setLocalStandard(standard);
    saveStoredAQIStandard(standard);
    onAqiStandardChange?.(standard);
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    const nextIdx = getNextRovingIndex(e.key, currentIndex, STANDARD_TABS.length);
    if (nextIdx === null) return;
    e.preventDefault();
    const nextTab = STANDARD_TABS[nextIdx];
    handleSelectStandard(nextTab.id);
    if (typeof document !== 'undefined') {
      document.getElementById(`aqi-tab-${nextTab.id}`)?.focus();
    }
  };

  const officialReason = data.officialStation?.unavailableReason || t('aqi.cpcbUnavailableReason');

  const modelSourceLabel = data.isFallback ? t('aqi.sourceSim') : t('aqi.sourceModeled');

  const scaleTiers = [
    { key: 'good', label: '0–50', color: '#15803d', active: pm25 !== null && pm25 <= 30 },
    { key: 'satisfactory', label: '51–100', color: '#65a30d', active: pm25 !== null && pm25 > 30 && pm25 <= 60 },
    { key: 'moderate', label: '101–200', color: '#d97706', active: pm25 !== null && pm25 > 60 && pm25 <= 90 },
    { key: 'poor', label: '201–300', color: '#ea580c', active: pm25 !== null && pm25 > 90 && pm25 <= 120 },
    { key: 'very_poor', label: '301–400', color: '#dc2626', active: pm25 !== null && pm25 > 120 && pm25 <= 250 },
    { key: 'severe', label: '401+', color: '#881337', active: pm25 !== null && pm25 > 250 },
  ];

  return (
    <Card className="relative overflow-hidden space-y-5 bw-tabular">
      {/* Fallback / Demo Data Notice if Active */}
      {data.isFallback && (
        <div
          role="status"
          className="p-3 bg-amber-500/10 border border-amber-300 rounded-xl text-amber-950 text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5 min-w-0">
              <strong className="font-bold text-amber-900 block break-words">
                {t('aqi.simTitle')}
              </strong>
              <p className="leading-relaxed text-[11px] text-amber-900/90 break-words">
                {t('aqi.simBodyPrefix')} <strong>{t('aqi.simBodyEmphasis')}</strong>.
              </p>
            </div>
          </div>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing || isOffline}
              className="shrink-0 px-3 py-1.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100/70 text-amber-900 font-bold text-xs flex items-center gap-1.5 transition-all shadow-sm disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
            >
              <RefreshCw className={`w-3 h-3 text-amber-700 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{isOffline ? t('aqi.offlineLiveUnavailable') : t('aqi.switchToLive')}</span>
            </button>
          )}
        </div>
      )}

      {/* Explicit Cached / Expired / Offline Data Banner (never present as live) */}
      {!data.isFallback && (data.isStale || isOffline || data.isCached) && (
        <div
          role="status"
          className={`p-3 rounded-xl text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border ${
            data.isStale
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-sky-50/90 border-sky-200 text-sky-950'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            {isOffline ? (
              <WifiOff className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            ) : (
              <Clock className={`w-4 h-4 shrink-0 mt-0.5 ${data.isStale ? 'text-amber-600' : 'text-sky-600'}`} />
            )}
            <div className="space-y-0.5 min-w-0">
              <strong className="font-bold block break-words">
                {data.isStale ? t('aqi.expiredCacheTitle') : t('aqi.cachedTitle')}
              </strong>
              <p className="leading-relaxed text-[11px] opacity-90 break-words">
                {t('aqi.lastRetrieved')} <strong>{data.retrievalTimestamp}</strong> ({ageLabel})
                {isOffline ? ` ${t('aqi.viewingOfflineSnapshot')}` : ''}.{' '}
                {data.isStale ? t('aqi.staleDetail') : t('aqi.cachedDetail')}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Top Banner with Location, Coordinates and Cache/Refresh */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-bw-border/70 pb-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl font-bold text-bw-ink tracking-tight break-words">{data.city}</h2>
            <span className="text-xs text-bw-secondary font-medium">({data.stateCountry})</span>
            <span className="text-[11px] font-mono text-bw-subtle flex items-center gap-1 bg-bw-muted border border-bw-border px-2 py-0.5 rounded-md">
              <MapPin className="w-3 h-3 text-bw-accent" />
              {latText}°, {lonText}°
            </span>
          </div>
          <p className="text-xs text-bw-subtle mt-0.5 break-words">
            {t('aqi.cardSubtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          {!data.isFallback && data.isStale ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-300">
              <Clock className="w-3 h-3 text-amber-600" />
              {t('aqi.expiredCacheBadge', { age: ageLabel })}
            </span>
          ) : !data.isFallback && (data.isCached || isOffline) ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200">
              <Clock className="w-3 h-3 text-sky-500" />
              {t('aqi.cachedBadge', { age: ageLabel })}
            </span>
          ) : null}

          <span
            role="status"
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${band.badgeBg} ${band.badgeBorder} ${band.textColor}`}
          >
            <span className="w-2 h-2 rounded-full animate-pulse shrink-0" style={{ backgroundColor: band.color }} aria-hidden="true" />
            <span>
              {pm25 !== null
                ? `${t('aqi.smogTierBadge', { category: localizedBand.categoryLabel })} (${localizedBand.rangeText})`
                : t('aqi.dataUnavailable')}
            </span>
          </span>

          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing || isOffline}
              aria-label={isOffline ? t('aqi.refreshOfflineAria') : t('aqi.refreshLiveAria')}
              className="inline-flex items-center justify-center min-h-[34px] min-w-[34px] p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-sky-600 hover:border-sky-300 hover:bg-sky-50 transition-all disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              title={isOffline ? t('aqi.refreshOfflineAria') : t('aqi.refreshLiveTitle')}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-sky-600' : ''}`} />
            </button>
          )}
        </div>
      </div>

      {/* Primary Pollutants: PM2.5 & PM10 in micrograms per cubic metre */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 items-stretch">
        {/* Left: PM2.5 Hero Display */}
        <div className="flex items-center gap-3.5 sm:gap-5 p-4 rounded-2xl bg-bw-muted border border-bw-border min-w-0">
          <div
            className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl flex flex-col items-center justify-center text-white shrink-0 shadow-sm"
            style={{ backgroundColor: band.color }}
          >
            <span className="text-xl sm:text-2xl font-black tracking-tight">{pm25 !== null ? pm25 : 'N/A'}</span>
            <span className="text-[10px] font-semibold tracking-wider opacity-95">µg/m³</span>
          </div>
          <div className="space-y-1 min-w-0 flex-1">
            <span className="text-xs font-bold uppercase tracking-wider text-bw-subtle block">
              {t('aqi.pm25Heading')} • {localizedBand.categoryLabel}
            </span>
            <p className="text-sm font-semibold text-bw-ink leading-snug break-words">{localizedBand.summary}</p>
            <p className="text-xs text-bw-secondary break-words">
              {t('aqi.whoGuideline')} <strong className="text-bw-ink">15 µg/m³</strong>
              {pm25 !== null && (
                <>
                  {' '}
                  ({t('aqi.currentMultiple')} <strong className="text-bw-ink">{(pm25 / 15).toFixed(1)}×</strong> {t('aqi.guidelineWord')})
                </>
              )}
            </p>
          </div>
        </div>

        {/* Right: PM10 Coarse Particulate */}
        <div className="flex items-center gap-3.5 sm:gap-5 p-4 rounded-2xl bg-bw-muted border border-bw-border min-w-0">
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl flex flex-col items-center justify-center bg-slate-700 text-white shrink-0 shadow-sm">
            <span className="text-xl sm:text-2xl font-black tracking-tight">{pm10 !== null ? pm10 : 'N/A'}</span>
            <span className="text-[10px] font-semibold tracking-wider opacity-95">µg/m³</span>
          </div>
          <div className="space-y-1 min-w-0 flex-1">
            <span className="text-xs font-bold uppercase tracking-wider text-bw-subtle block">
              {t('aqi.pm10Heading')}
            </span>
            <p className="text-sm font-semibold text-bw-ink leading-snug break-words">
              {t('aqi.pm10Desc')}
            </p>
            <p className="text-xs text-bw-secondary break-words">
              {t('aqi.whoGuideline')} <strong className="text-bw-ink">45 µg/m³</strong>
              {pm10 !== null ? (
                <>
                  {' '}
                  ({t('aqi.currentMultiple')} <strong className="text-bw-ink">{(pm10 / 45).toFixed(1)}×</strong> {t('aqi.guidelineWord')})
                </>
              ) : (
                ` ${t('aqi.readingUnavailable')}`
              )}
            </p>
          </div>
        </div>
      </div>

      {/* 6-Tier Visual AQI Scale Indicator (PM2.5 Indian NAQI Cutpoints) */}
      <div aria-hidden="true" className="space-y-1.5 px-1">
        <div className="grid grid-cols-6 gap-1.5 items-center">
          {scaleTiers.map((tier) => (
            <div
              key={tier.key}
              className={`rounded-full transition-all ${
                tier.active ? 'h-2.5 ring-2 ring-bw-ink/80 ring-offset-1 opacity-100' : 'h-1.5 opacity-80'
              }`}
              style={{ backgroundColor: tier.color }}
            />
          ))}
        </div>
        <div className="grid grid-cols-6 gap-1.5 text-[10px] font-mono text-bw-subtle">
          {scaleTiers.map((tier) => (
            <span
              key={tier.key}
              className={`truncate ${tier.active ? 'font-bold text-bw-ink' : ''}`}
            >
              {tier.label}
            </span>
          ))}
        </div>
      </div>

      {/* Secondary Pollutants & Standard Indexes */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3 text-xs">
        <div className="p-3 rounded-xl bg-bw-muted border border-bw-border space-y-1 min-w-0">
          <span className="text-[10px] font-bold text-bw-subtle uppercase tracking-wider block break-words">
            {t('aqi.no2Label')}
          </span>
          <span className="text-base font-bold text-bw-ink block truncate">
            {no2 !== null && no2 !== undefined ? `${no2} µg/m³` : 'N/A'}
          </span>
          <span className="text-[10px] text-bw-secondary block break-words">{t('aqi.no2Desc')}</span>
        </div>

        <div className="p-3 rounded-xl bg-bw-muted border border-bw-border space-y-1 min-w-0">
          <span className="text-[10px] font-bold text-bw-subtle uppercase tracking-wider block break-words">
            {t('aqi.o3Label')}
          </span>
          <span className="text-base font-bold text-bw-ink block truncate">
            {o3 !== null && o3 !== undefined ? `${o3} µg/m³` : 'N/A'}
          </span>
          <span className="text-[10px] text-bw-secondary block break-words">{t('aqi.o3Desc')}</span>
        </div>

        <div className="p-3 rounded-xl bg-bw-muted border border-bw-border space-y-1 min-w-0">
          <span className="text-[10px] font-bold text-bw-subtle uppercase tracking-wider block break-words">
            {t('aqi.so2Label')}
          </span>
          <span className="text-base font-bold text-bw-ink block truncate">
            {so2 !== null && so2 !== undefined ? `${so2} µg/m³` : 'N/A'}
          </span>
          <span className="text-[10px] text-bw-secondary block break-words">{t('aqi.so2Desc')}</span>
        </div>

        <div className="p-3 rounded-xl bg-bw-accent-soft border border-teal-200/80 space-y-1 min-w-0">
          <span className="text-[10px] font-bold text-bw-accent-strong uppercase tracking-wider block break-words">
            {t('aqi.naqiModeledLabel')}
          </span>
          <span className="text-base font-bold text-teal-950 block break-words">
            {naqi.available && naqi.aqi !== null && naqi.category
              ? `${naqi.aqi} (${translatePollutionCategory(language, naqi.category)})`
              : t('aqi.unavailable')}
          </span>
          <span className="text-[10px] text-bw-accent block">{t('aqi.naqiSub')}</span>
        </div>

        <div className="p-3 rounded-xl bg-sky-50/60 border border-sky-100 space-y-1 min-w-0">
          <span className="text-[10px] font-bold text-sky-700 uppercase tracking-wider block break-words">
            {t('aqi.eaqiLabel')}
          </span>
          <span className="text-base font-bold text-sky-950 block break-words">
            {data.current?.european_aqi ?? 'N/A'}
            {euBand ? ` (${translatePollutionCategory(language, euBand.category)})` : ''}
          </span>
          <span className="text-[10px] text-sky-700 block">{t('aqi.eaqiSub')}</span>
        </div>

        <div className="p-3 rounded-xl bg-indigo-50/60 border border-indigo-100 space-y-1 min-w-0">
          <span className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider block break-words">
            {t('aqi.usAqiLabel')}
          </span>
          <span className="text-base font-bold text-indigo-950 block break-words">
            {data.current?.us_aqi ?? 'N/A'}
            {usBand ? ` (${translatePollutionCategory(language, usBand.category)})` : ''}
          </span>
          <span className="text-[10px] text-indigo-700 block">{t('aqi.usAqiSub')}</span>
        </div>
      </div>

      {/* Accessible AQI Standard Selector & Active Standard Breakdown */}
      <div className="rounded-2xl border border-bw-border bg-bw-muted/70 p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0">
            <span className="text-xs font-bold text-bw-ink block">{t('aqi.comparisonTitle')}</span>
            <span className="text-[11px] text-bw-subtle break-words">
              {t('aqi.comparisonDesc')}
            </span>
          </div>

          <div
            role="tablist"
            aria-label={t('aqi.selectorAria')}
            className="flex flex-wrap sm:inline-flex items-center gap-1 bg-bw-surface/70 border border-bw-border p-1 rounded-[12px] w-full sm:w-auto shrink-0"
          >
            {STANDARD_TABS.map((tab, idx) => {
              const isSelected = selectedStandard === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`aqi-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={`aqi-panel-${tab.id}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => handleSelectStandard(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`flex-1 sm:flex-initial min-h-[34px] px-3 py-1.5 rounded-[9px] text-[11px] font-semibold transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bw-accent ${
                    isSelected
                      ? 'bg-bw-accent text-white shadow-sm font-bold'
                      : 'text-bw-secondary hover:text-bw-ink hover:bg-bw-muted/60'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tab Panel */}
        {selectedStandard === 'india_naqi' && (
          <div
            id="aqi-panel-india_naqi"
            role="tabpanel"
            aria-labelledby="aqi-tab-india_naqi"
            className="space-y-3 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5 bg-white p-3 rounded-xl border border-slate-200/70">
              {naqi.available && naqi.aqi !== null && naqi.categoryInfo ? (
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div
                    className="w-12 h-12 rounded-xl flex flex-col items-center justify-center font-black shadow-sm shrink-0"
                    style={{
                      backgroundColor: naqi.categoryInfo.color,
                      color: naqi.categoryInfo.swatchTextColor,
                    }}
                  >
                    <span className="text-base leading-none">{naqi.aqi}</span>
                    <span className="text-[9px] uppercase opacity-90 mt-0.5">NAQI</span>
                  </div>
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${naqi.categoryInfo.badgeBg} ${naqi.categoryInfo.badgeBorder} ${naqi.categoryInfo.textColor}`}
                      >
                        {translatePollutionCategory(language, naqi.categoryInfo.category)} ({naqi.categoryInfo.rangeLabel})
                      </span>
                      {naqi.prominentPollutant && (
                        <span className="text-[11px] font-semibold text-slate-700">
                          {t('aqi.prominentPollutant')} <strong>{naqi.prominentPollutant.label}</strong>
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed break-words">
                      {naqi.categoryInfo.advisory}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2 text-amber-900 min-w-0 flex-1">
                  <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <strong className="block text-xs">{t('aqi.naqiUnavailableTitle')}</strong>
                    <p className="text-[11px] text-amber-800 mt-0.5 break-words">
                      {naqi.unavailableReason || t('aqi.naqiUnavailableFallback')}
                    </p>
                  </div>
                </div>
              )}

              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-900 border border-amber-200 max-w-full break-words">
                {modelSourceLabel}
              </span>
            </div>

            {naqi.available && (
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                {DISPLAY_POLLUTANT_IDS.map((id) => {
                  const sub = naqi.subIndices[id];
                  return (
                    <div
                      key={id}
                      className="p-2 rounded-lg bg-white border border-slate-200/70 text-[11px] min-w-0"
                      title={sub.excludedReason || `${sub.validSamples} valid hourly samples`}
                    >
                      <div className="flex items-center justify-between text-slate-500 font-semibold">
                        <span>{sub.label}</span>
                        <span className="text-[10px] font-mono">{sub.averagingPeriod}</span>
                      </div>
                      <div className="font-bold text-slate-900 mt-0.5">
                        {sub.subIndex !== null ? t('aqi.subIndexLabel', { val: sub.subIndex }) : 'N/A'}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">
                        {sub.averageConcentration !== null
                          ? `${sub.averageConcentration} ${sub.unit.replace('μ', 'µ')}`
                          : t('aqi.hrsLabel', { valid: sub.validSamples, req: sub.requiredMinSamples })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="p-2.5 rounded-lg bg-white border border-slate-200/80 text-[11px] text-slate-600 flex items-start gap-2">
              <Radio className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
              <span className="min-w-0 break-words">
                <strong className="text-slate-800">{t('aqi.cpcbStatusTitle')}</strong>{' '}
                {t('aqi.unavailable')} — {officialReason}
              </span>
            </div>
          </div>
        )}

        {selectedStandard === 'us_epa' && (
          <div
            id="aqi-panel-us_epa"
            role="tabpanel"
            aria-labelledby="aqi-tab-us_epa"
            className="bg-white p-3 rounded-xl border border-slate-200/70 flex flex-wrap items-center justify-between gap-3 text-xs"
          >
            {usBand && data.current?.us_aqi !== null && data.current?.us_aqi !== undefined ? (
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div
                  className="w-12 h-12 rounded-xl flex flex-col items-center justify-center font-black shadow-sm shrink-0"
                  style={{ backgroundColor: usBand.color, color: usBand.swatchTextColor }}
                >
                  <span className="text-base leading-none">{data.current.us_aqi}</span>
                  <span className="text-[9px] uppercase opacity-90 mt-0.5">US AQI</span>
                </div>
                <div className="space-y-0.5 min-w-0 flex-1">
                  <span
                    className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold border ${usBand.badgeBg} ${usBand.badgeBorder} ${usBand.textColor}`}
                  >
                    {translatePollutionCategory(language, usBand.category)}
                  </span>
                  <p className="text-[11px] text-slate-600 break-words">{usBand.summary}</p>
                </div>
              </div>
            ) : (
              <span className="text-slate-600">{t('aqi.usUnavailable')}</span>
            )}
            <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200 max-w-full break-words">
              {modelSourceLabel}
            </span>
          </div>
        )}

        {selectedStandard === 'eu_eaqi' && (
          <div
            id="aqi-panel-eu_eaqi"
            role="tabpanel"
            aria-labelledby="aqi-tab-eu_eaqi"
            className="bg-white p-3 rounded-xl border border-slate-200/70 flex flex-wrap items-center justify-between gap-3 text-xs"
          >
            {euBand && data.current?.european_aqi !== null && data.current?.european_aqi !== undefined ? (
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div
                  className="w-12 h-12 rounded-xl flex flex-col items-center justify-center font-black shadow-sm shrink-0"
                  style={{ backgroundColor: euBand.color, color: euBand.swatchTextColor }}
                >
                  <span className="text-base leading-none">{data.current.european_aqi}</span>
                  <span className="text-[9px] uppercase opacity-90 mt-0.5">EAQI</span>
                </div>
                <div className="space-y-0.5 min-w-0 flex-1">
                  <span
                    className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold border ${euBand.badgeBg} ${euBand.badgeBorder} ${euBand.textColor}`}
                  >
                    {translatePollutionCategory(language, euBand.category)}
                  </span>
                  <p className="text-[11px] text-slate-600 break-words">{euBand.summary}</p>
                </div>
              </div>
            ) : (
              <span className="text-slate-600">{t('aqi.euUnavailable')}</span>
            )}
            <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-sky-50 text-sky-800 border border-sky-200 max-w-full break-words">
              {modelSourceLabel}
            </span>
          </div>
        )}
      </div>

      {/* Mandatory Data Attribution, Resolution & Limitations */}
      <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[11px] text-slate-500">
        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
          <Database className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span>
            {t('aqi.providerPrefix')} <strong className="text-slate-700 font-medium">{data.source}</strong>
          </span>
          <span className="inline-flex items-center gap-1 text-slate-400">
            <Layers className="w-3 h-3" />
            {data.gridResolution}
          </span>
        </div>
        <div className="flex items-center gap-1 text-slate-400 shrink-0">
          <Clock className="w-3.5 h-3.5" />
          <span>{t('aqi.retrievedPrefix')} {data.retrievalTimestamp}</span>
        </div>
      </div>

      <div className="text-[11px] bg-slate-50 border border-slate-200/70 rounded-xl p-2.5 text-slate-600 flex items-start gap-2">
        <ShieldAlert className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
        <span className="leading-relaxed break-words">
          <strong className="text-slate-800">{t('aqi.attributionTitle')}</strong> {data.dataSourceNotice} {t('aqi.attributionTail')}
        </span>
      </div>
    </Card>
  );
};
