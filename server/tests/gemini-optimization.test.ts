import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';

describe('Gemini Usage Optimization & Assistant Reliability Suite (Mocked AI)', () => {
  const originalFetch = globalThis.fetch;

  let server: Server;
  let baseUrl = '';
  let React: typeof import('react');
  let renderToStaticMarkup: typeof import('react-dom/server').renderToStaticMarkup;

  let assistantMod: typeof import('../src/routes/assistant.js');
  let geminiMod: typeof import('../src/gemini.js');
  let apiMod: typeof import('../../client/src/services/api.js');
  let storageMod: typeof import('../../client/src/services/storage.js');
  let openMeteoMod: typeof import('../../client/src/services/openMeteo.js');
  let ChatDrawer: typeof import('../../client/src/components/assistant/ChatDrawer.js').ChatDrawer;

  before(async () => {
    process.env.NODE_ENV = 'test';
    const clientRequire = createRequire(path.resolve(__dirname, '../../client/package.json'));
    React = clientRequire('react');
    renderToStaticMarkup = clientRequire('react-dom/server').renderToStaticMarkup;

    const indexMod = await import('../src/index.js');
    assistantMod = await import('../src/routes/assistant.js');
    geminiMod = await import('../src/gemini.js');
    apiMod = await import('../../client/src/services/api.js');
    storageMod = await import('../../client/src/services/storage.js');
    openMeteoMod = await import('../../client/src/services/openMeteo.js');
    ChatDrawer = (await import('../../client/src/components/assistant/ChatDrawer.js')).ChatDrawer;

    await new Promise<void>((resolve) => {
      server = indexMod.app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  beforeEach(() => {
    assistantMod.resetAssistantStateForTests();
    apiMod.clearAssistantResponseCacheForTests();
    globalThis.fetch = originalFetch;
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { onLine: true },
    });
  });

  after(async () => {
    assistantMod.resetAssistantStateForTests();
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('routes well-defined single-topic queries conservatively to local rules with zero AI or fetch calls', async () => {
    let geminiCalls = 0;
    assistantMod.setGeminiGenerateOverrideForTests(async () => {
      geminiCalls += 1;
      return { text: '{}' };
    });

    const profile = storageMod.sanitizeHouseholdProfile({
      cityName: 'Delhi NCR',
      hasChildren: true,
      roomSizeSqft: 220,
      commuteMode: 'two_wheeler',
    });
    const aq = openMeteoMod.getFallbackAirQuality('Delhi NCR', 28.6139, 77.209);
    aq.isFallback = false;

    // Client-side conservative router: zero fetch calls for supported topics
    let clientFetchCalls = 0;
    globalThis.fetch = (async () => {
      clientFetchCalls += 1;
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    const plantRes = await apiMod.sendAssistantChat({
      message: 'Do indoor snake plants help reduce winter smog?',
      profile,
      airQuality: aq,
    });
    assert.equal(plantRes.responseSource, 'rule_based');
    assert.equal(plantRes.usedExternalAi, false);
    assert.equal(clientFetchCalls, 0);

    const ventRes = await apiMod.sendAssistantChat({
      message: 'When should I open windows to ventilate today?',
      profile,
      airQuality: aq,
    });
    assert.equal(ventRes.responseSource, 'rule_based');
    assert.equal(ventRes.usedExternalAi, false);
    assert.equal(clientFetchCalls, 0);

    // Server-side deterministic routing for direct POST calls
    const serverMaskRes = await originalFetch(`${baseUrl}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'Which mask actually protects against PM2.5?',
        profile,
        airQuality: aq,
      }),
    });
    assert.equal(serverMaskRes.status, 200);
    const serverMaskJson = (await serverMaskRes.json()) as any;
    assert.equal(serverMaskJson.responseSource, 'rule_based');
    assert.equal(serverMaskJson.usedExternalAi, false);
    assert.equal(geminiCalls, 0);
  });

  it('routes complex/comparative queries to Gemini with scoped profile context, bounded history, and verified citations', async () => {
    const capturedPrompts: string[] = [];
    assistantMod.setGeminiGenerateOverrideForTests(async (params) => {
      capturedPrompts.push(params.contents[0].parts[0].text);
      return {
        text: JSON.stringify({
          summary: 'Custom comparison guidance generated for indoor cooking and dust management.',
          pollutionContext: 'PM2.5 is 145 µg/m³ via Open-Meteo model.',
          recommendations: [
            {
              action: 'Isolate kitchen door during frying and vent briefly afterward',
              reason: 'Separates acute cooking plumes from living zones.',
              personalExposureImpact: 'Lowers indoor inhalation spikes.',
              communityImpact: 'Neutral (Personal exposure barrier)',
              effort: 'Low',
            },
          ],
          precautions: ['Monitor comfort and refresh fresh air briefly away from rush traffic.'],
          sources: [
            { title: 'Fake Unverified Blog Study 2026', url: 'https://malicious.example.com/fake-aqi' },
            { title: 'US EPA Guide to Air Cleaners in the Home', url: 'https://www.epa.gov/indoor-air-quality-iaq/air-cleaners-and-air-filters-home' },
          ],
        }),
      };
    });

    const profile = storageMod.sanitizeHouseholdProfile({
      cityName: 'Lucknow',
      latitude: 26.8467,
      longitude: 80.9462,
      cookingFuel: 'lpg',
      hasKitchenExhaust: false,
      commuteMode: 'car_cab',
      commuteDurationMinutes: 75,
      hasN95Masks: true,
    });
    const aq = openMeteoMod.getFallbackAirQuality('Lucknow', 26.8467, 80.9462);
    aq.isFallback = false;
    aq.current.pm2_5 = 145;

    const longHistory = [
      { role: 'user', content: 'Turn 1 very old question that should be trimmed' },
      { role: 'assistant', content: 'Turn 1 answer that should be trimmed' },
      { role: 'user', content: 'Turn 2 question kept' },
      { role: 'assistant', content: 'Turn 2 answer kept' },
      { role: 'user', content: 'Turn 3 question kept' },
      { role: 'assistant', content: 'Turn 3 answer kept' },
      {
        role: 'user',
        content: 'Explain why frying food raises indoor PM2.5 and how to vent without kitchen exhaust?',
      },
    ];

    const res = await originalFetch(`${baseUrl}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'Explain why frying food raises indoor PM2.5 and how to vent without kitchen exhaust?',
        messages: longHistory,
        profile,
        airQuality: aq,
      }),
    });

    assert.equal(res.status, 200);
    const json = (await res.json()) as any;
    assert.equal(json.demoMode, false);
    assert.equal(json.responseSource, 'gemini_ai');
    assert.equal(json.usedExternalAi, true);
    assert.ok(Array.isArray(json.sharedContextFields));

    // Verified citations only: fake URL stripped cleanly
    assert.equal(
      json.sources.some((s: any) => s.url.includes('malicious.example.com')),
      false
    );
    assert.ok(json.sources.some((s: any) => s.url.includes('epa.gov')));

    // Prompt omitted GPS coordinates, omitted Turn 1 old history, and omitted unrelated commuteMode/N95 flags
    const promptSent = capturedPrompts[0];
    assert.ok(promptSent.includes('exhaust=no'));
    assert.ok(!promptSent.includes('26.8467'));
    assert.ok(!promptSent.includes('car cab'));
    assert.ok(!promptSent.includes('Turn 1 very old question'));
    assert.ok(promptSent.includes('Turn 2 question kept'));
    // System instruction stays compact (<1500 chars vs ~2600 previously)
    assert.ok(geminiMod.BREATHEWISE_ASSISTANT_SYSTEM_INSTRUCTION.length < 1500);
  });

  it('deduplicates concurrent requests, caches non-sensitive responses by context, and skips cache for sensitive text', async () => {
    let calls = 0;
    assistantMod.setGeminiGenerateOverrideForTests(async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 30));
      return {
        text: JSON.stringify({
          summary: `AI reply #${calls}`,
          pollutionContext: 'Modeled AQ context',
          recommendations: [
            {
              action: 'Use fitted N95 outdoors',
              reason: 'Reduces inhaled particulates',
              personalExposureImpact: 'High barrier',
              communityImpact: 'Neutral',
              effort: 'Low',
            },
          ],
          precautions: ['Not a medical diagnosis.'],
          sources: [],
        }),
      };
    });

    const profile = { cityName: 'Mumbai' };
    const makePayload = (pm25: number, msg = 'Compare mold risk versus smog infiltration in damp apartments') => ({
      message: msg,
      profile,
      airQuality: { city: 'Mumbai', current: { pm2_5: pm25 }, isFallback: false },
    });

    // 4 concurrent identical requests -> 1 Gemini call
    const parallel = await Promise.all(
      Array.from({ length: 4 }, () =>
        originalFetch(`${baseUrl}/api/assistant/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(makePayload(84)),
        })
      )
    );
    for (const r of parallel) assert.equal(r.status, 200);
    assert.equal(calls, 1);

    // Repeat identical non-sensitive query -> cache hit (calls stays 1)
    const repeat = await originalFetch(`${baseUrl}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(makePayload(86)), // same 80-89 PM2.5 bucket
    });
    const repeatJson = (await repeat.json()) as any;
    assert.equal(repeatJson.cacheHit, true);
    assert.equal(calls, 1);

    // Context change (different PM2.5 bucket) -> triggers fresh call
    await originalFetch(`${baseUrl}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(makePayload(145)),
    });
    assert.equal(calls, 2);

    // Sensitive query text (e.g. contains email / medical record) -> never cached
    const sensitiveMsg = 'My name is Alex and my medical record says allergies at user@example.com — explain smog trigger risks?';
    await originalFetch(`${baseUrl}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(makePayload(84, sensitiveMsg)),
    });
    await originalFetch(`${baseUrl}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(makePayload(84, sensitiveMsg)),
    });
    assert.equal(calls, 4);
  });

  it('handles invalid JSON, schema failures, rate-limit errors, and renders ChatDrawer AI disclosures cleanly', async () => {
    // 1. Invalid JSON from Gemini -> graceful fallback
    assistantMod.setGeminiGenerateOverrideForTests(async () => ({ text: 'not valid json {' }));
    const badJsonRes = await originalFetch(`${baseUrl}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'Explain why ozone rises in afternoon sunlight vs morning PM2.5',
        profile: { cityName: 'Delhi NCR' },
        airQuality: { current: { pm2_5: 130 } },
      }),
    });
    assert.equal(badJsonRes.status, 200);
    const badJsonBody = (await badJsonRes.json()) as any;
    assert.equal(badJsonBody.demoMode, true);
    assert.equal(badJsonBody.responseSource, 'rule_based');
    assert.ok(badJsonBody.errorNotice);

    // 2. Empty recommendations schema -> rejected & falls back safely
    assistantMod.setGeminiGenerateOverrideForTests(async () => ({
      text: JSON.stringify({ summary: 'Missing recs', recommendations: [] }),
    }));
    const emptySchemaRes = await originalFetch(`${baseUrl}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'Explain why ozone rises in afternoon sunlight vs morning PM2.5',
        profile: { cityName: 'Delhi NCR' },
        airQuality: { current: { pm2_5: 130 } },
      }),
    });
    const emptySchemaBody = (await emptySchemaRes.json()) as any;
    assert.equal(emptySchemaBody.responseSource, 'rule_based');
    assert.ok(emptySchemaBody.recommendations.length > 0);

    // 3. Simulated Gemini 429 rate-limit error -> graceful fallback
    assistantMod.setGeminiGenerateOverrideForTests(async () => {
      throw new Error('429 RESOURCE_EXHAUSTED quota exceeded');
    });
    const quotaRes = await originalFetch(`${baseUrl}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'Compare VOC filters vs carbon canisters for incense smoke',
        profile: { cityName: 'Delhi NCR' },
        airQuality: { current: { pm2_5: 130 } },
      }),
    });
    const quotaBody = (await quotaRes.json()) as any;
    assert.equal(quotaBody.responseSource, 'rule_based');
    assert.ok(quotaBody.errorNotice?.includes('429'));

    // 4. Timeout helper rejects cleanly
    await assert.rejects(
      () => geminiMod.withTimeout(new Promise(() => {}), 25, 'Test Gemini'),
      /timed out after 25ms/
    );

    // 5. ChatDrawer SSR disclosure check
    const profile = storageMod.sanitizeHouseholdProfile({ cityName: 'Delhi NCR' });
    const aq = openMeteoMod.getFallbackAirQuality('Delhi NCR', 28.6139, 77.209);
    const drawerHtml = renderToStaticMarkup(
      React.createElement(ChatDrawer, {
        isOpen: true,
        onClose: () => {},
        airQuality: aq,
        profile,
      })
    );
    assert.ok(drawerHtml.includes('Common questions are answered locally using BreatheWise rules'));
    assert.ok(drawerHtml.includes('question-relevant household flags to Google Gemini'));
  });
});
