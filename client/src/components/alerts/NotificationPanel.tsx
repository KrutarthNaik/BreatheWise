import React, { useEffect, useState } from 'react';
import {
  Bell,
  X,
  Check,
  CheckCheck,
  Trash2,
  Sliders,
  AlertTriangle,
  Info,
  ShieldAlert,
  Clock,
  BellOff,
} from 'lucide-react';
import { AlertPreferences, PollutionAlert } from '../../types/alerts';
import { BrowserNotificationPermission } from '../../services/alerts';
import { formatTimeAgo } from '../../utils/formatters';
import { useI18n } from '../../i18n/I18nContext';

interface NotificationPanelProps {
  isOpen: boolean;
  onClose: () => void;
  alerts: PollutionAlert[];
  preferences: AlertPreferences;
  browserPermission: BrowserNotificationPermission;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onDismissAlert: (id: string) => void;
  onClearAll: () => void;
  onUpdatePreferences: (updated: AlertPreferences) => void;
  onRequestBrowserPermission: () => void;
}

export const NotificationPanel: React.FC<NotificationPanelProps> = ({
  isOpen,
  onClose,
  alerts,
  preferences,
  browserPermission,
  onMarkRead,
  onMarkAllRead,
  onDismissAlert,
  onClearAll,
  onUpdatePreferences,
  onRequestBrowserPermission,
}) => {
  const { t } = useI18n();
  const [view, setView] = useState<'alerts' | 'preferences'>('alerts');

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const unreadCount = alerts.filter((a) => !a.isRead).length;

  const severityStyles: Record<PollutionAlert['severity'], { border: string; badge: string; label: string }> = {
    critical: {
      border: 'border-l-4 border-l-rose-500 border-rose-200/80 bg-rose-50/30',
      badge: 'bg-rose-100 text-rose-800 border-rose-200',
      label: 'High Alert',
    },
    warning: {
      border: 'border-l-4 border-l-amber-500 border-amber-200/80 bg-amber-50/20',
      badge: 'bg-amber-100 text-amber-800 border-amber-200',
      label: 'Advisory',
    },
    info: {
      border: 'border-l-4 border-l-teal-500 border-teal-200/80 bg-teal-50/20',
      badge: 'bg-teal-100 text-teal-800 border-teal-200',
      label: 'Window Reminder',
    },
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-sm animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-label="Pollution Alerts and Preferences"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg bg-bw-surface h-[100dvh] shadow-bw-floating flex flex-col border-l border-bw-border overflow-hidden">
        {/* Header */}
        <div className="p-3.5 sm:p-4 border-b border-bw-border flex items-center justify-between gap-2 bg-bw-accent-soft/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-bw-accent flex items-center justify-center text-white shadow-sm shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-bw-ink">{t('alerts.title')}</h3>
              <p className="text-[11px] text-bw-subtle truncate">
                {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'} • Local deterministic engine
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center p-1.5 rounded-lg text-bw-subtle hover:text-bw-ink hover:bg-bw-muted transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bw-accent"
            aria-label={t('alerts.closeAria')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* View Switcher */}
        <div className="px-3 sm:px-4 py-2.5 border-b border-bw-border bg-bw-muted/70 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex bg-bw-surface border border-bw-border p-1 rounded-[12px] text-xs">
            <button
              type="button"
              onClick={() => setView('alerts')}
              className={`min-h-[32px] px-3 py-1 rounded-[9px] font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bw-accent ${
                view === 'alerts' ? 'bg-bw-accent text-white shadow-sm font-bold' : 'text-bw-secondary hover:text-bw-ink'
              }`}
            >
              {t('alerts.tabAlerts', { count: alerts.length })}
            </button>
            <button
              type="button"
              onClick={() => setView('preferences')}
              className={`min-h-[32px] px-3 py-1 rounded-[9px] font-semibold transition-all flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bw-accent ${
                view === 'preferences'
                  ? 'bg-bw-accent text-white shadow-sm font-bold'
                  : 'text-bw-secondary hover:text-bw-ink'
              }`}
            >
              <Sliders className="w-3 h-3" />
              <span>{t('alerts.tabPrefs')}</span>
            </button>
          </div>

          {view === 'alerts' && alerts.length > 0 && (
            <div className="flex items-center flex-wrap gap-1.5 text-[11px]">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-semibold flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                >
                  <CheckCheck className="w-3 h-3 text-teal-600" />
                  <span>{t('alerts.markAllRead')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClearAll}
                className="min-h-[32px] px-2.5 py-1 rounded-lg border border-rose-200 bg-white text-rose-700 hover:bg-rose-50 font-semibold flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
              >
                <Trash2 className="w-3 h-3" />
                <span>{t('alerts.clearAll')}</span>
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-4 space-y-3 bg-bw-canvas/85">
          {view === 'alerts' ? (
            alerts.length === 0 ? (
              <div className="py-12 px-4 text-center bg-white rounded-2xl border border-slate-200/80 space-y-2">
                <BellOff className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-xs font-bold text-slate-700">{t('alerts.emptyTitle')}</p>
                <p className="text-[11px] text-slate-500 max-w-xs mx-auto leading-relaxed">
                  {t('alerts.emptyBody')}
                </p>
              </div>
            ) : (
              alerts.map((alert) => {
                const style = severityStyles[alert.severity];
                return (
                  <div
                    key={alert.id}
                    className={`rounded-2xl border p-3.5 bg-white shadow-sm space-y-2 transition-opacity ${
                      style.border
                    } ${alert.isRead ? 'opacity-75' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${style.badge}`}>
                          {style.label}
                        </span>
                        {alert.isSimulated ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                            SIMULATED DEMO — Not a real-world warning
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                            Modeled Estimate
                          </span>
                        )}
                        {alert.metricLabel && (
                          <span className="text-[10px] font-mono text-slate-500">{alert.metricLabel}</span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 font-mono shrink-0">
                        {formatTimeAgo(alert.createdAt)}
                      </span>
                    </div>

                    <h4 className="text-xs font-bold text-slate-900 leading-snug">{alert.title}</h4>
                    <p className="text-[11px] text-slate-600 leading-relaxed">{alert.message}</p>

                    {alert.actionHint && (
                      <div className="p-2 rounded-lg bg-slate-50 border border-slate-100 text-[11px] text-slate-700 flex items-start gap-1.5">
                        <ShieldAlert className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
                        <span>{alert.actionHint}</span>
                      </div>
                    )}

                    <div className="pt-1 flex items-center justify-end gap-2 text-[11px]">
                      {!alert.isRead && (
                        <button
                          type="button"
                          onClick={() => onMarkRead(alert.id)}
                          className="px-2.5 py-1 rounded-lg bg-bw-accent-soft text-bw-accent-strong border border-teal-200 hover:bg-teal-100/70 font-semibold flex items-center gap-1"
                        >
                          <Check className="w-3 h-3" />
                          <span>{t('alerts.markRead')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDismissAlert(alert.id)}
                        className="px-2.5 py-1 rounded-lg bg-white text-slate-600 border border-slate-200 hover:text-rose-700 hover:border-rose-200 font-semibold"
                      >
                        {t('alerts.dismiss')}
                      </button>
                    </div>
                  </div>
                );
              })
            )
          ) : (
            <div className="space-y-4 text-xs">
              {/* Master Enable */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 space-y-3">
                <label htmlFor="alert-pref-master" className="flex items-center justify-between cursor-pointer gap-2">
                  <div>
                    <span className="font-bold text-slate-900 block">{t('alerts.enableLabel')}</span>
                    <span className="text-[11px] text-slate-500">{t('alerts.enableHint')}</span>
                  </div>
                  <input
                    id="alert-pref-master"
                    type="checkbox"
                    checked={preferences.enabled}
                    onChange={(e) => onUpdatePreferences({ ...preferences, enabled: e.target.checked })}
                    className="w-4 h-4 shrink-0 rounded text-sky-600 focus:ring-sky-500"
                  />
                </label>

                <div className="border-t border-slate-100 pt-3 space-y-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                    {t('alerts.categoriesHeading')}
                  </span>
                  {[
                    { key: 'severeAqiEnabled' as const, label: 'Severe AQI alerts (active AQI standard)' },
                    { key: 'vulnerablePrecautionsEnabled' as const, label: 'Vulnerable household & commute precautions' },
                    { key: 'forecastWorseningEnabled' as const, label: 'Forecast worsening alerts (next 12 hours)' },
                    { key: 'lowerPollutionWindowEnabled' as const, label: 'Lower-PM2.5 outdoor window reminders' },
                  ].map((item) => (
                    <label key={item.key} htmlFor={`alert-cat-${item.key}`} className="flex items-center justify-between py-1 cursor-pointer gap-2">
                      <span className="text-slate-700">{item.label}</span>
                      <input
                        id={`alert-cat-${item.key}`}
                        type="checkbox"
                        checked={preferences[item.key]}
                        onChange={(e) => onUpdatePreferences({ ...preferences, [item.key]: e.target.checked })}
                        className="w-4 h-4 shrink-0 rounded text-sky-600 focus:ring-sky-500"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* Thresholds & Cooldown */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 space-y-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                  {t('alerts.thresholdsHeading')}
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label htmlFor="alert-naqi-threshold" className="text-[11px] font-semibold text-slate-700 block mb-1">
                      Indian NAQI ≥
                    </label>
                    <select
                      id="alert-naqi-threshold"
                      value={preferences.indianAqiThreshold}
                      onChange={(e) =>
                        onUpdatePreferences({ ...preferences, indianAqiThreshold: Number(e.target.value) })
                      }
                      className="w-full p-2 rounded-lg border border-slate-200 bg-white text-xs"
                    >
                      <option value={101}>101 (Moderate)</option>
                      <option value={201}>201 (Poor)</option>
                      <option value={301}>301 (Very Poor)</option>
                      <option value={401}>401 (Severe)</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="alert-us-threshold" className="text-[11px] font-semibold text-slate-700 block mb-1">
                      US EPA AQI ≥
                    </label>
                    <select
                      id="alert-us-threshold"
                      value={preferences.usAqiThreshold}
                      onChange={(e) =>
                        onUpdatePreferences({ ...preferences, usAqiThreshold: Number(e.target.value) })
                      }
                      className="w-full p-2 rounded-lg border border-slate-200 bg-white text-xs"
                    >
                      <option value={101}>101 (USG)</option>
                      <option value={151}>151 (Unhealthy)</option>
                      <option value={201}>201 (Very Unhealthy)</option>
                      <option value={301}>301 (Hazardous)</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="alert-eu-threshold" className="text-[11px] font-semibold text-slate-700 block mb-1">
                      European EAQI ≥
                    </label>
                    <select
                      id="alert-eu-threshold"
                      value={preferences.euAqiThreshold}
                      onChange={(e) =>
                        onUpdatePreferences({ ...preferences, euAqiThreshold: Number(e.target.value) })
                      }
                      className="w-full p-2 rounded-lg border border-slate-200 bg-white text-xs"
                    >
                      <option value={41}>41 (Moderate)</option>
                      <option value={61}>61 (Poor)</option>
                      <option value={81}>81 (Very Poor)</option>
                      <option value={100}>100 (Ext. Poor)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="alert-cooldown" className="text-[11px] font-semibold text-slate-700 block mb-1">
                    {t('alerts.cooldownLabel')}
                  </label>
                  <select
                    id="alert-cooldown"
                    value={preferences.cooldownMinutes}
                    onChange={(e) =>
                      onUpdatePreferences({ ...preferences, cooldownMinutes: Number(e.target.value) })
                    }
                    className="w-full p-2 rounded-lg border border-slate-200 bg-white text-xs"
                  >
                    <option value={60}>60 minutes</option>
                    <option value={180}>3 hours (Recommended)</option>
                    <option value={360}>6 hours</option>
                    <option value={720}>12 hours</option>
                  </select>
                </div>
              </div>

              {/* Quiet Hours */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 space-y-3">
                <label htmlFor="alert-quiet-enabled" className="flex items-center justify-between cursor-pointer gap-2">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-sky-600 shrink-0" />
                    <div>
                      <span className="font-bold text-slate-900 block">{t('alerts.quietHours')}</span>
                      <span className="text-[11px] text-slate-500">
                        Suppresses browser notifications &amp; non-urgent window reminders
                      </span>
                    </div>
                  </div>
                  <input
                    id="alert-quiet-enabled"
                    type="checkbox"
                    checked={preferences.quietHoursEnabled}
                    onChange={(e) => onUpdatePreferences({ ...preferences, quietHoursEnabled: e.target.checked })}
                    className="w-4 h-4 shrink-0 rounded text-sky-600 focus:ring-sky-500"
                  />
                </label>

                {preferences.quietHoursEnabled && (
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <label htmlFor="alert-quiet-start" className="text-[11px] font-semibold text-slate-700 block mb-1">
                        {t('alerts.quietStart')}
                      </label>
                      <input
                        id="alert-quiet-start"
                        type="time"
                        value={preferences.quietHoursStart}
                        onChange={(e) => onUpdatePreferences({ ...preferences, quietHoursStart: e.target.value })}
                        className="w-full p-2 rounded-lg border border-slate-200 text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="alert-quiet-end" className="text-[11px] font-semibold text-slate-700 block mb-1">
                        {t('alerts.quietEnd')}
                      </label>
                      <input
                        id="alert-quiet-end"
                        type="time"
                        value={preferences.quietHoursEnd}
                        onChange={(e) => onUpdatePreferences({ ...preferences, quietHoursEnd: e.target.value })}
                        className="w-full p-2 rounded-lg border border-slate-200 text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Optional Browser Notifications */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-slate-900 block">{t('alerts.browserTitle')}</span>
                    <span className="text-[11px] text-slate-500">
                      Only triggered after explicit permission; simulated demo alerts are never sent.
                    </span>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                      browserPermission === 'granted'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : browserPermission === 'denied'
                        ? 'bg-rose-50 text-rose-800 border-rose-200'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {browserPermission === 'granted'
                      ? 'Granted'
                      : browserPermission === 'denied'
                      ? 'Denied'
                      : browserPermission === 'default'
                      ? 'Not Requested'
                      : 'Unsupported'}
                  </span>
                </div>

                {browserPermission === 'denied' ? (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      Browser notification permission is blocked in your browser site settings. In-app alerts above continue working normally.
                    </span>
                  </div>
                ) : browserPermission === 'unsupported' ? (
                  <p className="text-[11px] text-slate-500">
                    This browser context does not support the Notification API. In-app alerts remain active.
                  </p>
                ) : browserPermission === 'granted' ? (
                  <label className="flex items-center justify-between pt-1 cursor-pointer">
                    <span className="text-slate-700">Send OS notifications for new real-world modeled alerts</span>
                    <input
                      type="checkbox"
                      checked={preferences.browserNotificationsEnabled}
                      onChange={(e) =>
                        onUpdatePreferences({ ...preferences, browserNotificationsEnabled: e.target.checked })
                      }
                      className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500"
                    />
                  </label>
                ) : (
                  <button
                    type="button"
                    onClick={onRequestBrowserPermission}
                    className="w-full py-2 px-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-800 font-bold text-xs hover:bg-sky-100 transition-colors"
                  >
                    {t('alerts.enableBrowserBtn')}
                  </button>
                )}
              </div>

              {/* Mandatory Closed-App Browser Limitation Disclosure */}
              <div className="p-3 rounded-xl bg-sky-50/80 border border-sky-200/80 text-[11px] text-sky-950 flex items-start gap-2 leading-relaxed">
                <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                <span>
                  <strong>{t('alerts.browserLimitPrefix')}</strong> Alerts are evaluated locally while BreatheWise is open in a browser tab or installed window. Because BreatheWise uses no cloud push server, background monitoring and notifications are not guaranteed when the application is closed.
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
