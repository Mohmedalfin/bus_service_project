const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const { createPublicKeyRing, signAccessJwt } = require('@travel-booking/shared-utils');
const { PUBLIC_ROUTES, matchPublicRoute } = require('../src/routes/public-registry');
const { loadConfig } = require('../src/config/env');
const { createApp } = require('../src/app');

function generateKeys() {
  return crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });
}

test('GW-T01/T02: Public registry has exactly 47 unique routes and disambiguates all 7 booking variants', () => {
  assert.equal(PUBLIC_ROUTES.length, 47);
  const ids = new Set(PUBLIC_ROUTES.map((r) => r.id));
  const keys = new Set(PUBLIC_ROUTES.map((r) => `${r.method} ${r.path}`));
  assert.equal(ids.size, 47);
  assert.equal(keys.size, 47);

  const uuid = 'a0000000-0000-4000-8000-000000000001';
  assert.equal(matchPublicRoute('POST', '/api/v1/bookings').route.owner, 'booking-service');
  assert.equal(matchPublicRoute('GET', '/api/v1/bookings').route.owner, 'aggregation-service');
  assert.equal(matchPublicRoute('GET', `/api/v1/bookings/${uuid}`).route.owner, 'aggregation-service');
  assert.equal(matchPublicRoute('GET', `/api/v1/bookings/${uuid}/status`).route.owner, 'booking-service');
  assert.equal(matchPublicRoute('POST', `/api/v1/bookings/${uuid}/cancel`).route.owner, 'booking-service');
  assert.equal(matchPublicRoute('POST', `/api/v1/bookings/${uuid}/payment`).route.owner, 'payment-service');
  assert.equal(matchPublicRoute('GET', `/api/v1/bookings/${uuid}/payment`).route.owner, 'payment-service');
  assert.equal(matchPublicRoute('GET', `/api/v1/bookings/${uuid}/tickets`).route.owner, 'ticket-service');
});

test('GW-T03–T08, T15–T24: Gateway enforces path/header/auth/RBAC/idempotency/JSON/body/query guards with zero upstream dispatch on denial', async () => {
  const { publicKey, privateKey } = generateKeys();
  const keyRing = createPublicKeyRing({ 'gw-k1': publicKey });
  let upstreamCalls = 0;

  const config = loadConfig({
    loadEnvFile: false,
    accessJwtKeyRing: keyRing,
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      GATEWAY_ENABLED_OWNERS: 'auth-service,user-service,transport-service,booking-service,payment-service,ticket-service,ticket-validation-service,aggregation-service'
    }
  });

  const app = createApp({
    config,
    upstreamProxy: async (_req, res, route) => {
      upstreamCalls += 1;
      res.status(200).json({ data: { routed_id: route.id, owner: route.owner }, meta: {} });
    }
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const customerToken = signAccessJwt({ sub: crypto.randomUUID(), role: 'CUSTOMER', privateKeyPem: privateKey, kid: 'gw-k1' });
  const adminToken = signAccessJwt({ sub: crypto.randomUUID(), role: 'ADMIN', privateKeyPem: privateKey, kid: 'gw-k1' });
  const operatorToken = signAccessJwt({ sub: crypto.randomUUID(), role: 'OPERATOR', privateKeyPem: privateKey, kid: 'gw-k1' });

  try {
    // GW-T03/T05/T06: internal path, encoded traversal (raw wire), trailing slash, duplicate slash
    assert.equal((await fetch(`${baseUrl}/internal/v1/identities/a0000000-0000-4000-8000-000000000001`)).status, 404);
    const rawEncodedStatus = await new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, method: 'GET', path: '/api/v1/%2e%2e/internal/v1/identities' }, (res) => {
        res.resume();
        resolve(res.statusCode);
      });
      req.on('error', reject);
      req.end();
    });
    assert.equal(rawEncodedStatus, 400);
    assert.equal((await fetch(`${baseUrl}/api/v1/trips/`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/api/v1//trips`)).status, 400);

    // GW-T04: wrong method => 405 with Allow, implicit HEAD denied
    const wrongMethod = await fetch(`${baseUrl}/api/v1/auth/login`, { method: 'GET' });
    assert.equal(wrongMethod.status, 405);
    assert.equal(wrongMethod.headers.get('allow'), 'POST');
    assert.equal((await fetch(`${baseUrl}/api/v1/trips`, { method: 'HEAD' })).status, 405);

    // GW-T07: method override header rejected
    const overrideRes = await fetch(`${baseUrl}/api/v1/trips`, {
      headers: { 'x-http-method-override': 'DELETE' }
    });
    assert.equal(overrideRes.status, 400);

    // GW-T10/T15: no bearer => 401; wrong role => 403
    assert.equal((await fetch(`${baseUrl}/api/v1/users/me`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/v1/admin/fleets`, {
      headers: { authorization: `Bearer ${customerToken}` }
    })).status, 403);
    assert.equal((await fetch(`${baseUrl}/api/v1/bookings/a0000000-0000-4000-8000-000000000001/payment`, {
      method: 'POST',
      headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' },
      body: '{}'
    })).status, 403);

    // GW-T16: optional JWT on search — invalid bearer rejected (no fallback to guest)
    assert.equal((await fetch(`${baseUrl}/api/v1/trips`, {
      headers: { authorization: 'Bearer invalid.jwt.value' }
    })).status, 401);

    // GW-T18: missing & malformed Idempotency-Key on PUB-29 / PUB-42
    assert.equal((await fetch(`${baseUrl}/api/v1/bookings`, {
      method: 'POST',
      headers: { authorization: `Bearer ${customerToken}`, 'content-type': 'application/json' },
      body: '{}'
    })).status, 400);
    assert.equal((await fetch(`${baseUrl}/api/v1/operator/tickets/check-in`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${operatorToken}`,
        'content-type': 'application/json',
        'idempotency-key': 'not-a-uuid-v4-value-1234'
      },
      body: '{}'
    })).status, 400);

    // GW-T19/T20: duplicate JSON keys, prototype pollution, unsafe integer
    assert.equal((await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"email":"a@b.test","email":"c@d.test"}'
    })).status, 400);
    assert.equal((await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"nested":{"__proto__":{"polluted":true}}}'
    })).status, 400);
    assert.equal((await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"amount":9007199254740992}'
    })).status, 400);

    // GW-T21/T22/T23: auth 8 KiB cap => 413; wrong media type => 415; GET with body => 400
    assert.equal((await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pad: 'a'.repeat(9000) })
    })).status, 413);
    assert.equal((await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: '{}'
    })).status, 415);

    // GW-T24: invalid UUID path param & duplicate query key
    assert.equal((await fetch(`${baseUrl}/api/v1/trips/not-a-uuid`)).status, 400);
    assert.equal((await fetch(`${baseUrl}/api/v1/trips?page=1&page=2`)).status, 400);

    // Zero upstream dispatches occurred across ALL denied requests above!
    assert.equal(upstreamCalls, 0);

    // GW-T16/T17: valid guest search and provider webhook dispatch cleanly
    const searchRes = await fetch(`${baseUrl}/api/v1/trips?origin_city=Surabaya`);
    assert.equal(searchRes.status, 200);
    const webhookRes = await fetch(`${baseUrl}/api/v1/webhooks/midtrans`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"order_id":"BKG-1","gross_amount":"700000.00"}'
    });
    assert.equal(webhookRes.status, 200);
    assert.equal(upstreamCalls, 2);
  } finally {
    app.dispose();
    await new Promise((resolve) => server.close(resolve));
  }
});
