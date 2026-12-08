import { before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

describe('Role-Based Personalized Family Protection Plans Suite', () => {
  const mockLocalStorage = createMemoryStorage();

  let React: typeof import('react');
  let renderToStaticMarkup: typeof import('react-dom/server').renderToStaticMarkup;
  let buildFamilyProtectionPlans: typeof import('../../client/src/utils/familyProtectionPlans.js').buildFamilyProtectionPlans;
  let storageMod: typeof import('../../client/src/services/storage.js');
  let FamilyProtectionPlans: typeof import('../../client/src/components/profile/FamilyProtectionPlans.js').FamilyProtectionPlans;

  before(async () => {
    (globalThis as any).localStorage = mockLocalStorage;
    const clientRequire = createRequire(path.resolve(__dirname, '../../client/package.json'));
    React = clientRequire('react');
    renderToStaticMarkup = clientRequire('react-dom/server').renderToStaticMarkup;

    buildFamilyProtectionPlans = (await import('../../client/src/utils/familyProtectionPlans.js'))
      .buildFamilyProtectionPlans;
    storageMod = await import('../../client/src/services/storage.js');
    FamilyProtectionPlans = (await import('../../client/src/components/profile/FamilyProtectionPlans.js'))
      .FamilyProtectionPlans;
  });

  beforeEach(() => {
    mockLocalStorage.clear();
  });

  function buildAQ(pm25Values: number[], extra?: Partial<import('../../client/src/types/airQuality.js').AirQualityData>) {
    const startMs = Date.parse('2026-12-08T06:00:00Z');
    const times = pm25Values.map((_, i) => new Date(startMs + i * 3600 * 1000).toISOString().slice(0, 16));
    return {
      city: 'Delhi NCR',
      stateCountry: 'India',
      latitude: 28.6139,
      longitude: 77.209,
      current: {
        time: times[0] ?? '2026-12-08T06:00',
        pm2_5: pm25Values[0] ?? 110,
        pm10: (pm25Values[0] ?? 110) * 1.5,
      },
      hourly: {
        time: times,
        pm2_5: pm25Values,
        pm10: pm25Values.map((v) => Math.round(v * 1.5)),
        nitrogen_dioxide: Array(pm25Values.length).fill(55),
        ozone: Array(pm25Values.length).fill(45),
      },
      source: 'Open-Meteo Air Quality API',
      dataSourceNotice: 'Modeled dispersion estimate, not official CPCB sensors.',
      gridResolution: '~11 km',
      lastUpdated: '06:00 AM',
      retrievalTimestamp: 'Dec 8 at 06:00 AM',
      isCached: false,
      cacheAgeMinutes: 0,
      isStale: false,
      fetchedAtMs: Date.now(),
      isFallback: false,
      ...extra,
    };
  }

  it('generates tailored cards only for user-selected roles across all 5 categories and zero-role states', () => {
    const allRolesProfile = storageMod.sanitizeHouseholdProfile({
      cityName: 'Delhi NCR',
      hasChildren: true,
      hasElderly: true,
      hasAsthmaOrRespiratory: true,
      hasPets: true,
      commuteMode: 'two_wheeler',
      commuteDurationMinutes: 60,
      preferredDepartureTime: '08:30',
      roomSizeSqft: 200,
    });

    const severeAq = buildAQ(Array(24).fill(210));
    const allReport = buildFamilyProtectionPlans(allRolesProfile, severeAq);

    assert.equal(allReport.conditionTier, 'severe');
    assert.deepEqual(allReport.activeRoleIds, [
      'children_infants',
      'senior_citizens',
      'respiratory_adults',
      'daily_commuters',
      'household_pets',
    ]);
    assert.equal(allReport.plans.length, 5);
    for (const plan of allReport.plans) {
      assert.equal(plan.actions.length, 3);
      assert.deepEqual(
        plan.actions.map((a) => a.slot),
        ['Morning', 'Afternoon', 'Evening']
      );
    }

    // Verify clinical/medication/pet-mask/PII guardrails
    const allText = JSON.stringify(allReport).toLowerCase();
    assert.ok(!allText.includes('completely safe'));
    assert.ok(!allText.includes('dosage'));
    assert.ok(!allText.includes('inhaler'));
    assert.ok(!allText.includes('prescription'));
    assert.ok(allText.includes('never place human masks or tight respirators over a dog'));
    assert.ok(allReport.privacyAndScopeNotice.includes('no names, ages, or health records'));

    // Subset: only children + pets, WFH
    const subsetProfile = storageMod.sanitizeHouseholdProfile({
      hasChildren: true,
      hasElderly: false,
      hasAsthmaOrRespiratory: false,
      hasPets: true,
      commuteMode: 'wfh',
    });
    const moderateAq = buildAQ([70, 65, 50, 42, 40, 45, 55, 70, 80, 75, 65, 60]);
    const subsetReport = buildFamilyProtectionPlans(subsetProfile, moderateAq);
    assert.deepEqual(subsetReport.activeRoleIds, ['children_infants', 'household_pets']);
    assert.equal(subsetReport.forecastWindowLabel, '10:00 AM–12:00 PM');
    assert.ok(subsetReport.plans[0].actions[1].action.includes('10:00 AM–12:00 PM'));

    // Zero roles active (no vulnerability flags, no pets, WFH)
    const emptyRolesProfile = storageMod.sanitizeHouseholdProfile({
      hasChildren: false,
      hasElderly: false,
      hasAsthmaOrRespiratory: false,
      hasPets: false,
      commuteMode: 'wfh',
    });
    const emptyReport = buildFamilyProtectionPlans(emptyRolesProfile, moderateAq);
    assert.equal(emptyReport.plans.length, 0);
  });

  it('handles missing and stale pollution data with conservative non-fabricated precautions', () => {
    const profile = storageMod.sanitizeHouseholdProfile({
      hasChildren: true,
      hasElderly: true,
      hasAsthmaOrRespiratory: true,
      hasPets: true,
      commuteMode: 'metro_bus',
      commuteDurationMinutes: 45,
    });

    const missingReport = buildFamilyProtectionPlans(profile, null);
    assert.equal(missingReport.conditionTier, 'missing_or_stale');
    assert.equal(missingReport.currentPm25, null);
    assert.equal(missingReport.plans.length, 5);
    assert.ok(missingReport.plans[0].actions[1].action.toLowerCase().includes('refresh'));

    const emptyForecastAq = buildAQ([]);
    const emptyForecastReport = buildFamilyProtectionPlans(profile, emptyForecastAq);
    assert.equal(emptyForecastReport.conditionTier, 'elevated'); // currentPm25 fallback 110 is available, hourly missing -> safe adaptation
    assert.equal(emptyForecastReport.forecastWindowLabel, null);

    const staleAq = buildAQ([90, 80, 70, 60], { isStale: true });
    const staleReport = buildFamilyProtectionPlans(profile, staleAq);
    assert.equal(staleReport.conditionTier, 'missing_or_stale');
  });

  it('persists completed actions locally by day, recovers from corrupted storage, and renders SSR cards', () => {
    storageMod.toggleFamilyPlanItem('children_infants:morning', '2026-12-08');
    storageMod.toggleFamilyPlanItem('household_pets:evening', '2026-12-08');

    const saved = storageMod.getFamilyPlanCompleted('2026-12-08');
    assert.equal(saved['children_infants:morning'], true);
    assert.equal(saved['household_pets:evening'], true);

    // Other date key stays independent
    assert.deepEqual(storageMod.getFamilyPlanCompleted('2026-12-09'), {});

    // Toggle off
    storageMod.toggleFamilyPlanItem('children_infants:morning', '2026-12-08');
    const afterUntick = storageMod.getFamilyPlanCompleted('2026-12-08');
    assert.equal(afterUntick['children_infants:morning'], undefined);
    assert.equal(afterUntick['household_pets:evening'], true);

    // Corrupted JSON recovers cleanly
    mockLocalStorage.setItem('bw_family_plan_completed_2026-12-08', '{corrupted');
    assert.deepEqual(storageMod.getFamilyPlanCompleted('2026-12-08'), {});

    // Set real today completion and render FamilyProtectionPlans SSR
    storageMod.toggleFamilyPlanItem('children_infants:evening');
    const profile = storageMod.sanitizeHouseholdProfile({
      hasChildren: true,
      hasElderly: false,
      hasAsthmaOrRespiratory: false,
      hasPets: true,
      commuteMode: 'wfh',
    });
    const aq = buildAQ([150, 140, 130, 125, 130, 145, 160]);
    const html = renderToStaticMarkup(
      React.createElement(FamilyProtectionPlans, {
        profile,
        airQuality: aq,
        onNavigateTab: () => {},
        showProfileEditLink: true,
      })
    );
    assert.ok(html.includes('Role-Based Family Protection Plans'));
    assert.ok(html.includes('Children &amp; Infants Protection Plan'));
    assert.ok(html.includes('Household Pets Environmental Care Plan'));
    assert.ok(html.includes('1 / 6 completed today'));
    assert.ok(html.includes('aria-checked="true"'));
    assert.ok(!html.includes('Senior Citizens'));
  });
});
