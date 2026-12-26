const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const {
  createLogger,
  startServiceServer,
  createPublicKeyRing,
  createServiceTrustRegistry,
  verifyAccessJwt,
  verifyServiceAssertion
} = require('@travel-booking/shared-utils');
const { loadConfig } = require('../src/config/env');
const { createApp } = require('../src/app');

function generateKeyPair() {
  return crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });
}

function httpJsonRequest(baseUrl, { method = 'GET', path, headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const payload = body === null ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8');
    const reqHeaders = { ...headers };
    if (payload !== null) {
      if (!reqHeaders['content-type']) {
        reqHeaders['content-type'] = 'application/json';
      }
      reqHeaders['content-length'] = String(payload.length);
    }

    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        method,
        path: `${url.pathname}${url.search}`,
        headers: reqHeaders
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = JSON.parse(text);
          } catch (_err) {
            json = null;
          }
          resolve({ status: res.statusCode, headers: res.headers, text, json });
        });
      }
    );
    req.on('error', reject);
    if (payload !== null) {
      req.write(payload);
    }
    req.end();
  });
}

function createMockUserServer({ trustRegistry, handler }) {
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const rawBody = Buffer.concat(chunks);
      handler(req, res, rawBody, trustRegistry);
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise((r) => server.close(r))
      });
    });
  });
}

test('Auth Service stateless flows: PUB-01, PUB-02, timeout/malformed mapping, restart, key rotation, readiness', async () => {
  const accessKeyV1 = generateKeyPair();
  const accessKeyV2 = generateKeyPair();
  const svcKey = generateKeyPair();
  const validUserId = crypto.randomUUID();
  const nowIso = '2026-01-01T00:00:00.000000Z';

  const trustRegistry = createServiceTrustRegistry({
    callers: {
      'auth-service': {
        scopes: ['INT-01', 'INT-02'],
        keys: { 'auth-svc-k1': svcKey.publicKey }
      }
    }
  });

  let userReady = true;
  let verifyMode = 'active';
  let verifyCalls = 0;

  const mockUser = await createMockUserServer({
    trustRegistry,
    handler(req, res, rawBody, registry) {
      if (req.method === 'GET' && req.url === '/health/ready') {
        res.statusCode = userReady ? 200 : 503;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ status: userReady ? 'UP' : 'NOT_READY' }));
        return;
      }

      const authz = String(req.headers['x-service-authorization'] || '');
      const token = authz.replace(/^Bearer /, '');
      const expectedScope = req.url === '/internal/v1/accounts/register' ? 'INT-01' : 'INT-02';
      verifyServiceAssertion(token, {
        trustRegistry: registry,
        expectedAudience: 'user-service',
        expectedScope,
        method: req.method,
        target: req.url,
        rawBody,
        actorAssertion: null
      });

      if (req.url === '/internal/v1/accounts/register') {
        const body = JSON.parse(rawBody.toString('utf8'));
        res.statusCode = body.idempotency_key === 'replay-key-0000000001' ? 200 : 201;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({
          data: {
            id: validUserId,
            email: body.email,
            full_name: body.full_name,
            phone: body.phone,
            role: 'CUSTOMER',
            status: 'ACTIVE',
            created_at: nowIso,
            updated_at: nowIso
          },
          meta: { request_id: 'mock', correlation_id: 'mock' }
        }));
        return;
      }

      if (req.url === '/internal/v1/credentials/verify') {
        verifyCalls += 1;
        if (verifyMode === 'timeout') {
          setTimeout(() => {
            if (!res.writableEnded) {
              res.statusCode = 200;
              res.end('{}');
            }
          }, 400);
          return;
        }
        if (verifyMode === 'malformed') {
          res.statusCode = 200;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ data: { id: 'bad-id', role: 'CUSTOMER', status: 'ACTIVE' } }));
          return;
        }
        if (verifyMode === 'disabled_leak') {
          res.statusCode = 200;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({
            data: {
              id: validUserId,
              email: 'cust@example.test',
              full_name: 'Disabled Leak',
              phone: null,
              role: 'CUSTOMER',
              status: 'DISABLED',
              created_at: nowIso,
              updated_at: nowIso
            }
          }));
          return;
        }
        res.statusCode = 200;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({
          data: {
            id: validUserId,
            email: 'cust@example.test',
            full_name: 'Customer Test',
            phone: null,
            role: 'CUSTOMER',
            status: 'ACTIVE',
            created_at: nowIso,
            updated_at: nowIso
          },
          meta: { request_id: 'mock', correlation_id: 'mock' }
        }));
      }
    }
  });

  async function startAuth(accessSigningKey, timeoutMs = 200) {
    const config = loadConfig({
      loadEnvFile: false,
      env: {
        NODE_ENV: 'test',
        HOST: '127.0.0.1',
        PORT: '3001',
        LOG_LEVEL: 'error',
        USER_SERVICE_URL: mockUser.url,
        INTERNAL_HTTP_TIMEOUT_MS: String(timeoutMs)
      },
      accessSigningKey,
      serviceSigningKey: { kid: 'auth-svc-k1', privateKeyPem: svcKey.privateKey }
    });
    const logger = createLogger({ serviceName: 'auth-service', level: 'error', sink: () => {} });
    const app = createApp({ config, logger });
    const started = await startServiceServer({ app, config: { ...config, port: 0 }, logger, installSignalHandlers: false });
    const { port } = started.server.address();
    return {
      url: `http://127.0.0.1:${port}`,
      shutdown: () => started.shutdown('TEST')
    };
  }

  let authV1 = null;
  try {
    authV1 = await startAuth({ kid: 'access-k1', privateKeyPem: accessKeyV1.privateKey });
    // AU-T48: readiness mirrors User Service readiness
    const readyUp = await httpJsonRequest(authV1.url, { method: 'GET', path: '/health/ready' });
    assert.equal(readyUp.status, 200);
    userReady = false;
    const readyDown = await httpJsonRequest(authV1.url, { method: 'GET', path: '/health/ready' });
    assert.equal(readyDown.status, 503);
    userReady = true;

    // PUB-01 register returns 201 and NO access_token
    const reg = await httpJsonRequest(authV1.url, {
      method: 'POST',
      path: '/api/v1/auth/register',
      headers: { 'idempotency-key': 'reg-key-000000000001' },
      body: {
        full_name: 'Customer Test',
        email: 'Cust@Example.Test',
        password: 'ValidPassword123!'
      }
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.headers['cache-control'], 'no-store');
    assert.equal(reg.json.data.email, 'cust@example.test');
    assert.equal(reg.json.data.access_token, undefined);

    // PUB-02 login issues valid RS256 at+jwt (8 jam)
    const loginV1 = await httpJsonRequest(authV1.url, {
      method: 'POST',
      path: '/api/v1/auth/login',
      body: { email: 'cust@example.test', password: 'ValidPassword123!' }
    });
    assert.equal(loginV1.status, 200);
    assert.equal(loginV1.headers['cache-control'], 'no-store');
    assert.equal(loginV1.json.data.token_type, 'Bearer');
    assert.equal(loginV1.json.data.expires_in, 28800);
    const tokenV1 = loginV1.json.data.access_token;

    // AU-T15: malformed User Service response -> 502, no JWT minted
    verifyMode = 'malformed';
    const badRes = await httpJsonRequest(authV1.url, {
      method: 'POST',
      path: '/api/v1/auth/login',
      body: { email: 'cust@example.test', password: 'ValidPassword123!' }
    });
    assert.equal(badRes.status, 502);
    assert.equal(badRes.json.error.code, 'UPSTREAM_INVALID_RESPONSE');

    // Non-ACTIVE user leaked by User Service -> 502, no JWT minted
    verifyMode = 'disabled_leak';
    const disabledRes = await httpJsonRequest(authV1.url, {
      method: 'POST',
      path: '/api/v1/auth/login',
      body: { email: 'cust@example.test', password: 'ValidPassword123!' }
    });
    assert.equal(disabledRes.status, 502);

    // AU-T16: User Service timeout -> 504 UPSTREAM_TIMEOUT with ZERO automatic retries
    verifyMode = 'timeout';
    const callsBeforeTimeout = verifyCalls;
    const timeoutRes = await httpJsonRequest(authV1.url, {
      method: 'POST',
      path: '/api/v1/auth/login',
      body: { email: 'cust@example.test', password: 'ValidPassword123!' }
    });
    assert.equal(timeoutRes.status, 504);
    assert.equal(timeoutRes.json.error.code, 'UPSTREAM_TIMEOUT');
    assert.equal(verifyCalls - callsBeforeTimeout, 1);
    verifyMode = 'active';

    // AU-T24 & AU-T25: Restart Auth Service with rotated key v2; overlap verifies both v1 and v2; retiring v1 rejects v1.
    await authV1.shutdown();
    const authV2 = await startAuth({ kid: 'access-k2', privateKeyPem: accessKeyV2.privateKey });
    try {
      const loginV2 = await httpJsonRequest(authV2.url, {
        method: 'POST',
        path: '/api/v1/auth/login',
        body: { email: 'cust@example.test', password: 'ValidPassword123!' }
      });
      assert.equal(loginV2.status, 200);
      const tokenV2 = loginV2.json.data.access_token;

      const overlapRing = createPublicKeyRing({
        'access-k1': accessKeyV1.publicKey,
        'access-k2': accessKeyV2.publicKey
      });
      const claimsV1 = verifyAccessJwt(tokenV1, { keyRing: overlapRing });
      const claimsV2 = verifyAccessJwt(tokenV2, { keyRing: overlapRing });
      assert.equal(claimsV1.kid, 'access-k1');
      assert.equal(claimsV2.kid, 'access-k2');

      const retiredRing = createPublicKeyRing({ 'access-k2': accessKeyV2.publicKey });
      assert.throws(() => verifyAccessJwt(tokenV1, { keyRing: retiredRing }), {
        code: 'INVALID_TOKEN',
        statusCode: 401
      });
      assert.equal(verifyAccessJwt(tokenV2, { keyRing: retiredRing }).kid, 'access-k2');
    } finally {
      await authV2.shutdown();
    }
  } finally {
    if (authV1) {
      await authV1.shutdown();
    }
    await mockUser.close();
  }
});
