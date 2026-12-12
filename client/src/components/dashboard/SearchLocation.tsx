import React, { useState, useEffect, useRef } from 'react';
import { Search, MapPin, Loader2, Navigation, AlertCircle, X } from 'lucide-react';
import { searchLocations, getCurrentBrowserLocation, reverseGeocode } from '../../services/openMeteo';
import { GeocodingResult } from '../../types/airQuality';
import { useI18n } from '../../i18n/I18nContext';

interface SearchLocationProps {
  currentCity: string;
  onSelectLocation: (lat: number, lon: number, cityName: string, stateCountry?: string) => void;
  onLoadDemoSimulation?: () => void;
  isDemoActive?: boolean;
}

const POPULAR_CITIES = [
  { name: 'Delhi NCR', lat: 28.6139, lon: 77.2090, region: 'India' },
  { name: 'Lahore', lat: 31.5497, lon: 74.3436, region: 'Pakistan' },
  { name: 'Mumbai', lat: 19.0760, lon: 72.8777, region: 'India' },
  { name: 'Lucknow', lat: 26.8467, lon: 80.9462, region: 'India' },
  { name: 'Kolkata', lat: 22.5726, lon: 88.3639, region: 'India' },
  { name: 'Beijing', lat: 39.9042, lon: 116.4074, region: 'China' },
];

export const SearchLocation: React.FC<SearchLocationProps> = ({
  currentCity,
  onSelectLocation,
  onLoadDemoSimulation,
  isDemoActive = false,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeocodingResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const { t } = useI18n();

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      setSearchError(null);
      setHasSearched(false);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setSearchError(null);
      try {
        const res = await searchLocations(query, {
          signal: controller.signal,
          throwOnError: true,
        });
        if (!controller.signal.aborted) {
          setResults(res);
          setHasSearched(true);
          setIsOpen(true);
        }
      } catch (err: any) {
        if (!controller.signal.aborted) {
          setResults([]);
          setSearchError(err?.message || 'Unable to search locations right now.');
          setHasSearched(true);
          setIsOpen(true);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  // Click outside & Escape key listener
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const handleUseCurrentLocation = async () => {
    setGeoError(null);
    setGeoLoading(true);
    try {
      const coords = await getCurrentBrowserLocation();
      const place = await reverseGeocode(coords.latitude, coords.longitude);
      onSelectLocation(coords.latitude, coords.longitude, place.cityName, place.stateCountry);
    } catch (err: any) {
      setGeoError(err.message || 'Unable to retrieve your current location.');
    } finally {
      setGeoLoading(false);
    }
  };

  const safeCurrentCity = (currentCity || '').toLowerCase();

  return (
    <div className="w-full space-y-3" ref={dropdownRef}>
      {/* Search Input Row with Geolocation button */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <div className="relative flex-1">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-bw-subtle absolute left-3.5 pointer-events-none" aria-hidden="true" />
            <label htmlFor="location-search-input" className="sr-only">
              {t('search.label')}
            </label>
            <input
              id="location-search-input"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => query.trim().length >= 2 && setIsOpen(true)}
              aria-label={t('search.label')}
              placeholder={t('search.placeholder', { city: currentCity || 'Delhi' })}
              className="w-full min-h-[42px] pl-10 pr-10 py-2 bg-bw-surface border border-bw-border rounded-[14px] text-sm text-bw-ink placeholder-bw-subtle focus:outline-none focus:ring-2 focus:ring-bw-accent/20 focus:border-bw-accent shadow-sm transition-all"
            />
            {loading ? (
              <Loader2 className="w-4 h-4 text-bw-accent animate-spin absolute right-3.5" />
            ) : query.length > 0 ? (
              <button
                type="button"
                aria-label={t('search.clearAria')}
                onClick={() => {
                  setQuery('');
                  setResults([]);
                  setSearchError(null);
                  setIsOpen(false);
                }}
                className="absolute right-2.5 p-1.5 text-bw-subtle hover:text-bw-ink rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bw-accent"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>

          {/* Dropdown Results */}
          {isOpen && (
            <div className="absolute top-full left-0 right-0 mt-1.5 bg-bw-surface border border-bw-border rounded-[14px] shadow-bw-floating z-40 overflow-hidden divide-y divide-bw-border/60 max-h-64 overflow-y-auto">
              {searchError ? (
                <div className="p-4 text-center text-xs text-rose-700 space-y-1 bg-rose-50/70">
                  <p className="font-semibold">{t('search.failedTitle')}</p>
                  <p className="text-[11px] text-rose-600">{searchError}</p>
                </div>
              ) : results.length > 0 ? (
                results.map((res) => (
                  <button
                    type="button"
                    key={res.id}
                    onClick={() => {
                      onSelectLocation(
                        res.latitude,
                        res.longitude,
                        res.name,
                        [res.admin1, res.country].filter(Boolean).join(', ')
                      );
                      setIsOpen(false);
                      setQuery('');
                    }}
                    className="w-full text-left px-4 py-2.5 text-xs hover:bg-bw-accent-soft/70 transition-colors flex items-center justify-between gap-2 focus-visible:outline-none focus-visible:bg-bw-accent-soft"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <MapPin className="w-3.5 h-3.5 text-bw-accent shrink-0" />
                      <span className="font-semibold text-bw-ink truncate">{res.name}</span>
                    </div>
                    <span className="text-bw-subtle text-[11px] truncate max-w-[200px]">
                      {[res.admin1, res.country].filter(Boolean).join(', ')}
                    </span>
                  </button>
                ))
              ) : hasSearched && !loading ? (
                <div className="p-4 text-center text-xs text-bw-secondary space-y-1">
                  <p className="font-medium text-bw-ink">{t('search.noResults', { query })}</p>
                  <p className="text-[11px] text-bw-subtle">
                    {t('search.noResultsHint')}
                  </p>
                </div>
              ) : null}
            </div>
          )}
        </div>

        {/* GPS Current Location Button */}
        <button
          type="button"
          onClick={handleUseCurrentLocation}
          disabled={geoLoading}
          className="flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-[14px] border border-teal-200 bg-bw-accent-soft hover:bg-teal-100/70 text-bw-accent-strong text-xs font-semibold shadow-sm transition-all whitespace-nowrap disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bw-accent"
          title={t('search.gpsTitle')}
        >
          {geoLoading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 text-bw-accent animate-spin" />
              <span>{t('search.locating')}</span>
            </>
          ) : (
            <>
              <Navigation className="w-3.5 h-3.5 text-bw-accent" />
              <span>{t('search.useMyLocation')}</span>
            </>
          )}
        </button>
      </div>

      {/* Geolocation Error Alert if permission was denied or failed */}
      {geoError && (
        <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start justify-between gap-2">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{geoError}</span>
          </div>
          <button
            type="button"
            onClick={() => setGeoError(null)}
            className="text-amber-500 hover:text-amber-800 p-0.5 rounded"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Quick Select Preset Pills and Demo Scenario */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[11px] font-semibold text-bw-subtle uppercase tracking-wider">{t('search.quickPresets')}</span>
        {POPULAR_CITIES.map((city) => {
          const cityLower = city.name.toLowerCase();
          const isCitySelected =
            !isDemoActive &&
            (safeCurrentCity === cityLower ||
              safeCurrentCity.includes(cityLower) ||
              (cityLower === 'delhi ncr' && safeCurrentCity === 'delhi'));
          return (
            <button
              type="button"
              key={city.name}
              aria-pressed={isCitySelected}
              onClick={() => onSelectLocation(city.lat, city.lon, city.name, city.region)}
              className={`min-h-[34px] text-xs px-3 py-1 rounded-full border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bw-accent ${
                isCitySelected
                  ? 'bg-bw-accent-soft border-teal-300 text-bw-accent-strong font-bold'
                  : 'bg-bw-surface border-bw-border text-bw-secondary hover:border-slate-300 hover:bg-bw-muted'
              }`}
            >
              {city.name}
            </button>
          );
        })}

        {onLoadDemoSimulation && (
          <>
            <div className="h-4 w-[1px] bg-bw-border mx-1 hidden sm:block" />
            <button
              type="button"
              aria-pressed={isDemoActive}
              onClick={onLoadDemoSimulation}
              className={`min-h-[34px] text-xs px-3 py-1 rounded-full border transition-all flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                isDemoActive
                  ? 'bg-amber-100 border-amber-400 text-amber-950 font-bold shadow-sm ring-1 ring-amber-400'
                  : 'bg-amber-50/80 border-amber-300 text-amber-800 hover:bg-amber-100 hover:border-amber-400 font-medium'
              }`}
              title={t('search.demoTitle')}
            >
              <span aria-hidden="true">⚡</span>
              <span className="break-words text-left">
                {isDemoActive ? t('search.demoActive') : t('search.demoTrigger')}
              </span>
            </button>
          </>
        )}
      </div>
    </div>
  );
};
