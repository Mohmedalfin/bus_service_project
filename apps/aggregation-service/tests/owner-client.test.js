const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const { ACCESS_JWT_TTL_SECONDS, createLogger, createPublicKeyRing, createServiceTrustRegistry, verifyServiceAssertion,
  verifyActorAssertion, signAccessJwt, verifyAccessJwt } = require('@travel-booking/shared-utils');
const { createOwnerClient } = require('../src/clients/owner.client');
const { createApp } = require('../src/app');
const { loadConfig } = require('../src/config/env');

test('AGG-T49/51/52/54: signed read binding, actor propagation, redirects/JSON limits, deadlines and disconnect cancellation', async (t) => {
  const pair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const trust = createServiceTrustRegistry({ callers: { 'aggregation-service': { scopes: ['INT-04', 'INT-19'], keys: { 'agg-k1': pair.publicKey } } } });
  const ring = createPublicKeyRing({ 'access-k1': pair.publicKey });
  const accessToken = signAccessJwt({ sub: crypto.randomUUID(), role: 'CUSTOMER', kid: 'access-k1', privateKeyPem: pair.privateKey });
  const claims = verifyAccessJwt(accessToken, { keyRing: ring });
  const actor = { id: claims.sub, role: claims.role, claims, accessToken };
  let mode = 'valid';
  let closed = 0;
  let actorVerified = false;
  let count = 0;
  const upstream = http.createServer((req, res) => {
    count += 1;
    res.on('close', () => { closed += 1; });
    const scoped = req.url.startsWith('/internal/v1/bookings');
    const actorAssertion = req.headers['x-actor-assertion'] || null;
    try {
      verifyServiceAssertion(req.headers['x-service-authorization'].slice(7), {
        trustRegistry: trust, expectedAudience: scoped ? 'booking-service' : 'transport-service',
        expectedScope: scoped ? 'INT-19' : 'INT-04', method: req.method, target: req.url, actorAssertion
      });
      if (scoped) {
        verifyActorAssertion(actorAssertion, { trustRegistry: trust, expectedCaller: 'aggregation-service', expectedAudience: 'booking-service',
          expectedScope: 'INT-19', accessToken: req.headers.authorization.slice(7), verifiedAccessClaims: claims });
        actorVerified = true;
      }
    } catch (_err) { res.writeHead(401).end('{}'); return; }
    if (mode === 'slow') { return; }
    if (mode === 'redirect') { res.writeHead(302, { location: 'https://example.com' }).end('{}'); return; }
    if (mode === 'oversize') { res.end('x'.repeat(256 * 1024 + 1)); return; }
    if (mode === 'malformed') { res.end('{"data":[],"data":[],"meta":{}}'); return; }
    res.end('{"data":[],"meta":{}}');
  });
  await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => upstream.close(resolve)));
  const origin = `http://127.0.0.1:${upstream.address().port}`;
  const config = loadConfig({ loadEnvFile: false, env: { NODE_ENV: 'test', INTERNAL_HTTP_TIMEOUT_MS: '150', AGGREGATION_BUDGET_MS: '200', TRANSPORT_SERVICE_URL: origin, BOOKING_SERVICE_URL: origin },
    accessJwtKeyRing: ring, serviceSigningKey: { kid: 'agg-k1', privateKeyPem: pair.privateKey } });
  const logger = createLogger({ serviceName: 'aggregation-service', level: 'silent' });
  const client = createOwnerClient({ config, logger });
  const controller = new AbortController();
  const context = () => ({ requestId: 'agg-test', correlationId: 'agg-test', deadline: Date.now() + 200, signal: controller.signal });
  await client.read('history', { actor, query: { page: 1, limit: 20 }, context: context() });
  assert.equal(actorVerified, true);
  for (const bad of ['redirect', 'oversize', 'malformed']) {
    mode = bad;
    await assert.rejects(client.read('search', { context: context() }), { code: 'UPSTREAM_INVALID_RESPONSE' });
  }
  mode = 'slow';
  const start = Date.now();
  await assert.rejects(client.read('search', { context: context() }), { code: 'UPSTREAM_TIMEOUT' });
  assert.ok(Date.now() - start < 600);
  const pending = client.read('search', { context: context() });
  controller.abort();
  await assert.rejects(pending, { code: 'UPSTREAM_TIMEOUT' });

  const app = createApp({ config, logger });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { await app.closeResources(); await new Promise((resolve) => server.close(resolve)); });
  const url = `http://127.0.0.1:${server.address().port}/api/v1/trips?origin_city=A&destination_city=B&date=2026-12-20`;
  const before = count;
  const expired = signAccessJwt({ sub: actor.id, role: 'CUSTOMER', kid: 'access-k1', privateKeyPem: pair.privateKey, nowSeconds: Math.floor(Date.now() / 1000) - ACCESS_JWT_TTL_SECONDS - 60 });
  assert.equal((await fetch(url, { headers: { authorization: `Bearer ${expired}` } })).status, 401);
  assert.equal((await fetch(url, { headers: { authorization: 'Bearer invalid' } })).status, 401);
  assert.equal((await fetch(url + '&date=2026-12-21')).status, 400);
  assert.equal(count, before);
  const result = await fetch(url);
  assert.equal(result.status, 504);
  await result.json();
  const disconnected = new AbortController();
  const abortedFetch = fetch(url, { signal: disconnected.signal });
  const timer = setTimeout(() => disconnected.abort(), 30);
  await assert.rejects(abortedFetch, { name: 'AbortError' });
  clearTimeout(timer);
  await app.closeResources();
  assert.ok(closed >= 5);
  assert.equal((await fetch(url)).status, 504);
});
