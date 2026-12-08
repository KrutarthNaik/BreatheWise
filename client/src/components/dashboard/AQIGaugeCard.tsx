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

function formatAgeLabel(minutes?: number): string {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes < 1) {
    return 'just now';
  }
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  return `${hours}h ago`;
}

export const AQIGaugeCard: React.FC<AQIGaugeCardProps> = ({
  data,
  onRefresh,
  isRefreshing = false,
  isOffline = false,
  aqiStandard,
  onAqiStandardChange,
}) => {
  const [localStandard, setLocalStandard] = useState<AQIStandardId>(() => getStoredAQIStandard());
  const selectedStandard = aqiStandard ?? localStandard;

  const pm25 = typeof data.current?.pm2_5 === 'number' && Number.isFinite(data.current.pm2_5) ? data.current.pm2_5 : null;
  const pm10 = typeof data.current?.pm10 === 'number' && Number.isFinite(data.current.pm10) ? data.current.pm10 : null;
  const band = getAQIBand(pm25 ?? NaN);

  const naqi = calculateIndianNAQIFromAirQuality(data);
  const usBand = getUSEPAAQIBandInfo(data.current?.us_aqi);
  const euBand = getEuropeanAQIBandInfo(data.current?.european_aqi);

  const no2 = data.current?.nitrogen_dioxide;
  const o3 = data.current?.ozone;
  const so2 = data.current?.sulphur_dioxide;

  const latText = Number.isFinite(data.latitude) ? data.latitude.toFixed(3) : 'N/A';
  const lonText = Number.isFinite(data.longitude) ? data.longitude.toFixed(3) : 'N/A';
  const ageLabel = formatAgeLabel(data.cacheAgeMinutes);

  const handleSelectStandard = (standard: AQIStandardId) => {
    setLocalStandard(standard);
    saveStoredAQIStandard(standard);
    onAqiStandardChange?.(standard);
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const delta = e.key === 'ArrowRight' ? 1 : -1;
      const nextIdx = (currentIndex + delta + STANDARD_TABS.length) % STANDARD_TABS.length;
      const nextTab = STANDARD_TABS[nextIdx];
      handleSelectStandard(nextTab.id);
      const el = document.getElementById(`aqi-tab-${nextTab.id}`);
      el?.focus();
    }
  };

  const officialReason =
    data.officialStation?.unavailableReason ||
    'No authorized public CPCB station API feed is configured (restricted scraping and paid keys are disabled).';

  const modelSourceLabel = data.isFallback
    ? 'Simulated Demo Estimate (Not Official CPCB Sensor)'
    : 'Modeled Estimate (Open-Meteo CAMS & GFS — Not Official CPCB Sensor)';

  return (
    <Card className="relative overflow-hidden border-slate-200/90 space-y-5">
      {/* Fallback / Demo Data Notice if Active */}
      {data.isFallback && (
        <div className="p-3 bg-amber-500/10 border border-amber-300 rounded-xl text-amber-950 text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <strong className="font-bold text-amber-900 block">
                SIMULATED SEVERE-WINTER-SMOG DEMO SCENARIO ACTIVE
              </strong>
              <p className="leading-relaxed text-[11px] text-amber-900/90">
                This simulated severe winter smog scenario (PM2.5: 225 μg/m³, Severe Tier) demonstrates BreatheWise advisories and routine adjustments. These are <strong>simulated values, not live sensor readings</strong>.
              </p>
            </div>
          </div>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing || isOffline}
              className="shrink-0 px-3 py-1.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100/70 text-amber-900 font-bold text-xs flex items-center gap-1.5 transition-all shadow-sm disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 text-amber-700 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{isOffline ? 'Offline (Live Unavailable)' : 'Switch to Live Air Quality'}</span>
            </button>
          )}
        </div>
      )}

      {/* Explicit Cached / Expired / Offline Data Banner (never present as live) */}
      {!data.isFallback && (data.isStale || isOffline || data.isCached) && (
        <div
          className={`p-3 rounded-xl text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border ${
            data.isStale
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-sky-50/90 border-sky-200 text-sky-950'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {isOffline ? (
              <WifiOff className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            ) : (
              <Clock className={`w-4 h-4 shrink-0 mt-0.5 ${data.isStale ? 'text-amber-600' : 'text-sky-600'}`} />
            )}
            <div className="space-y-0.5">
              <strong className="font-bold block">
                {data.isStale
                  ? 'EXPIRED CACHED MODEL DATA (NOT LIVE)'
                  : 'CACHED MODEL DATA (NOT LIVE)'}
              </strong>
              <p className="leading-relaxed text-[11px] opacity-90">
                Last retrieved <strong>{data.retrievalTimestamp}</strong> ({ageLabel})
                {isOffline ? ' • Viewing offline snapshot' : ''}.{' '}
                {data.isStale
                  ? 'This cached dispersion estimate is older than 15 minutes and may no longer reflect current outdoor conditions.'
                  : 'Displayed from local device cache; refresh when needed for a new atmospheric model query.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Top Banner with Location, Coordinates and Cache/Refresh */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">{data.city}</h2>
            <span className="text-xs text-slate-500 font-medium">({data.stateCountry})</span>
            <span className="text-[11px] font-mono text-slate-400 flex items-center gap-1 bg-slate-100 px-2 py-0.5 rounded-md">
              <MapPin className="w-3 h-3 text-slate-400" />
              {latText}°, {lonText}°
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Atmospheric air-quality dispersion & particulate exposure status
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          {!data.isFallback && data.isStale ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-300">
              <Clock className="w-3 h-3 text-amber-600" />
              Expired Cache ({ageLabel})
            </span>
          ) : !data.isFallback && (data.isCached || isOffline) ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200">
              <Clock className="w-3 h-3 text-sky-500" />
              Cached ({ageLabel})
            </span>
          ) : null}

          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${band.badgeBg} ${band.badgeBorder} ${band.textColor}`}
          >
            <span className="w-2 h-2 rounded-full animate-pulse" style={{ backgroundColor: band.color }} />
            {pm25 !== null ? `${band.category} Smog Tier` : 'Data Unavailable'}
          </span>

          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing || isOffline}
              aria-label={isOffline ? 'Reconnect to refresh live Open-Meteo data' : 'Refresh live air quality data'}
              className="inline-flex items-center justify-center min-h-[34px] min-w-[34px] p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-sky-600 hover:border-sky-300 hover:bg-sky-50 transition-all disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              title={isOffline ? 'Reconnect to refresh live Open-Meteo data' : 'Fetch fresh live air quality data from Open-Meteo'}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-sky-600' : ''}`} />
            </button>
          )}
        </div>
      </div>

      {/* Primary Pollutants: PM2.5 & PM10 in micrograms per cubic metre */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 items-stretch">
        {/* Left: PM2.5 Hero Display */}
        <div className="flex items-center gap-3.5 sm:gap-5 p-3.5 sm:p-4 rounded-xl bg-slate-50/80 border border-slate-100 min-w-0">
          <div
            className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl flex flex-col items-center justify-center text-white shrink-0 shadow-md"
            style={{ backgroundColor: band.color }}
          >
            <span className="text-xl sm:text-2xl font-black tracking-tight">{pm25 !== null ? pm25 : 'N/A'}</span>
            <span className="text-[10px] font-semibold tracking-wider opacity-95">µg/m³</span>
          </div>
          <div className="space-y-1 min-w-0 flex-1">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 block">
              Fine Particulate (PM2.5)
            </span>
            <p className="text-sm font-semibold text-slate-800 leading-snug break-words">{band.summary}</p>
            <p className="text-xs text-slate-500">
              WHO 24-hr guideline: <strong className="text-slate-700">15 µg/m³</strong>
              {pm25 !== null && (
                <>
                  {' '}
                  (Current: <strong className="text-slate-900">{(pm25 / 15).toFixed(1)}×</strong> guideline)
                </>
              )}
            </p>
          </div>
        </div>

        {/* Right: PM10 Coarse Particulate */}
        <div className="flex items-center gap-3.5 sm:gap-5 p-3.5 sm:p-4 rounded-xl bg-slate-50/80 border border-slate-100 min-w-0">
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl flex flex-col items-center justify-center bg-slate-700 text-white shrink-0 shadow-md">
            <span className="text-xl sm:text-2xl font-black tracking-tight">{pm10 !== null ? pm10 : 'N/A'}</span>
            <span className="text-[10px] font-semibold tracking-wider opacity-95">µg/m³</span>
          </div>
          <div className="space-y-1 min-w-0 flex-1">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 block">
              Coarse Particulate (PM10)
            </span>
            <p className="text-sm font-semibold text-slate-800 leading-snug break-words">
              Dust, fly-ash &amp; vehicle brake/tire wear
            </p>
            <p className="text-xs text-slate-500">
              WHO 24-hr guideline: <strong className="text-slate-700">45 µg/m³</strong>
              {pm10 !== null ? (
                <>
                  {' '}
                  (Current: <strong className="text-slate-900">{(pm10 / 45).toFixed(1)}×</strong> guideline)
                </>
              ) : (
                ' (Current reading unavailable)'
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Secondary Pollutants & Standard Indexes */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3 text-xs">
        <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-100 space-y-1 min-w-0">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
            NO₂ (Nitrogen Dioxide)
          </span>
          <span className="text-base font-bold text-slate-800 block truncate">
            {no2 !== null && no2 !== undefined ? `${no2} µg/m³` : 'N/A'}
          </span>
          <span className="text-[10px] text-slate-500 block">Traffic combustion</span>
        </div>

        <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-100 space-y-1 min-w-0">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
            O₃ (Ground Ozone)
          </span>
          <span className="text-base font-bold text-slate-800 block truncate">
            {o3 !== null && o3 !== undefined ? `${o3} µg/m³` : 'N/A'}
          </span>
          <span className="text-[10px] text-slate-500 block">Photochemical smog</span>
        </div>

        <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-100 space-y-1 min-w-0">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
            SO₂ (Sulphur Dioxide)
          </span>
          <span className="text-base font-bold text-slate-800 block truncate">
            {so2 !== null && so2 !== undefined ? `${so2} µg/m³` : 'N/A'}
          </span>
          <span className="text-[10px] text-slate-500 block">Industrial emissions</span>
        </div>

        <div className="p-3 rounded-xl bg-teal-50/70 border border-teal-200/80 space-y-1 min-w-0">
          <span className="text-[10px] font-bold text-teal-800 uppercase tracking-wider block">
            Indian NAQI (Modeled)
          </span>
          <span className="text-base font-bold text-teal-950 block break-words">
            {naqi.available && naqi.aqi !== null ? `${naqi.aqi} (${naqi.category})` : 'Unavailable'}
          </span>
          <span className="text-[10px] text-teal-700 block">CPCB 24h/8h curve</span>
        </div>

        <div className="p-3 rounded-xl bg-sky-50/60 border border-sky-100 space-y-1 min-w-0">
          <span className="text-[10px] font-bold text-sky-700 uppercase tracking-wider block">
            European AQI (EAQI)
          </span>
          <span className="text-base font-bold text-sky-950 block">
            {data.current?.european_aqi ?? 'N/A'}
          </span>
          <span className="text-[10px] text-sky-700 block">Copernicus CAMS index</span>
        </div>

        <div className="p-3 rounded-xl bg-indigo-50/60 border border-indigo-100 space-y-1 min-w-0">
          <span className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider block">
            US EPA AQI Equiv.
          </span>
          <span className="text-base font-bold text-indigo-950 block">
            {data.current?.us_aqi ?? 'N/A'}
          </span>
          <span className="text-[10px] text-indigo-700 block">US EPA standard curve</span>
        </div>
      </div>

      {/* Accessible AQI Standard Selector & Active Standard Breakdown */}
      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0">
            <span className="text-xs font-bold text-slate-800 block">AQI Standard Comparison</span>
            <span className="text-[11px] text-slate-500">
              Switch regulatory scale without conflating Indian NAQI, US EPA AQI, and European EAQI.
            </span>
          </div>

          <div
            role="tablist"
            aria-label="AQI Standard Selector"
            className="flex flex-wrap sm:inline-flex items-center gap-1 bg-slate-200/70 p-1 rounded-xl w-full sm:w-auto shrink-0"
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
                  className={`flex-1 sm:flex-initial min-h-[34px] px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                    isSelected
                      ? 'bg-white text-sky-900 shadow-sm font-bold'
                      : 'text-slate-600 hover:text-slate-900'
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
                        {naqi.categoryInfo.category} ({naqi.categoryInfo.rangeLabel})
                      </span>
                      {naqi.prominentPollutant && (
                        <span className="text-[11px] font-semibold text-slate-700">
                          Prominent Pollutant: <strong>{naqi.prominentPollutant.label}</strong>
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">{naqi.categoryInfo.advisory}</p>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2 text-amber-900 min-w-0 flex-1">
                  <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <strong className="block text-xs">Indian NAQI Estimate Unavailable</strong>
                    <p className="text-[11px] text-amber-800 mt-0.5">
                      {naqi.unavailableReason ||
                        'Requires ≥16/24h readings for 24h pollutants, ≥6/8h for CO/O₃, and ≥3 pollutants including PM2.5 or PM10.'}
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
                        {sub.subIndex !== null ? `Sub-index ${sub.subIndex}` : 'N/A'}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">
                        {sub.averageConcentration !== null
                          ? `${sub.averageConcentration} ${sub.unit.replace('μ', 'µ')}`
                          : `${sub.validSamples}/${sub.requiredMinSamples} hrs`}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="p-2.5 rounded-lg bg-white border border-slate-200/80 text-[11px] text-slate-600 flex items-start gap-2">
              <Radio className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
              <span className="min-w-0">
                <strong className="text-slate-800">Official Ground-Station Status (CPCB CAAQMS):</strong>{' '}
                Unavailable — {officialReason}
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
                    {usBand.category}
                  </span>
                  <p className="text-[11px] text-slate-600">{usBand.summary}</p>
                </div>
              </div>
            ) : (
              <span className="text-slate-600">US EPA AQI estimate is currently unavailable for this location.</span>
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
                    {euBand.category}
                  </span>
                  <p className="text-[11px] text-slate-600">{euBand.summary}</p>
                </div>
              </div>
            ) : (
              <span className="text-slate-600">European EAQI estimate is currently unavailable for this location.</span>
            )}
            <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-sky-50 text-sky-800 border border-sky-200 max-w-full break-words">
              {modelSourceLabel}
            </span>
          </div>
        )}
      </div>

      {/* Mandatory Data Attribution, Resolution & Limitations */}
      <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[11px] text-slate-500">
        <div className="flex items-center gap-1.5 flex-wrap">
          <Database className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span>
            Provider: <strong className="text-slate-700 font-medium">{data.source}</strong>
          </span>
          <span className="inline-flex items-center gap-1 text-slate-400">
            <Layers className="w-3 h-3" />
            {data.gridResolution}
          </span>
        </div>
        <div className="flex items-center gap-1 text-slate-400 shrink-0">
          <Clock className="w-3.5 h-3.5" />
          <span>Retrieved: {data.retrievalTimestamp}</span>
        </div>
      </div>

      <div className="text-[11px] bg-slate-50 border border-slate-200/70 rounded-xl p-2.5 text-slate-600 flex items-start gap-2">
        <ShieldAlert className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
        <span className="leading-relaxed">
          <strong className="text-slate-800">Scientific Attribution Note:</strong> {data.dataSourceNotice} Modelled Indian NAQI, European EAQI, and US EPA AQI values follow their respective CPCB, European Commission, and US EPA scales and must not be conflated.
        </span>
      </div>
    </Card>
  );
};
