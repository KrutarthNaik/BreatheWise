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
    <header className="bw-glass border-b border-bw-border shadow-sm">
      {/* Row 1: Branding & Global Action Controls */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between min-h-[62px] py-2 gap-2">
          {/* Logo & Brand Group */}
          <button
            type="button"
            onClick={() => handleSelectTab('dashboard')}
            className="flex items-center gap-2.5 sm:gap-3 text-left min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bw-accent"
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-bw-accent flex items-center justify-center text-white shadow-sm shrink-0">
              <Wind className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-lg sm:text-xl font-bold tracking-tight text-bw-ink truncate">
                  BreatheWise
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-bw-accent-soft text-bw-accent-strong border border-teal-200/80 hidden sm:inline-flex shrink-0">
                  {t('header.pwaBadge')}
                </span>
              </div>
              <p className="text-[11px] text-bw-subtle hidden md:block truncate">
                {t('header.subtitle')}
              </p>
            </div>
          </button>

          {/* Action Controls Group */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Compact Persistent Language Selector (mobile uses hamburger menu switcher) */}
            <div className="hidden sm:inline-flex items-center gap-1 h-9 px-2.5 rounded-xl border border-bw-border bg-bw-surface text-bw-ink focus-within:ring-2 focus-within:ring-bw-accent">
              <Globe className="w-3.5 h-3.5 text-bw-accent shrink-0" aria-hidden="true" />
              <label htmlFor="header-language-select" className="sr-only">
                {t('header.selectLanguage')}
              </label>
              <select
                id="header-language-select"
                aria-label={t('header.selectLanguage')}
                value={language}
                onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
                className="bg-transparent text-xs font-semibold text-bw-ink focus:outline-none cursor-pointer pr-1"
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
                className="hidden md:inline-flex items-center gap-1.5 h-9 px-2.5 rounded-xl text-xs font-bold text-amber-900 bg-amber-100 border border-amber-300 hover:bg-amber-200/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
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
                className="hidden md:inline-flex items-center gap-1.5 h-9 px-2.5 rounded-xl text-xs font-semibold text-bw-accent-strong bg-bw-accent-soft border border-teal-200 hover:bg-teal-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bw-accent"
                title={t('header.installAppTitle')}
              >
                <Download className="w-3.5 h-3.5 text-bw-accent" />
                <span>{t('header.installApp')}</span>
              </button>
            )}

            {onOpenAlerts && (
              <button
                type="button"
                onClick={onOpenAlerts}
                className="relative inline-flex items-center justify-center h-9 w-9 rounded-xl border border-bw-border bg-bw-surface text-bw-secondary hover:text-bw-accent hover:border-teal-300 hover:bg-bw-accent-soft transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bw-accent"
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
              className="inline-flex items-center gap-1.5 h-9 px-3 sm:px-3.5 rounded-xl text-xs font-bold text-white bg-bw-accent hover:bg-bw-accent-strong shadow-sm transition-all active:scale-95 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bw-accent"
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
              className="lg:hidden inline-flex items-center justify-center h-9 w-9 rounded-xl border border-bw-border bg-bw-muted text-bw-ink hover:bg-slate-200/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bw-accent"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Row 2: Segmented Pill Desktop Navigation Track */}
        <div className="hidden lg:block border-t border-bw-border/70 py-2">
          <nav
            aria-label={t('header.primaryNavLabel')}
            className="inline-flex items-center flex-wrap gap-1 p-1 rounded-[14px] bg-bw-muted border border-bw-border"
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
                  className={`inline-flex items-center gap-2 min-h-[34px] px-3.5 py-1.5 rounded-[10px] text-xs whitespace-nowrap shrink-0 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bw-accent ${
                    isActive
                      ? 'bg-bw-surface text-bw-accent font-semibold border border-bw-border shadow-sm'
                      : 'text-bw-secondary font-medium hover:text-bw-ink hover:bg-white/50 border border-transparent'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-bw-accent' : 'text-bw-subtle'}`} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Collapsible Mobile Hamburger Menu */}
      {mobileMenuOpen && (
        <nav
          id="mobile-nav-menu"
          aria-label={t('header.mobileNavLabel')}
          className="lg:hidden border-t border-bw-border bg-bw-surface px-3 sm:px-6 py-3 space-y-2 shadow-inner"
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
                className={`w-full flex items-center gap-3 min-h-[44px] px-3.5 py-2.5 rounded-xl text-xs font-semibold text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bw-accent ${
                  isActive
                    ? 'bg-bw-accent-soft text-bw-accent-strong font-bold border border-teal-200'
                    : 'text-bw-ink hover:bg-bw-muted border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-bw-accent' : 'text-bw-subtle'}`} />
                <span className="min-w-0 break-words">{tab.label}</span>
              </button>
            );
          })}

          <div className="pt-2 border-t border-bw-border space-y-1.5">
            <span className="text-[11px] font-semibold text-bw-subtle block px-1">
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
                    className={`min-h-[38px] px-2 py-1.5 rounded-xl text-xs font-semibold border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bw-accent ${
                      isSelected
                        ? 'bg-bw-accent-soft border-teal-300 text-bw-accent-strong font-bold'
                        : 'bg-bw-surface border-bw-border text-bw-secondary hover:bg-bw-muted'
                    }`}
                  >
                    {opt.nativeLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {((canInstall && onInstallApp) || (updateAvailable && onApplyUpdate)) && (
            <div className="pt-2 border-t border-bw-border flex flex-wrap gap-2">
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
                  className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-bw-accent-strong bg-bw-accent-soft border border-teal-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bw-accent"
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
        className="bg-bw-muted/75 border-t border-bw-border/80"
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 text-bw-secondary font-medium min-w-0">
              <MapPin className="w-3.5 h-3.5 text-bw-accent shrink-0" />
              <span className="text-bw-subtle hidden sm:inline">{t('header.locationPrefix')}</span>
              <strong className="text-bw-ink truncate max-w-[160px] sm:max-w-[260px]">{cityName}</strong>
            </span>
          </div>

          <div className="flex items-center flex-wrap gap-x-3 gap-y-1 bw-tabular">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-semibold border ${
                isOffline
                  ? 'bg-amber-50 text-amber-900 border-amber-300'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
              }`}
            >
              {isOffline ? (
                <WifiOff className="w-3 h-3 text-amber-600 shrink-0" />
              ) : (
                <Wifi className="w-3 h-3 text-emerald-700 shrink-0" />
              )}
              <span>{isOffline ? t('header.offline') : t('header.online')}</span>
            </span>

            {lastUpdatedLabel && (
              <span className="inline-flex items-center gap-1 text-bw-subtle whitespace-nowrap">
                <Clock className="w-3 h-3 text-bw-subtle shrink-0" />
                <span>{t('header.lastUpdate', { timestamp: lastUpdatedLabel })}</span>
              </span>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
