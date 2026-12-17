const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createLogger } = require('@travel-booking/shared-utils');
const { loadConfig } = require('../src/config/env');
const { createRateLimiter } = require('../src/middlewares/rate-limit');
const { createApp } = require('../src/app');

test('GW-T25/T26: Rate limiter enforces separate buckets, Retry-After, window reset, and bounded map capacity', () => {
  let clock = 1000;
  const limiter = createRateLimiter({
    now: () => clock,
    maxEntries: 2,
    policies: {
      login: { limit: 2, windowMs: 60_000, scope: 'ip' },
      webhook: { limit: 5, windowMs: 60_000, scope: 'ip' }
    }
  });

  assert.equal(limiter.consume('login', '127.0.0.1').allowed, true);
  assert.equal(limiter.consume('login', '127.0.0.1').allowed, true);
  const blocked = limiter.consume('login', '127.0.0.1');
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);

  // Separate webhook bucket unaffected
  assert.equal(limiter.consume('webhook', '127.0.0.1').allowed, true);

  // Map capacity saturated (2 entries) => fail-closed for new key
  assert.equal(limiter.consume('login', '127.0.0.2').allowed, false);

  // Advance frozen clock past window => expired entries evicted and allowed again
  clock += 61_000;
  assert.equal(limiter.consume('login', '127.0.0.2').allowed, true);
  limiter.clear();
  assert.equal(limiter.size(), 0);
});

test('GW-T27/T34: CORS policy is exact-origin only, preflight never proxied, and logs redact sensitive values', async () => {
  const logs = [];
  let proxyCalls = 0;

  const config = loadConfig({
    loadEnvFile: false,
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'info',
      ALLOWED_ORIGINS: 'https://demo.example.test',
      GATEWAY_ENABLED_OWNERS: 'aggregation-service'
    }
  });

  const logger = createLogger({
    serviceName: 'api-gateway',
    level: 'info',
    sink: (entry) => logs.push(entry)
  });

  const app = createApp({
    config,
    logger,
    upstreamProxy: async (_req, res) => {
      proxyCalls += 1;
      res.status(200).json({ data: [], meta: {} });
    }
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Approved origin preflight returns 204 locally without hitting upstream
    const okPreflight = await fetch(`${baseUrl}/api/v1/trips`, {
      method: 'OPTIONS',
      headers: {
        origin: 'https://demo.example.test',
        'access-control-request-method': 'GET'
      }
    });
    assert.equal(okPreflight.status, 204);
    assert.equal(okPreflight.headers.get('access-control-allow-origin'), 'https://demo.example.test');
    assert.equal(okPreflight.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(okPreflight.headers.get('x-frame-options'), 'DENY');
    assert.equal(proxyCalls, 0);

    // Unapproved origin preflight denied 403
    const badPreflight = await fetch(`${baseUrl}/api/v1/trips`, {
      method: 'OPTIONS',
      headers: {
        origin: 'https://evil.example.test',
        'access-control-request-method': 'GET'
      }
    });
    assert.equal(badPreflight.status, 403);
    assert.equal(badPreflight.headers.get('access-control-allow-origin'), null);

    // Request with sensitive query/bearer must never leak into structured logs
    await fetch(`${baseUrl}/api/v1/trips?token=SECRET_QUERY_MARKER`, {
      headers: { authorization: 'Bearer SECRET_BEARER_MARKER' }
    });
    const allLogs = JSON.stringify(logs);
    assert.equal(allLogs.includes('SECRET_QUERY_MARKER'), false);
    assert.equal(allLogs.includes('SECRET_BEARER_MARKER'), false);
  } finally {
    app.dispose();
    await new Promise((resolve) => server.close(resolve));
  }
});
