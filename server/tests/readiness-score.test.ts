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

describe('Household Clean-Air Readiness Score Suite', () => {
  const mockLocalStorage = createMemoryStorage();

  let React: typeof import('react');
  let renderToStaticMarkup: typeof import('react-dom/server').renderToStaticMarkup;
  let calculateHouseholdReadiness: typeof import('../../client/src/utils/readinessScore.js').calculateHouseholdReadiness;
  let storageMod: typeof import('../../client/src/services/storage.js');
  let DEFAULT_HOUSEHOLD_PROFILE: typeof import('../../client/src/types/profile.js').DEFAULT_HOUSEHOLD_PROFILE;
  let CleanAirReadinessCard: typeof import('../../client/src/components/dashboard/CleanAirReadinessCard.js').CleanAirReadinessCard;

  before(async () => {
    (globalThis as any).localStorage = mockLocalStorage;
    const clientRequire = createRequire(path.resolve(__dirname, '../../client/package.json'));
    React = clientRequire('react');
    renderToStaticMarkup = clientRequire('react-dom/server').renderToStaticMarkup;

    calculateHouseholdReadiness = (await import('../../client/src/utils/readinessScore.js')).calculateHouseholdReadiness;
    storageMod = await import('../../client/src/services/storage.js');
    DEFAULT_HOUSEHOLD_PROFILE = (await import('../../client/src/types/profile.js')).DEFAULT_HOUSEHOLD_PROFILE;
    CleanAirReadinessCard = (await import('../../client/src/components/dashboard/CleanAirReadinessCard.js')).CleanAirReadinessCard;
  });

  beforeEach(() => {
    mockLocalStorage.clear();
  });

  it('enforces exact 0 and 100 boundaries and awards points only for explicitly recorded actions', () => {
    // Default unconfirmed profile + uncompleted seed logs -> 0/100
    const initialSeeds = storageMod.getStoredImpactLogs();
    assert.ok(initialSeeds.length >= 3);
    assert.equal(storageMod.getIsProfileConfirmed(), false);

    const zeroReport = calculateHouseholdReadiness({
      profile: DEFAULT_HOUSEHOLD_PROFILE,
      isProfileConfirmed: false,
      guideAcknowledged: {},
      routineCompleted: {},
      impactLogs: initialSeeds,
    });
    assert.equal(zeroReport.totalScore, 0);
    assert.equal(zeroReport.recordedPositiveCount, 0);
    assert.equal(zeroReport.confirmedNegativeCount, 0);
    assert.ok(zeroReport.missingInfoCount >= 10);
    assert.ok(zeroReport.disclaimer.includes('Product-defined preparedness indicator only'));

    // Fully recorded household readiness -> 100/100 (25 per category)
    const maxReport = calculateHouseholdReadiness({
      profile: {
        ...DEFAULT_HOUSEHOLD_PROFILE,
        roomSizeSqft: 220,
        preferredDepartureTime: '11:00',
        hasAirPurifier: true,
        purifierCount: 2,
        hasHEPAFilter: true,
        hasN95Masks: true,
        cookingFuel: 'induction',
        hasKitchenExhaust: true,
        hasIncenseBurning: false,
        hasIndoorSmoking: false,
        ventilationHabit: 'windows_afternoon',
      },
      isProfileConfirmed: true,
      guideAcknowledged: {
        ventilation: true,
        'source-control': true,
        'damp-dusting': true,
        'kitchen-exhaust': true,
        'hepa-sizing': true,
        'corsi-box': true,
      },
      routineCompleted: {
        'Morning-0': true,
        'Morning-1': true,
        'Afternoon-0': true,
        'Afternoon-1': true,
        'Evening-0': true,
      },
      impactLogs: [
        {
          id: 'user-1',
          timestamp: '08:00 AM',
          category: 'personal_exposure_reduction',
          title: 'Wore fitted N95 on commute',
          description: 'Commute shield',
          estimatedMetric: 'Qualitative',
          badge: 'Personal Shield',
          isCompleted: false,
          impactType: 'qualitative',
        },
        {
          id: 'user-2',
          timestamp: '09:00 AM',
          category: 'community_emission_reduction',
          title: 'Took metro transit instead of car',
          description: 'Clean transit',
          estimatedMetric: 'Qualitative',
          badge: 'Emission Reduction',
          isCompleted: true,
          impactType: 'qualitative',
        },
      ],
    });

    assert.equal(maxReport.totalScore, 100);
    assert.equal(maxReport.categories.length, 4);
    assert.ok(maxReport.categories.every((c) => c.earnedPoints === 25 && c.maxPoints === 25));
    assert.equal(maxReport.suggestions.length, 0);
  });

  it('never penalizes asthma, elderly members, children, pets, or household size', () => {
    const baseInput = {
      profile: {
        ...DEFAULT_HOUSEHOLD_PROFILE,
        adults: 1,
        hasChildren: false,
        hasElderly: false,
        hasAsthmaOrRespiratory: false,
        hasPets: false,
        roomSizeSqft: 200,
        preferredDepartureTime: '09:30',
      },
      isProfileConfirmed: true,
      guideAcknowledged: { ventilation: true, 'hepa-sizing': true },
      routineCompleted: { 'Morning-0': true },
      impactLogs: [],
    };

    const vulnerableInput = {
      ...baseInput,
      profile: {
        ...baseInput.profile,
        adults: 6,
        hasChildren: true,
        hasElderly: true,
        hasAsthmaOrRespiratory: true,
        hasPets: true,
      },
    };

    const baseScore = calculateHouseholdReadiness(baseInput);
    const vulnerableScore = calculateHouseholdReadiness(vulnerableInput);

    assert.equal(vulnerableScore.totalScore, baseScore.totalScore);
    assert.deepEqual(
      vulnerableScore.categories.map((c) => c.earnedPoints),
      baseScore.categories.map((c) => c.earnedPoints)
    );
  });

  it('separates missing information from confirmed negative answers with targeted suggestions', () => {
    const missingOnly = calculateHouseholdReadiness({
      profile: {},
      isProfileConfirmed: true,
      guideAcknowledged: {},
      routineCompleted: {},
      impactLogs: [],
    });
    assert.equal(missingOnly.confirmedNegativeCount, 0);
    assert.ok(missingOnly.missingInfoCount >= 8);
    assert.ok(missingOnly.suggestions.every((s) => s.status === 'missing_info'));

    const confirmedGaps = calculateHouseholdReadiness({
      profile: {
        hasAirPurifier: false,
        hasHEPAFilter: false,
        hasN95Masks: false,
        cookingFuel: 'biomass_chulha',
        hasKitchenExhaust: false,
        hasIncenseBurning: true,
        hasIndoorSmoking: true,
        ventilationHabit: 'windows_morning',
      },
      isProfileConfirmed: true,
      guideAcknowledged: {},
      routineCompleted: {},
      impactLogs: [],
    });
    assert.equal(confirmedGaps.confirmedNegativeCount, 8);
    assert.ok(confirmedGaps.suggestions.some((s) => s.status === 'confirmed_negative'));
    // Confirmed negatives prioritized before missing info
    assert.equal(confirmedGaps.suggestions[0].status, 'confirmed_negative');
    // Still earns points only for confirmed profile review (7 pts) without penalty below 0
    assert.equal(confirmedGaps.totalScore, 7);
  });

  it('deduplicates duplicate actions cleanly and produces strictly deterministic outputs', () => {
    const duplicateInput = {
      profile: {
        ...DEFAULT_HOUSEHOLD_PROFILE,
        roomSizeSqft: 180,
      },
      isProfileConfirmed: true,
      guideAcknowledged: {
        ventilation: true,
        'unknown-extra-card': true,
      },
      routineCompleted: {
        'Morning-0': true,
        ' Morning-0 ': true,
        'FalseItem': false,
        'Afternoon-0': true,
      },
      impactLogs: [
        {
          id: 'u1',
          timestamp: '08:00 AM',
          category: 'personal_exposure_reduction' as const,
          title: 'Ran HEPA Purifier',
          description: 'a',
          estimatedMetric: 'm',
          badge: 'Personal Shield',
          isCompleted: true,
          impactType: 'qualitative' as const,
        },
        {
          id: 'u2',
          timestamp: '09:00 AM',
          category: 'personal_exposure_reduction' as const,
          title: '  ran hepa purifier ',
          description: 'duplicate case/space',
          estimatedMetric: 'm',
          badge: 'Personal Shield',
          isCompleted: true,
          impactType: 'qualitative' as const,
        },
      ],
    };

    const run1 = calculateHouseholdReadiness(duplicateInput);
    const run2 = calculateHouseholdReadiness(duplicateInput);
    assert.deepEqual(run1, run2);

    const dailyCat = run1.categories.find((c) => c.id === 'daily_precautions')!;
    const impactCrit = dailyCat.criteria.find((c) => c.id === 'verified_protective_actions')!;
    const routineCrit = dailyCat.criteria.find((c) => c.id === 'routine_checklist_actions')!;
    assert.equal(impactCrit.earnedPoints, 4); // deduplicated 1 unique action * 4 pts, not 8
    assert.equal(routineCrit.earnedPoints, 4); // deduplicated 2 unique items * 2 pts, ignoring false & duplicate whitespace

    const planCat = run1.categories.find((c) => c.id === 'preparedness_planning')!;
    const guideCrit = planCat.criteria.find((c) => c.id === 'indoor_guide_protocols')!;
    assert.equal(guideCrit.earnedPoints, 2); // ignores unknown-extra-card
  });

  it('persists profile confirmation and renders CleanAirReadinessCard SSR cleanly', () => {
    storageMod.saveStoredProfile(DEFAULT_HOUSEHOLD_PROFILE);
    assert.equal(storageMod.getIsProfileConfirmed(), false);

    storageMod.markProfileConfirmed();
    assert.equal(storageMod.getIsProfileConfirmed(), true);

    const report = calculateHouseholdReadiness({
      profile: storageMod.getStoredProfile(),
      isProfileConfirmed: storageMod.getIsProfileConfirmed(),
      guideAcknowledged: { ventilation: true },
      routineCompleted: { 'Morning-0': true },
      impactLogs: [],
    });

    const html = renderToStaticMarkup(
      React.createElement(CleanAirReadinessCard, {
        report,
        onNavigateTab: () => {},
      })
    );
    assert.ok(html.includes('Household Clean-Air Readiness Score'));
    assert.ok(html.includes(`${report.totalScore}`));
    assert.ok(html.includes('Filtration &amp; Respiratory Readiness'));
    assert.ok(html.includes('Indoor Source Control'));
    assert.ok(html.includes('Daily Exposure Precautions'));
    assert.ok(html.includes('Preparedness Planning'));
    assert.ok(html.includes('Product-defined preparedness indicator only'));
  });
});
