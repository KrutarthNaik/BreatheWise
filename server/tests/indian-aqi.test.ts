import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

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

describe('Indian National AQI (CPCB) Suite', async () => {
  const {
    interpolateCPCBSubIndex,
    calculateIndianNAQI,
    calculateIndianNAQIFromAirQuality,
    getIndianAQICategoryInfo,
  } = await import('../../client/src/utils/indianAqi.js');
  const openMeteoMod = await import('../../client/src/services/openMeteo.js');

  const mockLocalStorage = createMemoryStorage();
  const mockSessionStorage = createMemoryStorage();
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    (globalThis as any).localStorage = mockLocalStorage;
    (globalThis as any).sessionStorage = mockSessionStorage;
    mockLocalStorage.clear();
    mockSessionStorage.clear();
    openMeteoMod.clearAirQualityMemoryCache();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('matches official CPCB breakpoint boundaries and decimal transitions across all 8 pollutants', () => {
    // PM2.5 boundaries
    assert.equal(interpolateCPCBSubIndex('pm2_5', 0), 0);
    assert.equal(interpolateCPCBSubIndex('pm2_5', 30), 50);
    assert.equal(interpolateCPCBSubIndex('pm2_5', 31), 51);
    assert.equal(interpolateCPCBSubIndex('pm2_5', 60), 100);
    assert.equal(interpolateCPCBSubIndex('pm2_5', 61), 101);
    assert.equal(interpolateCPCBSubIndex('pm2_5', 90), 200);
    assert.equal(interpolateCPCBSubIndex('pm2_5', 91), 201);
    assert.equal(interpolateCPCBSubIndex('pm2_5', 120), 300);
    assert.equal(interpolateCPCBSubIndex('pm2_5', 121), 301);
    assert.equal(interpolateCPCBSubIndex('pm2_5', 250), 400);
    assert.equal(interpolateCPCBSubIndex('pm2_5', 251), 401);
    assert.equal(interpolateCPCBSubIndex('pm2_5', 380), 500);
    assert.equal(interpolateCPCBSubIndex('pm2_5', 650), 500); // capped at 500
    assert.equal(interpolateCPCBSubIndex('pm2_5', 30.5), 51); // bridged decimal gap

    // PM10, NO2, SO2, NH3, Pb boundaries
    assert.equal(interpolateCPCBSubIndex('pm10', 100), 100);
    assert.equal(interpolateCPCBSubIndex('pm10', 250), 200);
    assert.equal(interpolateCPCBSubIndex('no2', 80), 100);
    assert.equal(interpolateCPCBSubIndex('no2', 280), 300);
    assert.equal(interpolateCPCBSubIndex('so2', 40), 50);
    assert.equal(interpolateCPCBSubIndex('so2', 800), 300);
    assert.equal(interpolateCPCBSubIndex('nh3', 400), 100);
    assert.equal(interpolateCPCBSubIndex('pb', 2.0), 200);

    // CO (mg/m3) boundaries
    assert.equal(interpolateCPCBSubIndex('co', 1.0), 50);
    assert.equal(interpolateCPCBSubIndex('co', 2.0), 100);
    assert.equal(interpolateCPCBSubIndex('co', 17.0), 300);

    // O3 8-hr and >208 1-hr CPCB rule
    assert.equal(interpolateCPCBSubIndex('o3', 100), 100);
    assert.equal(interpolateCPCBSubIndex('o3', 208), 300);
    assert.equal(interpolateCPCBSubIndex('o3', 209), 301);
    assert.equal(interpolateCPCBSubIndex('o3', 1288), 500);

    // Official categories
    assert.equal(getIndianAQICategoryInfo(50).category, 'Good');
    assert.equal(getIndianAQICategoryInfo(51).category, 'Satisfactory');
    assert.equal(getIndianAQICategoryInfo(200).category, 'Moderate');
    assert.equal(getIndianAQICategoryInfo(201).category, 'Poor');
    assert.equal(getIndianAQICategoryInfo(400).category, 'Very Poor');
    assert.equal(getIndianAQICategoryInfo(401).category, 'Severe');
  });

  it('enforces CPCB averaging periods and rejects single instantaneous or incomplete series', () => {
    // Never calculate Indian AQI from a single instantaneous PM2.5 reading
    const singleReading = calculateIndianNAQI({
      pm2_5: [225],
      pm10: [350],
      no2: [90],
      co: [2.5],
    });
    assert.equal(singleReading.available, false);
    assert.equal(singleReading.aqi, null);
    assert.equal(singleReading.subIndices.pm2_5.subIndex, null);
    assert.ok(singleReading.subIndices.pm2_5.excludedReason?.includes('16'));

    // 15 hours for PM2.5 (<16) and 5 hours for CO (<6) must be rejected
    const incomplete = calculateIndianNAQI({
      pm2_5: Array(15).fill(100),
      pm10: Array(15).fill(150),
      no2: Array(15).fill(50),
      co: Array(5).fill(1.5),
    });
    assert.equal(incomplete.available, false);
    assert.equal(incomplete.subIndices.pm2_5.subIndex, null);
    assert.equal(incomplete.subIndices.co.subIndex, null);

    // Exactly 16 hours for 24h pollutants and 6 hours for 8h pollutants must succeed
    const minimumValid = calculateIndianNAQI({
      pm2_5: Array(16).fill(90), // sub-index 200
      pm10: Array(16).fill(100), // sub-index 100
      co: Array(6).fill(1500), // 1.5 mg/m3 -> sub-index 73
    }, { coUnit: 'ug/m3', isModelEstimate: true });
    assert.equal(minimumValid.available, true);
    assert.equal(minimumValid.aqi, 200);
    assert.equal(minimumValid.category, 'Moderate');
    assert.equal(minimumValid.prominentPollutant?.id, 'pm2_5');
    assert.equal(minimumValid.subIndices.co.averageConcentration, 1.5);

    // 48h input must slice only trailing 24h (or 8h for CO)
    const older24 = Array(24).fill(350); // Severe if wrongly included
    const recent24 = Array(24).fill(30); // Good (50)
    const trailingOnly = calculateIndianNAQI({
      pm2_5: [...older24, ...recent24],
      pm10: [...older24, ...Array(24).fill(50)],
      no2: Array(24).fill(40),
    });
    assert.equal(trailingOnly.available, true);
    assert.equal(trailingOnly.aqi, 50);
    assert.equal(trailingOnly.category, 'Good');
  });

  it('enforces >=3 pollutants and mandatory PM2.5 or PM10 requirement, and ignores invalid values', () => {
    // Only 2 valid pollutants (PM2.5 + PM10) -> unavailable
    const onlyTwo = calculateIndianNAQI({
      pm2_5: Array(24).fill(120),
      pm10: Array(24).fill(200),
    });
    assert.equal(onlyTwo.available, false);
    assert.equal(onlyTwo.validPollutantCount, 2);

    // 4 gaseous pollutants without PM2.5 or PM10 -> unavailable
    const gasesOnly = calculateIndianNAQI({
      no2: Array(24).fill(80),
      so2: Array(24).fill(40),
      co: Array(8).fill(1.5),
      o3: Array(8).fill(90),
    });
    assert.equal(gasesOnly.available, false);
    assert.equal(gasesOnly.hasParticulateRequirement, false);

    // Invalid values (negative, NaN, null, Infinity) must be ignored rather than treated as 0
    assert.equal(interpolateCPCBSubIndex('pm2_5', -10), null);
    assert.equal(interpolateCPCBSubIndex('pm2_5', Number.NaN), null);
    assert.equal(interpolateCPCBSubIndex('pm2_5', Number.POSITIVE_INFINITY), null);

    const withInvalidSamples = calculateIndianNAQI({
      pm2_5: [...Array(15).fill(90), null, -50, Number.NaN, Number.POSITIVE_INFINITY], // only 15 valid -> rejected
      pm10: [...Array(16).fill(100), -5, null], // 16 valid -> accepted (100)
      no2: Array(16).fill(40), // 50
      so2: Array(16).fill(40), // 50
    });
    assert.equal(withInvalidSamples.subIndices.pm2_5.subIndex, null);
    assert.equal(withInvalidSamples.available, true); // PM10 + NO2 + SO2 = 3 including PM10
    assert.equal(withInvalidSamples.aqi, 100);
    assert.equal(withInvalidSamples.prominentPollutant?.id, 'pm10');
  });

  it('integrates trailing 24h Open-Meteo data, labels modeled estimates, and marks official CPCB station unavailable', async () => {
    let requestedUrl = '';
    const times: string[] = [];
    const baseTime = new Date('2026-12-06T00:00:00Z').getTime();
    for (let h = 0; h < 48; h++) {
      times.push(new Date(baseTime + h * 3600 * 1000).toISOString().slice(0, 16));
    }

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      requestedUrl = String(input);
      return new Response(
        JSON.stringify({
          current: {
            time: times[23], // end of past 24h window (indices 0..23)
            pm2_5: 150,
            pm10: 250,
            nitrogen_dioxide: 80,
            ozone: 100,
            sulphur_dioxide: 40,
            carbon_monoxide: 2000,
            ammonia: 200,
            european_aqi: 82,
            us_aqi: 205,
          },
          hourly: {
            time: times,
            pm2_5: Array.from({ length: 48 }, (_, i) => (i < 24 ? 120 : 40)),
            pm10: Array.from({ length: 48 }, (_, i) => (i < 24 ? 250 : 90)),
            nitrogen_dioxide: Array(48).fill(80),
            ozone: Array(48).fill(100),
            sulphur_dioxide: Array(48).fill(40),
            carbon_monoxide: Array(48).fill(2000), // 2.0 mg/m3
            ammonia: Array(48).fill(200),
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const aq = await openMeteoMod.fetchAirQuality(28.6139, 77.209, 'Delhi', 'India', { forceRefresh: true });
    assert.ok(requestedUrl.includes('past_days=1'), 'must request trailing 24h via past_days=1');
    assert.equal(aq.trailingHourly?.pm2_5.length, 24);
    assert.equal(aq.hourly.pm2_5.length, 24);
    assert.equal(aq.current.us_aqi, 205);
    assert.equal(aq.current.european_aqi, 82);
    assert.equal(aq.officialStation?.available, false);

    const naqi = calculateIndianNAQIFromAirQuality(aq);
    assert.equal(naqi.available, true);
    assert.equal(naqi.isModelEstimate, true);
    assert.equal(naqi.isSimulated, false);
    assert.equal(naqi.aqi, 300); // PM2.5 avg 120 -> 300 (Poor)
    assert.equal(naqi.category, 'Poor');
    assert.equal(naqi.prominentPollutant?.id, 'pm2_5');
    assert.equal(naqi.subIndices.co.subIndex, 100); // 2000 ug/m3 -> 2.0 mg/m3 -> 100
  });
});
