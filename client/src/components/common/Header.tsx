import React from 'react';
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
} from 'lucide-react';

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
  const tabs = [
    { id: 'dashboard', label: 'Dashboard', icon: Wind },
    { id: 'routine', label: 'Daily Routine', icon: Calendar },
    { id: 'profile', label: 'Household Profile', icon: Home },
    { id: 'guide', label: 'Indoor Air Guide', icon: BookOpen },
    { id: 'impact', label: 'Impact Tracker', icon: BarChart3 },
  ];

  return (
    <header className="bg-white/85 backdrop-blur-md border-b border-slate-200/80 transition-all">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-3">
          {/* Logo & Brand */}
          <div className="flex items-center gap-3 cursor-pointer shrink-0" onClick={() => setActiveTab('dashboard')}>
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-sky-600 via-teal-500 to-cyan-400 flex items-center justify-center text-white shadow-md shadow-sky-500/20">
              <Wind className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl font-bold tracking-tight bg-gradient-to-r from-sky-800 to-teal-700 bg-clip-text text-transparent">
                  BreatheWise
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200 hidden sm:inline-flex">
                  Local-First PWA
                </span>
              </div>
              <p className="text-[11px] text-slate-500 hidden sm:block">Clean-air intelligence for winter smog resilience</p>
            </div>
          </div>

          {/* Active Location + Connectivity & Last Update Status */}
          <div className="hidden md:flex items-center gap-2 min-w-0">
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 text-slate-700 text-xs font-medium border border-slate-200 truncate">
              <MapPin className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              <strong className="text-slate-900 truncate">{cityName}</strong>
            </div>

            <div
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${
                isOffline
                  ? 'bg-amber-50 text-amber-900 border-amber-300'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
              }`}
              title={
                lastUpdatedLabel
                  ? `Last successful pollution update: ${lastUpdatedLabel}`
                  : 'No live update recorded yet'
              }
            >
              {isOffline ? (
                <WifiOff className="w-3 h-3 text-amber-600 shrink-0" />
              ) : (
                <Wifi className="w-3 h-3 text-emerald-600 shrink-0" />
              )}
              <span>{isOffline ? 'Offline' : 'Online'}</span>
              {lastUpdatedLabel && (
                <span className="text-[10px] font-normal opacity-80 hidden xl:inline">
                  • Updated {lastUpdatedLabel}
                </span>
              )}
            </div>
          </div>

          {/* Nav Tabs (Desktop) */}
          <nav className="hidden lg:flex items-center gap-1">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  type="button"
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${
                    isActive
                      ? 'bg-sky-50 text-sky-700 font-bold border border-sky-200/70 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-sky-600' : 'text-slate-400'}`} />
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Install, Update & Assistant Action Buttons */}
          <div className="flex items-center gap-2 shrink-0">
            {updateAvailable && onApplyUpdate && (
              <button
                type="button"
                onClick={onApplyUpdate}
                className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-bold text-amber-900 bg-amber-100 border border-amber-300 hover:bg-amber-200/80 transition-all shadow-sm"
                title="Activate new offline version without losing saved local data"
              >
                <RefreshCw className="w-3.5 h-3.5 text-amber-700" />
                <span className="hidden sm:inline">Update Ready</span>
              </button>
            )}

            {canInstall && onInstallApp && (
              <button
                type="button"
                onClick={onInstallApp}
                className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-semibold text-sky-800 bg-sky-50 border border-sky-200 hover:bg-sky-100 transition-all shadow-sm"
                title="Install BreatheWise app for offline access"
              >
                <Download className="w-3.5 h-3.5 text-sky-600" />
                <span className="hidden xl:inline">Install App</span>
              </button>
            )}

            {onOpenAlerts && (
              <button
                type="button"
                onClick={onOpenAlerts}
                className="relative p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-sky-700 hover:border-sky-300 hover:bg-sky-50 transition-all shadow-sm"
                aria-label={unreadAlertCount > 0 ? `Open pollution alerts (${unreadAlertCount} unread)` : 'Open pollution alerts'}
                title="Pollution alerts & preferences"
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
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-sky-600 to-teal-600 hover:from-sky-700 hover:to-teal-700 shadow-sm shadow-sky-600/25 transition-all transform active:scale-95"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Ask Gemini Advisor</span>
              <span className="sm:hidden">Advisor</span>
            </button>
          </div>
        </div>

        {/* Mobile Connectivity & Update Bar */}
        <div className="flex md:hidden items-center justify-between gap-2 pb-1.5 text-[11px]">
          <span
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full font-semibold border ${
              isOffline
                ? 'bg-amber-50 text-amber-900 border-amber-300'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
            }`}
          >
            {isOffline ? <WifiOff className="w-3 h-3 text-amber-600" /> : <Wifi className="w-3 h-3 text-emerald-600" />}
            <span>{isOffline ? 'Offline' : 'Online'}</span>
          </span>
          {lastUpdatedLabel && (
            <span className="text-slate-500 truncate">Last update: {lastUpdatedLabel}</span>
          )}
        </div>

        {/* Mobile Navigation bar */}
        <div className="flex lg:hidden overflow-x-auto py-2 border-t border-slate-100 gap-2 no-scrollbar">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                type="button"
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                  isActive
                    ? 'bg-sky-50 text-sky-700 border border-sky-200'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-sky-600' : 'text-slate-400'}`} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
};
