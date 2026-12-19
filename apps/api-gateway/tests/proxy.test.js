const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const { createPublicKeyRing, signAccessJwt } = require('@travel-booking/shared-utils');
const { loadConfig } = require('../src/config/env');
const { createApp } = require('../src/app');

function generateKeys() {
  return crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });
}

test('GW-T28–T33, T35–T36, T40: Proxy forwards valid envelopes, strips spoof headers, enforces timeouts/redirects/Location, and preserves webhook raw bytes', async () => {
  const { publicKey, privateKey } = generateKeys();
  const keyRing = createPublicKeyRing({ 'px-k1': publicKey });

  let lastUpstreamReq = null;
  let upstreamMode = 'ok';
  let upstreamHitCount = 0;

  // Isolated ephemeral HTTP fixture server
  const fixtureServer = http.createServer((req, res) => {
    upstreamHitCount += 1;
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      lastUpstreamReq = {
        method: req.method,
        url: req.url,
        headers: { ...req.headers },
        rawBody: Buffer.concat(chunks).toString('utf8')
      };

      if (upstreamMode === 'redirect') {
        res.writeHead(302, { Location: 'http://127.0.0.1:9999/evil' });
        res.end();
        return;
      }
      if (upstreamMode === 'bad_location') {
        res.writeHead(201, {
          'Content-Type': 'application/json',
          Location: 'http://127.0.0.1:3004/internal/v1/bookings/1'
        });
        res.end(JSON.stringify({ data: { id: '1' }, meta: {} }));
        return;
      }
      if (upstreamMode === 'good_location') {
        res.writeHead(202, {
          'Content-Type': 'application/json',
          Location: '/api/v1/bookings/a0000000-0000-4000-8000-000000000001/status'
        });
        res.end(JSON.stringify({ data: { status: 'CREATING' }, meta: {} }));
        return;
      }
      if (upstreamMode === 'webhook_ack') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ received: true }));
        return;
      }
      if (upstreamMode === 'timeout') {
        setTimeout(() => {
          if (!res.writableEnded) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ data: { late: true } }));
          }
        }, 400);
        return;
      }
      if (upstreamMode === 'non_json') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<html>not json</html>');
        return;
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: { ok: true }, meta: {} }));
    });
  });

  await new Promise((resolve) => fixtureServer.listen(0, '127.0.0.1', resolve));
  const fixturePort = fixtureServer.address().port;
  const fixtureOrigin = `http://127.0.0.1:${fixturePort}`;

  const config = loadConfig({
    loadEnvFile: false,
    accessJwtKeyRing: keyRing,
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      GATEWAY_ENABLED_OWNERS: 'booking-service,payment-service',
      BOOKING_SERVICE_URL: fixtureOrigin,
      PAYMENT_SERVICE_URL: fixtureOrigin,
      GATEWAY_READ_TIMEOUT_MS: '120',
      GATEWAY_COMMAND_TIMEOUT_MS: '120',
      GATEWAY_PAYMENT_TIMEOUT_MS: '120'
    }
  });

  const app = createApp({ config });
  const gwServer = http.createServer(app);
  await new Promise((resolve) => gwServer.listen(0, '127.0.0.1', resolve));
  const gwPort = gwServer.address().port;
  const baseUrl = `http://127.0.0.1:${gwPort}`;

  const customerToken = signAccessJwt({ sub: crypto.randomUUID(), role: 'CUSTOMER', privateKeyPem: privateKey, kid: 'px-k1' });

  try {
    // GW-T36: Healthy gateway with valid key ring returns 200 ready; disabled owner returns 503
    assert.equal((await fetch(`${baseUrl}/health/ready`)).status, 200);
    const disabledRes = await fetch(`${baseUrl}/api/v1/trips`);
    assert.equal(disabledRes.status, 503);
    assert.equal((await disabledRes.json()).error.code, 'UPSTREAM_UNAVAILABLE');

    // GW-T08/T28/T32: Valid protected 202 with canonical relative Location, spoof headers stripped, no-store applied
    upstreamMode = 'good_location';
    const bkgRes = await fetch(`${baseUrl}/api/v1/bookings`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${customerToken}`,
        'content-type': 'application/json',
        'idempotency-key': 'valid-idemp-key-123456',
        'x-service-authorization': 'Bearer spoofed-service',
        'x-actor-assertion': 'spoofed-actor',
        'x-user-id': 'spoofed-user',
        'x-role': 'ADMIN'
      },
      body: '{"schedule_id":"a0000000-0000-4000-8000-000000000001"}'
    });
    assert.equal(bkgRes.status, 202);
    assert.equal(bkgRes.headers.get('location'), '/api/v1/bookings/a0000000-0000-4000-8000-000000000001/status');
    assert.equal(bkgRes.headers.get('cache-control'), 'no-store');
    assert.equal(lastUpstreamReq.headers['x-service-authorization'], undefined);
    assert.equal(lastUpstreamReq.headers['x-actor-assertion'], undefined);
    assert.equal(lastUpstreamReq.headers['x-user-id'], undefined);
    assert.equal(lastUpstreamReq.headers['x-role'], undefined);
    assert.equal(lastUpstreamReq.headers.authorization, `Bearer ${customerToken}`);

    // GW-T32: Absolute/internal Location rejected as 502
    upstreamMode = 'bad_location';
    assert.equal((await fetch(`${baseUrl}/api/v1/bookings`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${customerToken}`,
        'content-type': 'application/json',
        'idempotency-key': 'valid-idemp-key-123457'
      },
      body: '{}'
    })).status, 502);

    // GW-T31: Redirect and non-JSON rejected as 502
    upstreamMode = 'redirect';
    assert.equal((await fetch(`${baseUrl}/api/v1/bookings/a0000000-0000-4000-8000-000000000001/status`, {
      headers: { authorization: `Bearer ${customerToken}` }
    })).status, 502);

    upstreamMode = 'non_json';
    assert.equal((await fetch(`${baseUrl}/api/v1/bookings/a0000000-0000-4000-8000-000000000001/status`, {
      headers: { authorization: `Bearer ${customerToken}` }
    })).status, 502);

    // GW-T33: Midtrans webhook exact raw bytes preserved & { received: true } ACK forwarded
    upstreamMode = 'webhook_ack';
    const rawWebhookBody = '{"order_id":"BKG-1","status_code":"200","gross_amount":"700000.00","signature_key":"abc"}';
    const whRes = await fetch(`${baseUrl}/api/v1/webhooks/midtrans`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer should-be-dropped' },
      body: rawWebhookBody
    });
    assert.equal(whRes.status, 200);
    assert.deepEqual(await whRes.json(), { received: true });
    assert.equal(lastUpstreamReq.rawBody, rawWebhookBody);
    assert.equal(lastUpstreamReq.headers.authorization, undefined);

    // GW-T30: Upstream timeout returns 504 with zero retries
    upstreamMode = 'timeout';
    const beforeTimeoutHits = upstreamHitCount;
    const toRes = await fetch(`${baseUrl}/api/v1/bookings/a0000000-0000-4000-8000-000000000001/status`, {
      headers: { authorization: `Bearer ${customerToken}` }
    });
    assert.equal(toRes.status, 504);
    assert.equal((await toRes.json()).error.code, 'UPSTREAM_TIMEOUT');
    assert.equal(upstreamHitCount - beforeTimeoutHits, 1);

    // GW-T40: Gateway config holds no private signing key or DB credentials
    assert.equal(config.accessJwtPrivateKey, undefined);
    assert.equal(config.serviceSigningKey, undefined);
    assert.equal(config.db, undefined);
  } finally {
    app.dispose();
    await new Promise((resolve) => gwServer.close(resolve));
    await new Promise((resolve) => fixtureServer.close(resolve));
  }
});
