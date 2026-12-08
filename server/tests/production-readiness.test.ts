import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

function collectFilesRecursive(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFilesRecursive(full));
    } else {
      out.push(full);
    }
  }
  return out;
}

describe('Final Production-Readiness & Security Audit Suite', () => {
  const originalEnv = { ...process.env };
  let server: http.Server | null = null;
  let restrictedCorsServer: http.Server | null = null;
  let baseUrl = '';
  let restrictedCorsUrl = '';

  let apiMod: typeof import('../../client/src/services/api.js');
  let securityMod: typeof import('../src/security.js');
  let indexMod: typeof import('../src/index.js');
  let openMeteoMod: typeof import('../../client/src/services/openMeteo.js');
  let profileTypesMod: typeof import('../../client/src/types/profile.js');

  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.GEMINI_API_KEY = '';

    apiMod = await import('../../client/src/services/api.js');
    securityMod = await import('../src/security.js');
    indexMod = await import('../src/index.js');
    openMeteoMod = await import('../../client/src/services/openMeteo.js');
    profileTypesMod = await import('../../client/src/types/profile.js');

    await new Promise<void>((resolve) => {
      server = indexMod.app.listen(0, '127.0.0.1', () => {
        const addr = server!.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });

    const restrictedApp = indexMod.createApp({
      allowedOrigins: 'https://breathewise.vercel.app,http://localhost:3000',
    });
    await new Promise<void>((resolve) => {
      restrictedCorsServer = restrictedApp.listen(0, '127.0.0.1', () => {
        const addr = restrictedCorsServer!.address();
        if (addr && typeof addr === 'object') {
          restrictedCorsUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    process.env = originalEnv;
    await Promise.all([
      new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve())),
      new Promise<void>((resolve) =>
        restrictedCorsServer ? restrictedCorsServer.close(() => resolve()) : resolve()
      ),
    ]);
  });

  beforeEach(() => {
    securityMod.resetAllRateLimitersForTests();
  });

  it('validates and sanitizes VITE_API_URL production base URLs safely', () => {
    assert.equal(apiMod.resolveApiBaseUrl(''), '');
    assert.equal(apiMod.resolveApiBaseUrl('  "https://api.breathewise.app/api/"  '), 'https://api.breathewise.app');
    assert.equal(apiMod.resolveApiBaseUrl("'http://localhost:5000/'"), 'http://localhost:5000');
    assert.equal(apiMod.resolveApiBaseUrl('javascript:alert(1)'), '');
    assert.equal(apiMod.resolveApiBaseUrl('ftp://invalid.example.com'), '');
    assert.equal(apiMod.resolveApiBaseUrl('not-a-valid-url'), '');
  });

  it('keeps GEMINI_API_KEY out of client source files and aligns server package dependencies with lockfile', () => {
    const repoRoot = path.resolve(__dirname, '../..');
    const clientSrcDir = path.join(repoRoot, 'client', 'src');
    const clientFiles = collectFilesRecursive(clientSrcDir).filter((f) => /\.(ts|tsx)$/.test(f));

    for (const file of clientFiles) {
      const contents = fs.readFileSync(file, 'utf8');
      assert.equal(
        contents.includes('GEMINI_API_KEY'),
        false,
        `Client file must not reference GEMINI_API_KEY: ${file}`
      );
      assert.equal(
        contents.includes('VITE_GEMINI'),
        false,
        `Client file must not expose VITE_GEMINI_* secret: ${file}`
      );
    }

    const serverPkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'server', 'package.json'), 'utf8'));
    const serverLock = JSON.parse(fs.readFileSync(path.join(repoRoot, 'server', 'package-lock.json'), 'utf8'));
    assert.equal('breathewise' in (serverPkg.dependencies || {}), false);
    assert.deepEqual(serverPkg.dependencies, serverLock.packages[''].dependencies);
  });

  it('enforces backend security headers, ALLOWED_ORIGINS CORS policy, 404 JSON, and 413 payload limits', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(healthRes.headers.get('x-frame-options'), 'DENY');
    assert.equal(healthRes.headers.get('cache-control'), 'no-store');
    assert.equal(healthRes.headers.get('x-powered-by'), null);

    const notFoundRes = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(notFoundRes.status, 404);
    const notFoundJson = (await notFoundRes.json()) as Record<string, unknown>;
    assert.equal(notFoundJson.error, 'API endpoint not found.');

    // Allowed origin succeeds
    const allowedRes = await fetch(`${restrictedCorsUrl}/api/health`, {
      headers: { Origin: 'https://breathewise.vercel.app' },
    });
    assert.equal(allowedRes.status, 200);
    assert.equal(
      allowedRes.headers.get('access-control-allow-origin'),
      'https://breathewise.vercel.app'
    );

    // Disallowed origin returns structured 403 JSON without Access-Control-Allow-Origin
    const blockedRes = await fetch(`${restrictedCorsUrl}/api/health`, {
      headers: { Origin: 'https://untrusted-origin.example' },
    });
    assert.equal(blockedRes.status, 403);
    assert.equal(blockedRes.headers.get('access-control-allow-origin'), null);

    // Oversized body (>256 KB) triggers structured 413 JSON
    const hugeMessage = 'a'.repeat(300 * 1024);
    const oversizedRes = await fetch(`${baseUrl}/api/assistant/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: hugeMessage }),
    });
    assert.equal(oversizedRes.status, 413);
    const oversizedJson = (await oversizedRes.json()) as Record<string, unknown>;
    assert.match(String(oversizedJson.error), /256 KB/i);
  });

  it('enforces bounded rate limiting across AI-capable routes including /api/advisor/routine and /api/chat', async () => {
    const aq = openMeteoMod.getFallbackAirQuality('Delhi NCR', 28.6139, 77.209);
    const payload = {
      profile: profileTypesMod.DEFAULT_HOUSEHOLD_PROFILE,
      airQuality: { city: aq.city, current: aq.current, isFallback: true },
    };

    for (let i = 0; i < 30; i++) {
      const res = await fetch(`${baseUrl}/api/advisor/routine`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      assert.equal(res.status, 200);
    }

    const limitedAdvisor = await fetch(`${baseUrl}/api/advisor/routine`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    assert.equal(limitedAdvisor.status, 429);
    assert.ok(Number(limitedAdvisor.headers.get('retry-after')) >= 1);

    const limitedChat = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Hello' }] }),
    });
    assert.equal(limitedChat.status, 429);
  });

  it('strips sensitive/free-text fields from household data sent to Gemini prompts and validates deployment configs', () => {
    const sanitized = securityMod.sanitizeHouseholdForPrompt({
      ...profileTypesMod.DEFAULT_HOUSEHOLD_PROFILE,
      cityName: 'Delhi\r\nInjected Header',
      latitude: 28.6139,
      longitude: 77.209,
      indoorSmokeSources: 'private ritual note',
      notes: 'Patient medical note 9876543210 test@example.com',
      hasChildren: true,
      roomSizeSqft: 240,
      unexpectedKey: 'should_not_pass',
    });

    assert.equal(sanitized.hasChildren, true);
    assert.equal(sanitized.roomSizeSqft, 240);
    assert.equal('notes' in sanitized, false);
    assert.equal('indoorSmokeSources' in sanitized, false);
    assert.equal('latitude' in sanitized, false);
    assert.equal('longitude' in sanitized, false);
    assert.equal('unexpectedKey' in sanitized, false);
    assert.equal(securityMod.sanitizeCityName('Delhi\r\nNCR'), 'Delhi NCR');

    const repoRoot = path.resolve(__dirname, '../..');
    for (const rel of ['vercel.json', 'client/vercel.json']) {
      const cfg = JSON.parse(fs.readFileSync(path.join(repoRoot, rel), 'utf8'));
      assert.ok(Array.isArray(cfg.headers) && cfg.headers.length >= 2, `${rel} must configure headers`);
      assert.match(cfg.rewrites[0].source, /\?!api\//, `${rel} must exclude /api/ from SPA fallback rewrite`);
    }

    const ciYml = fs.readFileSync(path.join(repoRoot, '.github', 'workflows', 'ci.yml'), 'utf8');
    assert.match(ciYml, /npm test/);
    assert.match(ciYml, /npm run build/);
  });
});
