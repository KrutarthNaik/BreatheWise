import React, { useState, useEffect, useRef } from 'react';
import { DisclaimerBanner } from './components/common/DisclaimerBanner';
import { Header } from './components/common/Header';
import { SearchLocation } from './components/dashboard/SearchLocation';
import { AQIGaugeCard } from './components/dashboard/AQIGaugeCard';
import { HourlyAQIChart } from './components/dashboard/HourlyAQIChart';
import { QuickRecommendations } from './components/dashboard/QuickRecommendations';
import { CleanAirReadinessCard } from './components/dashboard/CleanAirReadinessCard';
import { HouseholdForm } from './components/profile/HouseholdForm';
import { DailyRoutineCard } from './components/routine/DailyRoutineCard';
import { IndoorGuide } from './components/guide/IndoorGuide';
import { ImpactTracker } from './components/impact/ImpactTracker';
import { ChatDrawer } from './components/assistant/ChatDrawer';
import { NotificationPanel } from './components/alerts/NotificationPanel';
import {
  fetchAirQuality,
  getFallbackAirQuality,
  getLastSuccessfulAirQuality,
  getPersistedAirQuality,
} from './services/openMeteo';
import {
  getGuideAcknowledged,
  getIsProfileConfirmed,
  getRoutineCompleted,
  getStoredAlertCooldowns,
  getStoredAlertPreferences,
  getStoredAlerts,
  getStoredAQIStandard,
  getStoredProfile,
  getStoredImpactLogs,
  saveStoredAlertCooldowns,
  saveStoredAlertPreferences,
  saveStoredAlerts,
  saveStoredProfile,
} from './services/storage';
import { calculateHouseholdReadiness } from './utils/readinessScore';
import {
  BrowserNotificationPermission,
  clearAllAlerts,
  deliverBrowserNotifications,
  dismissAlert,
  evaluatePollutionAlerts,
  getBrowserNotificationPermission,
  markAlertRead,
  markAllAlertsRead,
  purgeSimulatedAlerts,
  requestBrowserNotificationPermission,
} from './services/alerts';
import { generateLocalGroundedRoutine, fetchPersonalizedRoutine } from './services/api';
import {
  applyServiceWorkerUpdate,
  promptPwaInstall,
  PwaState,
  subscribePwaState,
} from './services/pwa';
import { AirQualityData, AQIStandardId } from './types/airQuality';
import { AlertPreferences, PollutionAlert } from './types/alerts';
import { HouseholdProfile } from './types/profile';
import { DailyPersonalizedRoutine } from './types/routine';
import { ImpactActionLog } from './types/impact';
import { Loader2, AlertTriangle, RefreshCw, FileText, WifiOff } from 'lucide-react';
import { I18nProvider, useI18n } from './i18n/I18nContext';

const CACHE_TTL_MS = 15 * 60 * 1000;

const AppContent: React.FC = () => {
  const { t } = useI18n();
  const [profile, setProfile] = useState<HouseholdProfile>(() => getStoredProfile());
  const [airQuality, setAirQuality] = useState<AirQualityData>(() => {
    const persisted = getPersistedAirQuality(profile.latitude, profile.longitude);
    if (persisted) return persisted;
    return getFallbackAirQuality(profile.cityName, profile.latitude, profile.longitude);
  });
  const [routine, setRoutine] = useState<DailyPersonalizedRoutine>(() =>
    generateLocalGroundedRoutine(profile, airQuality)
  );
  const [impactLogs, setImpactLogs] = useState<ImpactActionLog[]>(() => getStoredImpactLogs());
  const [isProfileConfirmed, setIsProfileConfirmed] = useState<boolean>(() => getIsProfileConfirmed());
  const [routineCompleted, setRoutineCompleted] = useState<Record<string, boolean>>(() => getRoutineCompleted());
  const [guideAcknowledged, setGuideAcknowledged] = useState<Record<string, boolean>>(() => getGuideAcknowledged());
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [isAssistantOpen, setIsAssistantOpen] = useState<boolean>(false);
  const [isAlertsOpen, setIsAlertsOpen] = useState<boolean>(false);
  const [aqiStandard, setAqiStandard] = useState<AQIStandardId>(() => getStoredAQIStandard());
  const [alertPreferences, setAlertPreferences] = useState<AlertPreferences>(() => getStoredAlertPreferences());
  const [alerts, setAlerts] = useState<PollutionAlert[]>(() => getStoredAlerts());
  const [browserPermission, setBrowserPermission] = useState<BrowserNotificationPermission>(() =>
    getBrowserNotificationPermission()
  );
  const [loadingAQ, setLoadingAQ] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isRefreshingRoutine, setIsRefreshingRoutine] = useState<boolean>(false);
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [pwaState, setPwaState] = useState<PwaState>({
    canInstall: false,
    updateAvailable: false,
  });

  const latestRequestId = useRef(0);
  const airQualityRef = useRef<AirQualityData>(airQuality);
  airQualityRef.current = airQuality;
  const profileRef = useRef<HouseholdProfile>(profile);
  profileRef.current = profile;
  const wasOfflineRef = useRef<boolean>(isOffline);
  const userSelectedDemoRef = useRef<boolean>(false);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alertsRef = useRef<PollutionAlert[]>(alerts);
  alertsRef.current = alerts;
  const cooldownsRef = useRef<Record<string, number>>(getStoredAlertCooldowns());

  const clearSimulatedAlertState = () => {
    const hasSimulatedAlert = alertsRef.current.some((a) => a.isSimulated);
    const hasSimulatedCooldown = Object.keys(cooldownsRef.current).some(
      (key) => key.includes(':sim:') || key.endsWith(':sim')
    );
    if (!hasSimulatedAlert && !hasSimulatedCooldown) return;
    const cleaned = purgeSimulatedAlerts(alertsRef.current, cooldownsRef.current);
    alertsRef.current = cleaned.alerts;
    cooldownsRef.current = cleaned.cooldowns;
    setAlerts(cleaned.alerts);
    saveStoredAlerts(cleaned.alerts);
    saveStoredAlertCooldowns(cleaned.cooldowns);
  };

  useEffect(() => {
    return subscribePwaState(setPwaState);
  }, []);

  // Evaluate deterministic pollution alerts whenever fresh AQ data, profile, standard, or preferences change
  useEffect(() => {
    if (loadingAQ) return;
    const result = evaluatePollutionAlerts({
      airQuality,
      profile,
      aqiStandard,
      preferences: alertPreferences,
      existingAlerts: alertsRef.current,
      cooldowns: cooldownsRef.current,
    });
    cooldownsRef.current = result.updatedCooldowns;
    saveStoredAlertCooldowns(result.updatedCooldowns);
    if (result.newAlerts.length > 0) {
      setAlerts(result.alerts);
      saveStoredAlerts(result.alerts);
      deliverBrowserNotifications(result.browserCandidates, alertPreferences);
    }
  }, [loadingAQ, airQuality, profile, aqiStandard, alertPreferences]);

  // Periodic cache-age & expiry tick (every 60s) so stale status updates live without reload
  useEffect(() => {
    const interval = setInterval(() => {
      setAirQuality((prev) => {
        if (prev.isFallback || typeof prev.fetchedAtMs !== 'number') return prev;
        const ageMs = Math.max(0, Date.now() - prev.fetchedAtMs);
        const ageMinutes = Math.round(ageMs / 60000);
        const isStale = ageMs >= CACHE_TTL_MS;
        if (prev.cacheAgeMinutes === ageMinutes && prev.isStale === isStale) {
          return prev;
        }
        return {
          ...prev,
          isCached: true,
          cacheAgeMinutes: ageMinutes,
          isStale,
        };
      });
    }, 60000);
    return () => clearInterval(interval);
  }, []);

  const loadAQData = async (
    lat: number,
    lon: number,
    cityName: string,
    stateCountry?: string,
    options?: { forceRefresh?: boolean },
    targetProfile: HouseholdProfile = profileRef.current
  ) => {
    const requestId = ++latestRequestId.current;
    setIsRefreshing(true);
    setApiError(null);

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const persisted = getPersistedAirQuality(lat, lon);
      if (persisted) {
        const offlineData: AirQualityData = {
          ...persisted,
          city: cityName || persisted.city,
          stateCountry: stateCountry || persisted.stateCountry,
        };
        if (!userSelectedDemoRef.current && !offlineData.isFallback) {
          clearSimulatedAlertState();
        }
        setAirQuality(offlineData);
        setRoutine(generateLocalGroundedRoutine(targetProfile, offlineData));
        setLoadingAQ(false);
        setIsRefreshing(false);
        return;
      }

      const lastSuccess = getLastSuccessfulAirQuality();
      if (lastSuccess) {
        if (!userSelectedDemoRef.current && !lastSuccess.data.isFallback) {
          clearSimulatedAlertState();
        }
        setAirQuality(lastSuccess.data);
        setRoutine(generateLocalGroundedRoutine(targetProfile, lastSuccess.data));
        setApiError(
          `Offline: no cached data saved for ${cityName}. Showing last retrieved air-quality snapshot for ${lastSuccess.data.city} (${lastSuccess.data.retrievalTimestamp}).`
        );
        setLoadingAQ(false);
        setIsRefreshing(false);
        return;
      }

      const fallback = getFallbackAirQuality(cityName, lat, lon, stateCountry);
      setAirQuality(fallback);
      setRoutine(generateLocalGroundedRoutine(targetProfile, fallback));
      setApiError('Offline with no cached air-quality data yet. Showing demonstration winter smog scenario.');
      setLoadingAQ(false);
      setIsRefreshing(false);
      return;
    }

    try {
      const data = await fetchAirQuality(lat, lon, cityName, stateCountry, options);
      if (requestId !== latestRequestId.current) return;
      if (!userSelectedDemoRef.current && !data.isFallback) {
        clearSimulatedAlertState();
      }
      setAirQuality(data);
      setRoutine(generateLocalGroundedRoutine(targetProfile, data));
    } catch (e: any) {
      if (requestId !== latestRequestId.current) return;
      console.warn('Open-Meteo Air Quality fetch failed:', e);
      const persisted = getPersistedAirQuality(lat, lon);
      const currentAq = airQualityRef.current;
      const matchesCurrentLocation =
        !currentAq.isFallback &&
        Math.abs(currentAq.latitude - lat) < 0.005 &&
        Math.abs(currentAq.longitude - lon) < 0.005;

      if (persisted) {
        const staleData: AirQualityData = {
          ...persisted,
          city: cityName || persisted.city,
          stateCountry: stateCountry || persisted.stateCountry,
        };
        if (!userSelectedDemoRef.current && !staleData.isFallback) {
          clearSimulatedAlertState();
        }
        setAirQuality(staleData);
        setRoutine(generateLocalGroundedRoutine(targetProfile, staleData));
        setApiError(
          `${e?.message || 'Unable to connect to Open-Meteo Air Quality servers.'} Showing cached data from ${staleData.retrievalTimestamp}.`
        );
      } else if (matchesCurrentLocation) {
        const markedStale: AirQualityData = { ...currentAq, isStale: true, isCached: true };
        if (!userSelectedDemoRef.current && !markedStale.isFallback) {
          clearSimulatedAlertState();
        }
        setAirQuality(markedStale);
        setRoutine(generateLocalGroundedRoutine(targetProfile, markedStale));
        setApiError(
          `${e?.message || 'Unable to connect to Open-Meteo Air Quality servers.'} Retaining previously retrieved data.`
        );
      } else {
        const fallback = getFallbackAirQuality(cityName, lat, lon, stateCountry);
        setAirQuality(fallback);
        setRoutine(generateLocalGroundedRoutine(targetProfile, fallback));
        setApiError(e?.message || 'Unable to connect to Open-Meteo Air Quality servers.');
      }
    } finally {
      if (requestId === latestRequestId.current) {
        setLoadingAQ(false);
        setIsRefreshing(false);
      }
    }
  };

  useEffect(() => {
    const handleOffline = () => {
      wasOfflineRef.current = true;
      setIsOffline(true);
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    };

    const handleOnline = () => {
      setIsOffline(false);
      if (!wasOfflineRef.current) return;
      wasOfflineRef.current = false;

      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }
      reconnectTimerRef.current = setTimeout(() => {
        reconnectTimerRef.current = null;
        if (userSelectedDemoRef.current) return;
        const p = profileRef.current;
        void loadAQData(p.latitude, p.longitude, p.cityName, undefined, { forceRefresh: true }, p);
      }, 250);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Initial air quality load
  useEffect(() => {
    void loadAQData(profile.latitude, profile.longitude, profile.cityName, undefined, undefined, profile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLocationSelect = (lat: number, lon: number, cityName: string, stateCountry?: string) => {
    userSelectedDemoRef.current = false;
    clearSimulatedAlertState();
    const updatedProfile = { ...profile, cityName, latitude: lat, longitude: lon };
    setProfile(updatedProfile);
    saveStoredProfile(updatedProfile);
    setLoadingAQ(true);
    void loadAQData(lat, lon, cityName, stateCountry, undefined, updatedProfile);
  };

  const handleProfileUpdated = (updated: HouseholdProfile) => {
    setProfile(updated);
    setIsProfileConfirmed(getIsProfileConfirmed());
    setRoutine(generateLocalGroundedRoutine(updated, airQuality));
  };

  const handleRefreshLive = () => {
    userSelectedDemoRef.current = false;
    clearSimulatedAlertState();
    void loadAQData(profile.latitude, profile.longitude, profile.cityName, undefined, { forceRefresh: true }, profile);
  };

  const handleLoadDemoFallback = () => {
    userSelectedDemoRef.current = true;
    latestRequestId.current += 1;
    clearSimulatedAlertState();
    const fallback = getFallbackAirQuality(profile.cityName, profile.latitude, profile.longitude);
    setAirQuality(fallback);
    setRoutine(generateLocalGroundedRoutine(profile, fallback));
    setApiError(null);
    setLoadingAQ(false);
    setIsRefreshing(false);
  };

  const handleRefreshRoutine = async () => {
    setIsRefreshingRoutine(true);
    try {
      const newRoutine = await fetchPersonalizedRoutine({ profile, airQuality });
      setRoutine(newRoutine);
    } catch (err) {
      console.error('Routine refresh error:', err);
    } finally {
      setIsRefreshingRoutine(false);
    }
  };

  const handleMarkAlertRead = (id: string) => {
    const updated = markAlertRead(alerts, id);
    setAlerts(updated);
    saveStoredAlerts(updated);
  };

  const handleMarkAllAlertsRead = () => {
    const updated = markAllAlertsRead(alerts);
    setAlerts(updated);
    saveStoredAlerts(updated);
  };

  const handleDismissAlert = (id: string) => {
    const updated = dismissAlert(alerts, id);
    setAlerts(updated);
    saveStoredAlerts(updated);
  };

  const handleClearAllAlerts = () => {
    const updated = clearAllAlerts();
    setAlerts(updated);
    saveStoredAlerts(updated);
  };

  const handleUpdateAlertPreferences = (updated: AlertPreferences) => {
    setAlertPreferences(updated);
    saveStoredAlertPreferences(updated);
  };

  const handleRequestBrowserPermission = async () => {
    const permission = await requestBrowserNotificationPermission();
    setBrowserPermission(permission);
    if (permission === 'granted') {
      handleUpdateAlertPreferences({ ...alertPreferences, browserNotificationsEnabled: true });
    } else if (permission === 'denied') {
      handleUpdateAlertPreferences({ ...alertPreferences, browserNotificationsEnabled: false });
    }
  };

  const unreadAlertCount = alerts.filter((a) => !a.isRead).length;
  const lastSuccessful = getLastSuccessfulAirQuality();
  const lastUpdatedLabel = !airQuality.isFallback
    ? airQuality.retrievalTimestamp
    : lastSuccessful?.data.retrievalTimestamp ?? null;
  const readinessReport = calculateHouseholdReadiness({
    profile,
    isProfileConfirmed,
    guideAcknowledged,
    routineCompleted,
    impactLogs,
  });

  return (
    <div className="min-h-screen bg-bw-canvas flex flex-col selection:bg-bw-accent-soft selection:text-bw-accent-strong">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:rounded-xl focus:bg-bw-accent focus:text-white focus:font-bold focus:text-xs focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-white"
      >
        {t('app.skipToMain')}
      </a>
      <DisclaimerBanner />

      {/* Sticky Header & Navigation Shell */}
      <div className="sticky top-0 z-30">
        <Header
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          cityName={profile.cityName}
          onOpenAssistant={() => setIsAssistantOpen(true)}
          isOffline={isOffline}
          lastUpdatedLabel={lastUpdatedLabel}
          canInstall={pwaState.canInstall}
          onInstallApp={() => void promptPwaInstall()}
          updateAvailable={pwaState.updateAvailable}
          onApplyUpdate={applyServiceWorkerUpdate}
          unreadAlertCount={unreadAlertCount}
          onOpenAlerts={() => setIsAlertsOpen(true)}
        />
      </div>

      {/* Primary Workspace Container */}
      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5 sm:space-y-6 focus:outline-none"
      >
        {isOffline && (
          <div
            role="status"
            className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-sm"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
              <span className="min-w-0 break-words">
                <strong>{t('app.offlineTitle')}</strong> {t('app.offlineBody')}
              </span>
            </div>
            {lastUpdatedLabel && (
              <span className="text-[11px] font-semibold text-amber-800 shrink-0">
                {t('app.offlineLastUpdate', { timestamp: lastUpdatedLabel })}
              </span>
            )}
          </div>
        )}

        {/* TAB 1: DASHBOARD */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6 animate-fadeIn">
            {/* Search Location Bar with Geolocation & Quick Presets */}
            <div className="bg-bw-surface p-4 rounded-[20px] border border-bw-border shadow-bw-card">
              <SearchLocation
                currentCity={profile.cityName}
                onSelectLocation={handleLocationSelect}
                onLoadDemoSimulation={handleLoadDemoFallback}
                isDemoActive={airQuality.isFallback}
              />
            </div>

            {/* API Error State with Retry & Demo Fallback Options */}
            {apiError && (
              <div
                role="alert"
                className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-950 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <h4 className="text-xs font-bold text-rose-900">{t('app.syncNotice')}</h4>
                    <p className="text-xs text-rose-800 leading-relaxed mt-0.5 break-words">
                      {apiError}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 self-end sm:self-auto shrink-0">
                  <button
                    type="button"
                    onClick={handleRefreshLive}
                    disabled={isRefreshing || isOffline}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-rose-300 text-rose-900 font-bold text-xs hover:bg-rose-100/50 transition-all shadow-sm disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-rose-700 ${isRefreshing ? 'animate-spin' : ''}`} />
                    <span>{isOffline ? t('app.waitingNetwork') : t('app.retryConnection')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleLoadDemoFallback}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 text-white font-bold text-xs hover:bg-rose-700 transition-all shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>{t('app.viewSampleSmog')}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Loading Indicator */}
            {loadingAQ && (
              <div
                role="status"
                aria-live="polite"
                className="flex flex-col items-center justify-center gap-3 py-16 px-4 text-center text-bw-accent-strong text-sm font-semibold bg-bw-surface rounded-[20px] border border-bw-border shadow-bw-card"
              >
                <Loader2 className="w-8 h-8 animate-spin text-bw-accent" />
                <p>{t('app.loadingModels')}</p>
                <span className="text-xs text-bw-subtle font-normal">{t('app.loadingPollutants')}</span>
              </div>
            )}

            {!loadingAQ && (
              <>
                {/* Hero Metric Card, Coordinates, Attribution & Limitations */}
                <AQIGaugeCard
                  data={airQuality}
                  onRefresh={handleRefreshLive}
                  isRefreshing={isRefreshing}
                  isOffline={isOffline}
                  aqiStandard={aqiStandard}
                  onAqiStandardChange={setAqiStandard}
                />

                {/* Quick Immediate Action Cards */}
                <QuickRecommendations data={airQuality} />

                {/* Explainable Household Clean-Air Readiness Score */}
                <CleanAirReadinessCard
                  report={readinessReport}
                  onNavigateTab={(tab) => setActiveTab(tab)}
                />

                {/* 24-Hour Diurnal Projection with Multi-Pollutant Selector */}
                <HourlyAQIChart hourly={airQuality.hourly} />
              </>
            )}
          </div>
        )}

        {/* TAB 2: DAILY ROUTINE */}
        {activeTab === 'routine' && (
          <div className="animate-fadeIn">
            <DailyRoutineCard
              routine={routine}
              airQuality={airQuality}
              profile={profile}
              onProfileUpdated={handleProfileUpdated}
              onChecklistChange={setRoutineCompleted}
              onNavigateTab={(tab) => setActiveTab(tab)}
              onRefreshRoutine={handleRefreshRoutine}
              isRefreshing={isRefreshingRoutine}
            />
          </div>
        )}

        {/* TAB 3: HOUSEHOLD PROFILE */}
        {activeTab === 'profile' && (
          <div className="animate-fadeIn">
            <HouseholdForm
              initialProfile={profile}
              onProfileUpdated={handleProfileUpdated}
              airQuality={airQuality}
              onNavigateTab={(tab) => setActiveTab(tab)}
            />
          </div>
        )}

        {/* TAB 4: INDOOR AIR QUALITY GUIDE */}
        {activeTab === 'guide' && (
          <div className="animate-fadeIn">
            <IndoorGuide
              profile={profile}
              airQuality={airQuality}
              onAcknowledgementsChange={setGuideAcknowledged}
            />
          </div>
        )}

        {/* TAB 5: IMPACT TRACKER */}
        {activeTab === 'impact' && (
          <div className="animate-fadeIn">
            <ImpactTracker
              logs={impactLogs}
              onLogsUpdated={setImpactLogs}
              airQualityFetchedAt={airQuality.isFallback ? undefined : airQuality.fetchedAtMs}
              onHistoryCleared={() => setRoutineCompleted(getRoutineCompleted())}
            />
          </div>
        )}
      </main>

      {/* In-App Pollution Alerts & Preferences Drawer */}
      <NotificationPanel
        isOpen={isAlertsOpen}
        onClose={() => setIsAlertsOpen(false)}
        alerts={alerts}
        preferences={alertPreferences}
        browserPermission={browserPermission}
        onMarkRead={handleMarkAlertRead}
        onMarkAllRead={handleMarkAllAlertsRead}
        onDismissAlert={handleDismissAlert}
        onClearAll={handleClearAllAlerts}
        onUpdatePreferences={handleUpdateAlertPreferences}
        onRequestBrowserPermission={() => void handleRequestBrowserPermission()}
      />

      {/* Floating Gemini Chat Drawer */}
      <ChatDrawer
        isOpen={isAssistantOpen}
        onClose={() => setIsAssistantOpen(false)}
        airQuality={airQuality}
        profile={profile}
      />

      {/* Clean Modern Footer */}
      <footer className="bg-bw-surface border-t border-bw-border py-6 text-xs text-bw-secondary">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center flex-wrap justify-center gap-2 text-center sm:text-left">
            <span className="font-bold text-bw-ink">BreatheWise</span>
            <span aria-hidden="true">•</span>
            <span>{t('app.footerTagline')}</span>
          </div>
          <div className="flex items-center flex-wrap justify-center gap-4 text-[11px] text-bw-subtle text-center sm:text-right">
            <span>{t('app.footerPoweredBy')}</span>
            <span aria-hidden="true">•</span>
            <span>{t('app.footerOfflineCapable')}</span>
          </div>
        </div>
      </footer>
    </div>
  );
};

export const App: React.FC = () => (
  <I18nProvider>
    <AppContent />
  </I18nProvider>
);
