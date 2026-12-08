import React, { useEffect, useState } from 'react';
import {
  Wind,
  MapPin,
  Home,
  Calendar,
  BookOpen,
  BarChart3,
  MessageSquare,
  Wifi,
  WifiOff,
  Download,
  RefreshCw,
  Bell,
  Clock,
  Menu,
  X,
  Globe,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { LANGUAGE_OPTIONS, SupportedLanguage } from '../../i18n/translations';
import { getNextRovingIndex } from '../../utils/a11y';

interface HeaderProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  cityName: string;
  onOpenAssistant: () => void;
  isOffline?: boolean;
  lastUpdatedLabel?: string | null;
  canInstall?: boolean;
  onInstallApp?: () => void;
  updateAvailable?: boolean;
  onApplyUpdate?: () => void;
  unreadAlertCount?: number;
  onOpenAlerts?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  cityName,
  onOpenAssistant,
  isOffline = false,
  lastUpdatedLabel,
  canInstall = false,
  onInstallApp,
  updateAvailable = false,
  onApplyUpdate,
  unreadAlertCount = 0,
  onOpenAlerts,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { language, setLanguage, t } = useI18n();

  const tabs = [
    { id: 'dashboard', label: t('nav.dashboard'), icon: Wind },
    { id: 'routine', label: t('nav.routine'), icon: Calendar },
    { id: 'profile', label: t('nav.profile'), icon: Home },
    { id: 'guide', label: t('nav.guide'), icon: BookOpen },
    { id: 'impact', label: t('nav.impact'), icon: BarChart3 },
  ];

  const handleDesktopNavKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    currentIndex: number
  ) => {
    const nextIdx = getNextRovingIndex(e.key, currentIndex, tabs.length);
    if (nextIdx === null) return;
    e.preventDefault();
    const targetTab = tabs[nextIdx];
    handleSelectTab(targetTab.id);
    if (typeof document !== 'undefined') {
      document.getElementById(`desktop-nav-${targetTab.id}`)?.focus();
    }
  };

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const handleSelectTab = (tabId: string) => {
    setActiveTab(tabId);
    setMobileMenuOpen(false);
  };

  return (
    <header className="bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-sm">
      {/* Row 1: Branding & Global Action Controls */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between min-h-[60px] py-2 gap-2">
          {/* Logo & Brand Group */}
          <button
            type="button"
            onClick={() => handleSelectTab('dashboard')}
            className="flex items-center gap-2.5 sm:gap-3 text-left min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-sky-600 via-teal-500 to-cyan-400 flex items-center justify-center text-white shadow-md shadow-sky-500/20 shrink-0">
              <Wind className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-lg sm:text-xl font-bold tracking-tight bg-gradient-to-r from-sky-800 to-teal-700 bg-clip-text text-transparent truncate">
                  BreatheWise
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200 hidden sm:inline-flex shrink-0">
                  {t('header.pwaBadge')}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 hidden md:block truncate">
                {t('header.subtitle')}
              </p>
            </div>
          </button>

          {/* Action Controls Group */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Compact Persistent Language Selector */}
            <div className="inline-flex items-center gap-1 h-9 px-2 rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm focus-within:ring-2 focus-within:ring-sky-500">
              <Globe className="w-3.5 h-3.5 text-sky-600 shrink-0" aria-hidden="true" />
              <label htmlFor="header-language-select" className="sr-only">
                {t('header.selectLanguage')}
              </label>
              <select
                id="header-language-select"
                aria-label={t('header.selectLanguage')}
                value={language}
                onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
                className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer pr-1"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.nativeLabel}
                  </option>
                ))}
              </select>
            </div>

            {updateAvailable && onApplyUpdate && (
              <button
                type="button"
                onClick={onApplyUpdate}
                className="hidden md:inline-flex items-center gap-1.5 h-9 px-2.5 rounded-xl text-xs font-bold text-amber-900 bg-amber-100 border border-amber-300 hover:bg-amber-200/80 transition-colors shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                title={t('header.updateReadyTitle')}
              >
                <RefreshCw className="w-3.5 h-3.5 text-amber-700" />
                <span>{t('header.updateReady')}</span>
              </button>
            )}

            {canInstall && onInstallApp && (
              <button
                type="button"
                onClick={onInstallApp}
                className="hidden md:inline-flex items-center gap-1.5 h-9 px-2.5 rounded-xl text-xs font-semibold text-sky-800 bg-sky-50 border border-sky-200 hover:bg-sky-100 transition-colors shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                title={t('header.installAppTitle')}
              >
                <Download className="w-3.5 h-3.5 text-sky-600" />
                <span>{t('header.installApp')}</span>
              </button>
            )}

            {onOpenAlerts && (
              <button
                type="button"
                onClick={onOpenAlerts}
                className="relative inline-flex items-center justify-center h-9 w-9 rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-sky-700 hover:border-sky-300 hover:bg-sky-50 transition-colors shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                aria-label={
                  unreadAlertCount > 0
                    ? t('header.openAlertsUnread', { count: unreadAlertCount })
                    : t('header.openAlerts')
                }
                title={t('header.alertsTitle')}
              >
                <Bell className="w-4 h-4" />
                {unreadAlertCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow-sm">
                    {unreadAlertCount > 9 ? '9+' : unreadAlertCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenAssistant}
              className="inline-flex items-center gap-1.5 h-9 px-3 sm:px-3.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-sky-600 to-teal-600 hover:from-sky-700 hover:to-teal-700 shadow-sm shadow-sky-600/25 transition-all active:scale-95 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              aria-label={t('header.askAiAdvisor')}
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">{t('header.askAiAdvisor')}</span>
              <span className="sm:hidden">{t('header.aiShort')}</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-menu"
              aria-label={mobileMenuOpen ? t('header.closeMenu') : t('header.openMenu')}
              className="lg:hidden inline-flex items-center justify-center h-10 w-10 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Row 2: Dedicated Desktop Primary Navigation Row */}
        <nav
          aria-label={t('header.primaryNavLabel')}
          className="hidden lg:flex items-center flex-wrap gap-1.5 border-t border-slate-100 py-2"
        >
          {tabs.map((tab, idx) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                type="button"
                id={`desktop-nav-${tab.id}`}
                key={tab.id}
                onClick={() => handleSelectTab(tab.id)}
                onKeyDown={(e) => handleDesktopNavKeyDown(e, idx)}
                aria-current={isActive ? 'page' : undefined}
                className={`inline-flex items-center gap-2 min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                  isActive
                    ? 'bg-sky-50 text-sky-800 font-bold border border-sky-200/80 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70 border border-transparent'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-sky-600' : 'text-slate-400'}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Collapsible Mobile Hamburger Menu */}
      {mobileMenuOpen && (
        <nav
          id="mobile-nav-menu"
          aria-label={t('header.mobileNavLabel')}
          className="lg:hidden border-t border-slate-200 bg-white px-3 sm:px-6 py-3 space-y-2 shadow-inner"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                type="button"
                key={tab.id}
                onClick={() => handleSelectTab(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center gap-3 min-h-[44px] px-3.5 py-2.5 rounded-xl text-xs font-semibold text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                  isActive
                    ? 'bg-sky-50 text-sky-800 font-bold border border-sky-200'
                    : 'text-slate-700 hover:bg-slate-50 border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-sky-600' : 'text-slate-400'}`} />
                <span className="min-w-0 break-words">{tab.label}</span>
              </button>
            );
          })}

          <div className="pt-2 border-t border-slate-100 space-y-1.5">
            <span className="text-[11px] font-semibold text-slate-500 block px-1">
              {t('header.languageLabel')}
            </span>
            <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={t('header.selectLanguage')}>
              {LANGUAGE_OPTIONS.map((opt) => {
                const isSelected = language === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setLanguage(opt.code)}
                    className={`min-h-[38px] px-2 py-1.5 rounded-xl text-xs font-semibold border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                      isSelected
                        ? 'bg-sky-50 border-sky-300 text-sky-900 font-bold'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt.nativeLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {((canInstall && onInstallApp) || (updateAvailable && onApplyUpdate)) && (
            <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2">
              {updateAvailable && onApplyUpdate && (
                <button
                  type="button"
                  onClick={() => {
                    onApplyUpdate();
                    setMobileMenuOpen(false);
                  }}
                  className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-amber-900 bg-amber-100 border border-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{t('header.updateReady')}</span>
                </button>
              )}
              {canInstall && onInstallApp && (
                <button
                  type="button"
                  onClick={() => {
                    onInstallApp();
                    setMobileMenuOpen(false);
                  }}
                  className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-sky-800 bg-sky-50 border border-sky-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('header.installApp')}</span>
                </button>
              )}
            </div>
          )}
        </nav>
      )}

      {/* Row 3: Compact Status Strip (outside primary navigation) */}
      <div
        aria-label={t('header.statusRegionLabel')}
        className="bg-slate-50/95 border-t border-slate-200/70"
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium min-w-0">
              <MapPin className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              <span className="text-slate-500 hidden sm:inline">{t('header.locationPrefix')}</span>
              <strong className="text-slate-900 truncate max-w-[160px] sm:max-w-[260px]">{cityName}</strong>
            </span>
          </div>

          <div className="flex items-center flex-wrap gap-x-3 gap-y-1">
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full font-semibold border ${
                isOffline
                  ? 'bg-amber-50 text-amber-900 border-amber-300'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
              }`}
            >
              {isOffline ? (
                <WifiOff className="w-3 h-3 text-amber-600 shrink-0" />
              ) : (
                <Wifi className="w-3 h-3 text-emerald-600 shrink-0" />
              )}
              <span>{isOffline ? t('header.offline') : t('header.online')}</span>
            </span>

            {lastUpdatedLabel && (
              <span className="inline-flex items-center gap-1 text-slate-600 whitespace-nowrap">
                <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                <span>{t('header.lastUpdate', { timestamp: lastUpdatedLabel })}</span>
              </span>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
