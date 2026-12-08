import React, { useEffect, useState } from 'react';
import { Home, Users, Bike, Flame, ShieldCheck, Check, Save, Cigarette, Clock } from 'lucide-react';
import { HouseholdProfile } from '../../types/profile';
import { AirQualityData } from '../../types/airQuality';
import { markProfileConfirmed, sanitizeHouseholdProfile, saveStoredProfile } from '../../services/storage';
import { getDefaultDepartureTime } from '../../utils/commutePlanner';
import { Card } from '../common/Card';
import { FamilyProtectionPlans } from './FamilyProtectionPlans';
import { useI18n } from '../../i18n/I18nContext';

interface HouseholdFormProps {
  initialProfile: HouseholdProfile;
  onProfileUpdated: (profile: HouseholdProfile) => void;
  airQuality?: AirQualityData | null;
  onNavigateTab?: (tab: 'profile' | 'routine' | 'guide') => void;
}

export const HouseholdForm: React.FC<HouseholdFormProps> = ({
  initialProfile,
  onProfileUpdated,
  airQuality,
  onNavigateTab,
}) => {
  const { t } = useI18n();
  const [profile, setProfile] = useState<HouseholdProfile>(initialProfile);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    setProfile(initialProfile);
  }, [initialProfile]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const sanitized = sanitizeHouseholdProfile(profile);
    setProfile(sanitized);
    saveStoredProfile(sanitized);
    markProfileConfirmed();
    onProfileUpdated(sanitized);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2500);
  };

  return (
    <div className="space-y-6">
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/80 pb-4">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Home className="w-5 h-5 text-sky-600 shrink-0" />
            <span className="break-words">{t('profile.title')}</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1 break-words">
            {t('profile.subtitle')}
          </p>
        </div>

        <button
          type="submit"
          aria-live="polite"
          className="flex items-center justify-center gap-2 min-h-[40px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-teal-600 text-white font-bold text-xs shadow-md shadow-sky-600/20 hover:from-sky-700 hover:to-teal-700 transition-all self-start sm:self-auto shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
        >
          {savedToast ? (
            <>
              <Check className="w-4 h-4 text-emerald-200" />
              <span>{t('profile.saved')}</span>
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              <span>{t('profile.save')}</span>
            </>
          )}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Section 1: Family Vulnerability Composition */}
        <Card className="space-y-4">
          <div className="flex items-center gap-2 text-slate-900 font-bold text-sm border-b border-slate-100 pb-2">
            <Users className="w-4 h-4 text-sky-600 shrink-0" />
            <h3 className="break-words">{t('profile.secComposition')}</h3>
          </div>

          {/* Adults count stepper */}
          <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200/60">
            <div className="min-w-0">
              <span id="adults-stepper-label" className="text-xs font-semibold text-slate-800 block">{t('profile.adultsLabel')}</span>
              <span className="text-[11px] text-slate-500">{t('profile.adultsHint')}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0" role="group" aria-labelledby="adults-stepper-label">
              <button
                type="button"
                aria-label={t('profile.decreaseAdultsAria')}
                onClick={() => setProfile({ ...profile, adults: Math.max(1, (profile.adults ?? 2) - 1) })}
                className="w-9 h-9 rounded-lg bg-slate-200 text-slate-700 font-bold hover:bg-slate-300 transition-colors text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              >
                −
              </button>
              <span aria-live="polite" className="font-bold text-slate-900 w-6 text-center text-sm">{profile.adults ?? 2}</span>
              <button
                type="button"
                aria-label={t('profile.increaseAdultsAria')}
                onClick={() => setProfile({ ...profile, adults: Math.min(10, (profile.adults ?? 2) + 1) })}
                className="w-9 h-9 rounded-lg bg-slate-200 text-slate-700 font-bold hover:bg-slate-300 transition-colors text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              >
                +
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            <label htmlFor="profile-has-children" className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 hover:bg-slate-100/70 cursor-pointer transition-colors border border-slate-200/60">
              <div className="min-w-0">
                <span className="text-xs font-semibold text-slate-800 block">{t('profile.childrenLabel')}</span>
                <span className="text-[11px] text-slate-500 break-words">{t('profile.childrenHint')}</span>
              </div>
              <input
                id="profile-has-children"
                type="checkbox"
                checked={profile.hasChildren}
                onChange={(e) => setProfile({ ...profile, hasChildren: e.target.checked })}
                className="w-4 h-4 shrink-0 rounded text-sky-600 focus:ring-sky-500 border-slate-300"
              />
            </label>

            <label htmlFor="profile-has-elderly" className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 hover:bg-slate-100/70 cursor-pointer transition-colors border border-slate-200/60">
              <div className="min-w-0">
                <span className="text-xs font-semibold text-slate-800 block">{t('profile.elderlyLabel')}</span>
                <span className="text-[11px] text-slate-500 break-words">{t('profile.elderlyHint')}</span>
              </div>
              <input
                id="profile-has-elderly"
                type="checkbox"
                checked={profile.hasElderly}
                onChange={(e) => setProfile({ ...profile, hasElderly: e.target.checked })}
                className="w-4 h-4 shrink-0 rounded text-sky-600 focus:ring-sky-500 border-slate-300"
              />
            </label>

            <label htmlFor="profile-has-asthma" className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 hover:bg-slate-100/70 cursor-pointer transition-colors border border-slate-200/60">
              <div className="min-w-0">
                <span className="text-xs font-semibold text-slate-800 block">{t('profile.asthmaLabel')}</span>
                <span className="text-[11px] text-slate-500 break-words">{t('profile.asthmaHint')}</span>
              </div>
              <input
                id="profile-has-asthma"
                type="checkbox"
                checked={profile.hasAsthmaOrRespiratory}
                onChange={(e) => setProfile({ ...profile, hasAsthmaOrRespiratory: e.target.checked })}
                className="w-4 h-4 shrink-0 rounded text-sky-600 focus:ring-sky-500 border-slate-300"
              />
            </label>

            <label htmlFor="profile-has-pets" className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 hover:bg-slate-100/70 cursor-pointer transition-colors border border-slate-200/60">
              <div className="min-w-0">
                <span className="text-xs font-semibold text-slate-800 block">{t('profile.petsLabel')}</span>
                <span className="text-[11px] text-slate-500 break-words">{t('profile.petsHint')}</span>
              </div>
              <input
                id="profile-has-pets"
                type="checkbox"
                checked={profile.hasPets}
                onChange={(e) => setProfile({ ...profile, hasPets: e.target.checked })}
                className="w-4 h-4 shrink-0 rounded text-sky-600 focus:ring-sky-500 border-slate-300"
              />
            </label>
          </div>
        </Card>

        {/* Section 2: Commute & Travel Habits */}
        <Card className="space-y-4">
          <div className="flex items-center gap-2 text-slate-900 font-bold text-sm border-b border-slate-100 pb-2">
            <Bike className="w-4 h-4 text-sky-600 shrink-0" />
            <h3>{t('profile.secCommute')}</h3>
          </div>

          <div className="space-y-3">
            <div>
              <label htmlFor="household-commute-mode" className="text-xs font-semibold text-slate-700 block mb-1.5">
                {t('profile.commuteModeLabel')}
              </label>
              <select
                id="household-commute-mode"
                value={profile.commuteMode}
                onChange={(e) => setProfile({ ...profile, commuteMode: e.target.value as HouseholdProfile['commuteMode'] })}
                className="w-full text-xs p-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
              >
                <option value="two_wheeler">{t('profile.modeTwoWheeler')}</option>
                <option value="open_auto">{t('profile.modeOpenAuto')}</option>
                <option value="walking_cycling">{t('profile.modeWalkCycle')}</option>
                <option value="metro_bus">{t('profile.modeMetroBus')}</option>
                <option value="car_cab">{t('profile.modeCarCab')}</option>
                <option value="wfh">{t('profile.modeWfh')}</option>
              </select>
            </div>

            <div>
              <label htmlFor="household-commute-timing" className="text-xs font-semibold text-slate-700 block mb-1.5 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                <span>{t('profile.commuteTimingLabel')}</span>
              </label>
              <select
                id="household-commute-timing"
                value={profile.commuteTiming ?? 'morning'}
                onChange={(e) => setProfile({ ...profile, commuteTiming: e.target.value as HouseholdProfile['commuteTiming'] })}
                className="w-full text-xs p-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
              >
                <option value="early_morning">{t('profile.timingEarly')}</option>
                <option value="morning">{t('profile.timingMorning')}</option>
                <option value="midday">{t('profile.timingMidday')}</option>
                <option value="evening">{t('profile.timingEvening')}</option>
                <option value="night">{t('profile.timingNight')}</option>
                <option value="flexible">{t('profile.timingFlexible')}</option>
              </select>
            </div>

            <div>
              <label htmlFor="household-departure-time" className="text-xs font-semibold text-slate-700 block mb-1.5">
                {t('profile.departureTimeLabel')}
              </label>
              <input
                id="household-departure-time"
                type="time"
                value={profile.preferredDepartureTime ?? getDefaultDepartureTime(profile.commuteTiming)}
                onChange={(e) => setProfile({ ...profile, preferredDepartureTime: e.target.value || undefined })}
                className="w-full text-xs p-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
              />
            </div>

            <div>
              <label htmlFor="household-commute-duration" className="text-xs font-semibold text-slate-700 block mb-1.5">
                {t('profile.durationLabel')} <strong className="text-sky-700">{profile.commuteDurationMinutes} {t('profile.mins')}</strong>
              </label>
              <input
                id="household-commute-duration"
                type="range"
                min="0"
                max="180"
                step="5"
                value={Number.isFinite(profile.commuteDurationMinutes) ? profile.commuteDurationMinutes : 45}
                onChange={(e) => {
                  const parsed = Number.parseInt(e.target.value, 10);
                  setProfile({
                    ...profile,
                    commuteDurationMinutes: Number.isFinite(parsed) ? Math.min(240, Math.max(0, parsed)) : 0,
                  });
                }}
                className="w-full accent-sky-600"
              />
            </div>

            <div>
              <label htmlFor="household-home-type" className="text-xs font-semibold text-slate-700 block mb-1.5">
                {t('profile.dwellingLabel')}
              </label>
              <select
                id="household-home-type"
                value={profile.homeType}
                onChange={(e) => setProfile({ ...profile, homeType: e.target.value as HouseholdProfile['homeType'] })}
                className="w-full text-xs p-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
              >
                <option value="apartment">{t('profile.dwellingApt')}</option>
                <option value="floor_builder">{t('profile.dwellingBuilder')}</option>
                <option value="independent_house">{t('profile.dwellingIndependent')}</option>
              </select>
            </div>
          </div>
        </Card>

        {/* Section 3: Kitchen & Indoor Sources */}
        <Card className="space-y-4">
          <div className="flex items-center gap-2 text-slate-900 font-bold text-sm border-b border-slate-100 pb-2">
            <Flame className="w-4 h-4 text-sky-600 shrink-0" />
            <h3>{t('profile.secKitchen')}</h3>
          </div>

          <div className="space-y-3">
            <div>
              <label htmlFor="household-cooking-fuel" className="text-xs font-semibold text-slate-700 block mb-1.5">
                {t('profile.cookingFuelLabel')}
              </label>
              <select
                id="household-cooking-fuel"
                value={profile.cookingFuel}
                onChange={(e) => setProfile({ ...profile, cookingFuel: e.target.value as HouseholdProfile['cookingFuel'] })}
                className="w-full text-xs p-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
              >
                <option value="lpg">{t('profile.fuelLpg')}</option>
                <option value="induction">{t('profile.fuelInduction')}</option>
                <option value="biomass_chulha">{t('profile.fuelBiomass')}</option>
                <option value="kerosene">{t('profile.fuelKerosene')}</option>
              </select>
            </div>

            <label htmlFor="profile-has-exhaust" className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 hover:bg-slate-100/70 cursor-pointer transition-colors border border-slate-200/60">
              <div className="min-w-0">
                <span className="text-xs font-semibold text-slate-800 block">{t('profile.exhaustLabel')}</span>
                <span className="text-[11px] text-slate-500 break-words">{t('profile.exhaustHint')}</span>
              </div>
              <input
                id="profile-has-exhaust"
                type="checkbox"
                checked={profile.hasKitchenExhaust}
                onChange={(e) => setProfile({ ...profile, hasKitchenExhaust: e.target.checked })}
                className="w-4 h-4 shrink-0 rounded text-sky-600 focus:ring-sky-500 border-slate-300"
              />
            </label>

            <div>
              <label htmlFor="household-ventilation-habit" className="text-xs font-semibold text-slate-700 block mb-1.5">
                {t('profile.ventHabitLabel')}
              </label>
              <select
                id="household-ventilation-habit"
                value={profile.ventilationHabit}
                onChange={(e) => setProfile({ ...profile, ventilationHabit: e.target.value as HouseholdProfile['ventilationHabit'] })}
                className="w-full text-xs p-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
              >
                <option value="windows_afternoon">{t('profile.ventAfternoon')}</option>
                <option value="windows_morning">{t('profile.ventMorning')}</option>
                <option value="windows_open_always">{t('profile.ventAlways')}</option>
                <option value="windows_closed">{t('profile.ventClosed')}</option>
              </select>
            </div>

            <div>
              <label htmlFor="household-room-size" className="text-xs font-semibold text-slate-700 block mb-1.5">
                {t('profile.roomSizeLabel')} <span className="font-normal text-slate-400">{t('profile.roomSizeOpt')}</span>
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="household-room-size"
                  type="number"
                  min="50"
                  max="5000"
                  step="10"
                  placeholder="e.g. 200"
                  value={profile.roomSizeSqft ?? ''}
                  onChange={(e) => {
                    const rawVal = e.target.value;
                    if (!rawVal) {
                      setProfile({ ...profile, roomSizeSqft: undefined });
                      return;
                    }
                    const parsed = Number.parseInt(rawVal, 10);
                    setProfile({
                      ...profile,
                      roomSizeSqft: Number.isFinite(parsed) && parsed > 0 ? Math.min(10000, parsed) : undefined,
                    });
                  }}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                />
                <span className="text-xs text-slate-500 shrink-0">{t('profile.sqftUnit')}</span>
              </div>
              {typeof profile.roomSizeSqft === 'number' && profile.roomSizeSqft >= 50 && (
                <p className="text-[11px] text-teal-700 mt-1 break-words">
                  {t('profile.cadrRecommendation', { cadr: Math.ceil(profile.roomSizeSqft * 1.55) })}
                </p>
              )}
            </div>
          </div>
        </Card>

        {/* Section 4: Indoor Smoke Sources */}
        <Card className="space-y-4">
          <div className="flex items-center gap-2 text-slate-900 font-bold text-sm border-b border-slate-100 pb-2">
            <Cigarette className="w-4 h-4 text-sky-600 shrink-0" />
            <h3>{t('profile.secSmoke')}</h3>
          </div>
          <p className="text-xs text-slate-500 break-words">
            {t('profile.smokeIntro')}
          </p>

          <div className="space-y-2.5">
            <label htmlFor="profile-has-incense" className="flex items-center justify-between gap-3 p-3 rounded-xl bg-amber-50 hover:bg-amber-100/70 cursor-pointer transition-colors border border-amber-200/70">
              <div className="min-w-0">
                <span className="text-xs font-semibold text-slate-800 block">{t('profile.incenseLabel')}</span>
                <span className="text-[11px] text-slate-500 break-words">{t('profile.incenseHint')}</span>
              </div>
              <input
                id="profile-has-incense"
                type="checkbox"
                checked={profile.hasIncenseBurning}
                onChange={(e) => setProfile({ ...profile, hasIncenseBurning: e.target.checked })}
                className="w-4 h-4 shrink-0 rounded text-amber-600 focus:ring-amber-500 border-slate-300"
              />
            </label>

            <label htmlFor="profile-has-smoking" className="flex items-center justify-between gap-3 p-3 rounded-xl bg-amber-50 hover:bg-amber-100/70 cursor-pointer transition-colors border border-amber-200/70">
              <div className="min-w-0">
                <span className="text-xs font-semibold text-slate-800 block">{t('profile.smokingLabel')}</span>
                <span className="text-[11px] text-slate-500 break-words">{t('profile.smokingHint')}</span>
              </div>
              <input
                id="profile-has-smoking"
                type="checkbox"
                checked={profile.hasIndoorSmoking}
                onChange={(e) => setProfile({ ...profile, hasIndoorSmoking: e.target.checked })}
                className="w-4 h-4 shrink-0 rounded text-amber-600 focus:ring-amber-500 border-slate-300"
              />
            </label>

            {(profile.hasIncenseBurning || profile.hasIndoorSmoking) && (
              <div>
                <label htmlFor="household-other-smoke" className="text-xs font-semibold text-slate-700 block mb-1.5">
                  {t('profile.otherSmokeLabel')} <span className="font-normal text-slate-400">{t('profile.optionalWord')}</span>
                </label>
                <input
                  id="household-other-smoke"
                  type="text"
                  placeholder={t('profile.otherSmokePlaceholder')}
                  value={profile.indoorSmokeSources ?? ''}
                  onChange={(e) =>
                    setProfile({ ...profile, indoorSmokeSources: e.target.value || undefined })
                  }
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                />
              </div>
            )}
          </div>
        </Card>

        {/* Section 5: Protective Equipment Available */}
        <Card className="space-y-4 md:col-span-2">
          <div className="flex items-center gap-2 text-slate-900 font-bold text-sm border-b border-slate-100 pb-2">
            <ShieldCheck className="w-4 h-4 text-sky-600 shrink-0" />
            <h3>{t('profile.secEquipment')}</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-3">
              <label htmlFor="profile-has-purifier" className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 hover:bg-slate-100/70 cursor-pointer transition-colors border border-slate-200/60">
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-slate-800 block">{t('profile.purifierLabel')}</span>
                  <span className="text-[11px] text-slate-500 break-words">{t('profile.purifierHint')}</span>
                </div>
                <input
                  id="profile-has-purifier"
                  type="checkbox"
                  checked={profile.hasAirPurifier}
                  onChange={(e) => setProfile({ ...profile, hasAirPurifier: e.target.checked })}
                  className="w-4 h-4 shrink-0 rounded text-sky-600 focus:ring-sky-500 border-slate-300"
                />
              </label>

              {profile.hasAirPurifier && (
                <div className="pl-3 border-l-2 border-sky-300 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span id="purifiers-stepper-label" className="text-slate-700 font-medium">{t('profile.purifierCountLabel')}</span>
                    <div className="flex items-center gap-2 shrink-0" role="group" aria-labelledby="purifiers-stepper-label">
                      <button
                        type="button"
                        aria-label={t('profile.decreasePurifiersAria')}
                        onClick={() =>
                          setProfile({
                            ...profile,
                            purifierCount: Math.max(1, (Number.isFinite(profile.purifierCount) ? profile.purifierCount : 1) - 1),
                          })
                        }
                        className="w-9 h-9 rounded-lg bg-slate-200 text-slate-700 font-bold hover:bg-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                      >
                        -
                      </button>
                      <span aria-live="polite" className="font-bold text-slate-900 w-5 text-center">
                        {Number.isFinite(profile.purifierCount) ? Math.max(1, profile.purifierCount) : 1}
                      </span>
                      <button
                        type="button"
                        aria-label={t('profile.increasePurifiersAria')}
                        onClick={() =>
                          setProfile({
                            ...profile,
                            purifierCount: Math.min(20, (Number.isFinite(profile.purifierCount) ? profile.purifierCount : 1) + 1),
                          })
                        }
                        className="w-9 h-9 rounded-lg bg-slate-200 text-slate-700 font-bold hover:bg-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <label htmlFor="profile-has-hepa" className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      id="profile-has-hepa"
                      type="checkbox"
                      checked={profile.hasHEPAFilter}
                      onChange={(e) => setProfile({ ...profile, hasHEPAFilter: e.target.checked })}
                      className="w-3.5 h-3.5 rounded text-sky-600 focus:ring-sky-500"
                    />
                    <span>{t('profile.hepaLabel')}</span>
                  </label>
                </div>
              )}
            </div>

            <div className="space-y-3">
              <label htmlFor="profile-has-n95" className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 hover:bg-slate-100/70 cursor-pointer transition-colors border border-slate-200/60">
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-slate-800 block">{t('profile.n95Label')}</span>
                  <span className="text-[11px] text-slate-500 break-words">{t('profile.n95Hint')}</span>
                </div>
                <input
                  id="profile-has-n95"
                  type="checkbox"
                  checked={profile.hasN95Masks}
                  onChange={(e) => setProfile({ ...profile, hasN95Masks: e.target.checked })}
                  className="w-4 h-4 shrink-0 rounded text-sky-600 focus:ring-sky-500 border-slate-300"
                />
              </label>
            </div>
          </div>
        </Card>
      </div>
    </form>

    <FamilyProtectionPlans
      profile={profile}
      airQuality={airQuality}
      onNavigateTab={onNavigateTab}
    />
    </div>
  );
};
