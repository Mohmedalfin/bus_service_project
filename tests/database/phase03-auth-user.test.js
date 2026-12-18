const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const argon2 = require('argon2');
const {
  createLogger,
  startServiceServer,
  createPublicKeyRing,
  createServiceTrustRegistry,
  signServiceAssertion,
  signActorAssertion,
  verifyAccessJwt
} = require('@travel-booking/shared-utils');
const { getOwnerCredentials, openDedicatedConnection } = require('../../scripts/db/cli-utils');
const { loadConfig: loadGatewayConfig } = require('../../apps/api-gateway/src/config/env');
const { createApp: createGatewayApp } = require('../../apps/api-gateway/src/app');
const { loadConfig: loadAuthConfig } = require('../../apps/auth-service/src/config/env');
const { createApp: createAuthApp } = require('../../apps/auth-service/src/app');
const { loadConfig: loadUserConfig } = require('../../apps/user-service/src/config/env');
const { createApp: createUserApp } = require('../../apps/user-service/src/app');

const DB_HOST = process.env.DB_HOST || '127.0.0.1';
const DB_PORT = Number(process.env.DB_PORT || 3306);

function generateRsaPair() {
  return crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });
}

function rawHttpRequest(baseUrl, { method = 'GET', path, headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const payload = body === null
      ? null
      : (Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8'));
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

test('Phase 03 E2E (Gateway + Auth + User + live user_db_test): PUB-01..PUB-07, INT-01..INT-03, security, concurrency, and Argon2 benchmark', async () => {
  const runId = crypto.randomBytes(6).toString('hex');
  const createdUserIds = [];
  const runtimeCreds = getOwnerCredentials('user', 'test', 'runtime');
  const migratorCreds = getOwnerCredentials('user', 'test', 'migrator');

  const accessPair = generateRsaPair();
  const authSvcPair = generateRsaPair();
  const transportSvcPair = generateRsaPair();
  const bookingSvcPair = generateRsaPair();

  const accessKeyRing = createPublicKeyRing({ 'p03-access-k1': accessPair.publicKey });
  const serviceTrustRegistry = createServiceTrustRegistry({
    callers: {
      'auth-service': {
        scopes: ['INT-01', 'INT-02'],
        keys: { 'p03-auth-k1': authSvcPair.publicKey }
      },
      'transport-service': {
        scopes: ['INT-03'],
        keys: { 'p03-transport-k1': transportSvcPair.publicKey }
      },
      'booking-service': {
        scopes: ['INT-03'],
        keys: { 'p03-booking-k1': bookingSvcPair.publicKey }
      }
    }
  });

  const capturedLogs = [];
  const sink = (entry) => { capturedLogs.push(JSON.stringify(entry)); };

  // Start User Service against live user_db_test using least-privilege runtime credentials.
  const userConfig = loadUserConfig({
    loadEnvFile: false,
    env: {
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: '3002',
      LOG_LEVEL: 'info',
      DB_HOST,
      DB_PORT: String(DB_PORT),
      DB_NAME: 'user_db_test',
      DB_USER: runtimeCreds.user,
      DB_PASSWORD: runtimeCreds.password,
      ARGON2_MAX_CONCURRENCY: '4',
      LOGIN_ACCOUNT_RATE_LIMIT: '5',
      LOGIN_ACCOUNT_WINDOW_MS: '60000',
      INTERNAL_RATE_LIMIT: '200'
    },
    accessJwtKeyRing: accessKeyRing,
    serviceTrustRegistry
  });
  const userLogger = createLogger({ serviceName: 'user-service', level: 'info', sink });
  const userApp = createUserApp({ config: userConfig, logger: userLogger });
  const userServer = await startServiceServer({
    app: userApp,
    config: { ...userConfig, port: 0 },
    logger: userLogger,
    onClose: () => userApp.closeResources(),
    installSignalHandlers: false
  });
  const userUrl = `http://127.0.0.1:${userServer.server.address().port}`;

  // Start stateless Auth Service pointing to User Service.
  const authConfig = loadAuthConfig({
    loadEnvFile: false,
    env: {
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: '3001',
      LOG_LEVEL: 'info',
      USER_SERVICE_URL: userUrl,
      INTERNAL_HTTP_TIMEOUT_MS: '5000',
      ACCESS_JWT_TTL_SECONDS: '900',
      SERVICE_ASSERTION_TTL_SECONDS: '60'
    },
    accessSigningKey: { kid: 'p03-access-k1', privateKeyPem: accessPair.privateKey },
    serviceSigningKey: { kid: 'p03-auth-k1', privateKeyPem: authSvcPair.privateKey }
  });
  const authLogger = createLogger({ serviceName: 'auth-service', level: 'info', sink });
  const authApp = createAuthApp({ config: authConfig, logger: authLogger });
  const authServer = await startServiceServer({
    app: authApp,
    config: { ...authConfig, port: 0 },
    logger: authLogger,
    installSignalHandlers: false
  });
  const authUrl = `http://127.0.0.1:${authServer.server.address().port}`;

  // Start real API Gateway with ONLY auth-service and user-service activated.
  const gatewayConfig = loadGatewayConfig({
    loadEnvFile: false,
    env: {
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: '3000',
      LOG_LEVEL: 'info',
      GATEWAY_ENABLED_OWNERS: 'auth-service,user-service',
      AUTH_SERVICE_URL: authUrl,
      USER_SERVICE_URL: userUrl
    },
    accessJwtKeyRing: accessKeyRing
  });
  const gatewayLogger = createLogger({ serviceName: 'api-gateway', level: 'info', sink });
  const gatewayApp = createGatewayApp({ config: gatewayConfig, logger: gatewayLogger });
  const gatewayServer = await startServiceServer({
    app: gatewayApp,
    config: { ...gatewayConfig, port: 0 },
    logger: gatewayLogger,
    installSignalHandlers: false
  });
  const gatewayUrl = `http://127.0.0.1:${gatewayServer.server.address().port}`;

  const adminConn = await openDedicatedConnection({
    host: DB_HOST,
    port: DB_PORT,
    user: migratorCreds.user,
    password: migratorCreds.password,
    database: 'user_db_test'
  });

  const admin1Id = crypto.randomUUID();
  const admin2Id = crypto.randomUUID();
  const lowCostUserId = crypto.randomUUID();
  const disabledUserId = crypto.randomUUID();
  const adminPassword = `AdminPass-${runId}-99!`;
  const lowCostPassword = `LowCostPass-${runId}-77!`;
  const disabledPassword = `DisabledPass-${runId}-55!`;
  const custPassword = `CustomerPass-${runId}-11!`;
  const opPassword = `OperatorPass-${runId}-22!`;

  try {
    // 0. Readiness checks on all three services
    assert.equal((await rawHttpRequest(userUrl, { path: '/health/ready' })).status, 200);
    assert.equal((await rawHttpRequest(authUrl, { path: '/health/ready' })).status, 200);
    assert.equal((await rawHttpRequest(gatewayUrl, { path: '/health/ready' })).status, 200);

    // Seed isolated test-only fixtures (2 admins, 1 low-cost user for rehash, 1 disabled user)
    const nowUtc = '2026-12-20 00:00:00.000000';
    const adminHash = await argon2.hash(adminPassword, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
      hashLength: 32
    });
    const lowCostHash = await argon2.hash(lowCostPassword, {
      type: argon2.argon2id,
      memoryCost: 8192,
      timeCost: 1,
      parallelism: 1,
      hashLength: 32
    });
    const disabledHash = await argon2.hash(disabledPassword, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
      hashLength: 32
    });

    const fixtureRows = [
      [admin1Id, `p03-admin1-${runId}@example.test`, adminHash, 'Phase03 Admin One', '+628111000001', 'ADMIN', 'ACTIVE', nowUtc, nowUtc, null],
      [admin2Id, `p03-admin2-${runId}@example.test`, adminHash, 'Phase03 Admin Two', '+628111000002', 'ADMIN', 'ACTIVE', nowUtc, nowUtc, null],
      [lowCostUserId, `p03-lowcost-${runId}@example.test`, lowCostHash, 'Phase03 LowCost User', '+628111000003', 'CUSTOMER', 'ACTIVE', nowUtc, nowUtc, null],
      [disabledUserId, `p03-disabled-${runId}@example.test`, disabledHash, 'Phase03 Disabled User', '+628111000004', 'CUSTOMER', 'DISABLED', nowUtc, nowUtc, nowUtc]
    ];
    for (const row of fixtureRows) {
      await adminConn.execute(
        `INSERT INTO users (id, email, password_hash, full_name, phone, role, status, created_at, updated_at, disabled_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        row
      );
      createdUserIds.push(row[0]);
    }

    // 1. AU-T01, AU-T02, AU-T03, AU-T05, AU-T06, AU-T07: Register customer via Gateway
    const custEmail = `p03-cust-${runId}@example.test`;
    const regKey = `p03-reg-${runId}-000001`;
    const reg1 = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/auth/register',
      headers: { 'idempotency-key': regKey },
      body: {
        full_name: 'Pelanggan Baru Phase03',
        email: `  ${custEmail.toUpperCase()}  `,
        password: custPassword,
        phone: '+628123456789'
      }
    });
    assert.equal(reg1.status, 201);
    assert.equal(reg1.headers['cache-control'], 'no-store');
    assert.equal(reg1.json.data.email, custEmail);
    assert.equal(reg1.json.data.role, 'CUSTOMER');
    assert.equal(reg1.json.data.status, 'ACTIVE');
    assert.equal(reg1.json.data.access_token, undefined);
    assert.equal(reg1.json.data.password_hash, undefined);
    const custId = reg1.json.data.id;
    createdUserIds.push(custId);

    // Role injection rejected (tested against Auth directly to preserve Gateway 5/min register budget)
    const roleInject = await rawHttpRequest(authUrl, {
      method: 'POST',
      path: '/api/v1/auth/register',
      headers: { 'idempotency-key': `p03-role-${runId}-000001` },
      body: {
        full_name: 'Bad Role',
        email: `p03-role-${runId}@example.test`,
        password: custPassword,
        role: 'ADMIN'
      }
    });
    assert.equal(roleInject.status, 422);

    // Idempotent replay returns 200 with exact same user ID
    const regReplay = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/auth/register',
      headers: { 'idempotency-key': regKey },
      body: {
        full_name: 'Pelanggan Baru Phase03',
        email: custEmail,
        password: custPassword,
        phone: '+628123456789'
      }
    });
    assert.equal(regReplay.status, 200);
    assert.equal(regReplay.json.data.id, custId);

    // Payload mismatch on same idempotency key -> 409 IDEMPOTENCY_CONFLICT
    const regConflictPayload = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/auth/register',
      headers: { 'idempotency-key': regKey },
      body: {
        full_name: 'Different Name',
        email: custEmail,
        password: custPassword,
        phone: '+628123456789'
      }
    });
    assert.equal(regConflictPayload.status, 409);
    assert.equal(regConflictPayload.json.error.code, 'IDEMPOTENCY_CONFLICT');

    // Password mismatch on same idempotency key -> 409 IDEMPOTENCY_CONFLICT
    const regConflictPass = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/auth/register',
      headers: { 'idempotency-key': regKey },
      body: {
        full_name: 'Pelanggan Baru Phase03',
        email: custEmail,
        password: `Wrong-${custPassword}`,
        phone: '+628123456789'
      }
    });
    assert.equal(regConflictPass.status, 409);
    assert.equal(regConflictPass.json.error.code, 'IDEMPOTENCY_CONFLICT');

    // Duplicate normalized email with new key -> 409 EMAIL_UNAVAILABLE
    const dupEmailRes = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/auth/register',
      headers: { 'idempotency-key': `p03-dup-${runId}-000001` },
      body: {
        full_name: 'Duplicate Email',
        email: custEmail.toUpperCase(),
        password: custPassword
      }
    });
    assert.equal(dupEmailRes.status, 409);
    assert.equal(dupEmailRes.json.error.code, 'EMAIL_UNAVAILABLE');

    // 2. AU-T04: Parallel duplicate registration race -> exactly 1x 201, others 409 EMAIL_UNAVAILABLE
    const raceEmail = `p03-race-${runId}@example.test`;
    const raceResults = await Promise.all([1, 2, 3].map((i) =>
      rawHttpRequest(authUrl, {
        method: 'POST',
        path: '/api/v1/auth/register',
        headers: { 'idempotency-key': `p03-race-${runId}-00000${i}` },
        body: {
          full_name: `Race User ${i}`,
          email: raceEmail,
          password: custPassword
        }
      })
    ));
    const raceCreated = raceResults.filter((r) => r.status === 201);
    const raceConflicts = raceResults.filter((r) => r.status === 409 && r.json.error.code === 'EMAIL_UNAVAILABLE');
    assert.equal(raceCreated.length, 1);
    assert.equal(raceConflicts.length, 2);
    createdUserIds.push(raceCreated[0].json.data.id);

    // 3. AU-T12: Verify unique Argon2id salts for identical password across 2 users
    const [hashRows] = await adminConn.execute(
      'SELECT id, password_hash FROM users WHERE id IN (?, ?)',
      [custId, raceCreated[0].json.data.id]
    );
    assert.equal(hashRows.length, 2);
    assert.ok(hashRows[0].password_hash.startsWith('$argon2id$v=19$m=19456,t=2,p=1$'));
    assert.notEqual(hashRows[0].password_hash, hashRows[1].password_hash);

    // 4. AU-T13, AU-T14: Login valid + generic 401 for unknown/wrong/disabled
    const custLogin = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/auth/login',
      body: { email: custEmail, password: custPassword }
    });
    assert.equal(custLogin.status, 200);
    assert.equal(custLogin.headers['cache-control'], 'no-store');
    assert.equal(custLogin.json.data.token_type, 'Bearer');
    assert.equal(custLogin.json.data.expires_in, 900);
    const custToken = custLogin.json.data.access_token;
    const custClaims = verifyAccessJwt(custToken, { keyRing: accessKeyRing });
    assert.equal(custClaims.sub, custId);
    assert.equal(custClaims.role, 'CUSTOMER');

    const unknownLogin = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/auth/login',
      body: { email: `p03-unknown-${runId}@example.test`, password: custPassword }
    });
    const wrongPassLogin = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/auth/login',
      body: { email: custEmail, password: 'WrongPassword12345!' }
    });
    const disabledLogin = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/auth/login',
      body: { email: `p03-disabled-${runId}@example.test`, password: disabledPassword }
    });
    assert.equal(unknownLogin.status, 401);
    assert.equal(wrongPassLogin.status, 401);
    assert.equal(disabledLogin.status, 401);
    assert.equal(unknownLogin.json.error.code, 'INVALID_CREDENTIALS');
    assert.equal(wrongPassLogin.json.error.code, 'INVALID_CREDENTIALS');
    assert.equal(disabledLogin.json.error.code, 'INVALID_CREDENTIALS');
    assert.equal(unknownLogin.json.error.message, disabledLogin.json.error.message);

    // 5. AU-T17: Conditional rehash from lower cost (m=8192,t=1,p=1) to baseline (m=19456,t=2,p=1)
    const lowCostLogin = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/auth/login',
      body: { email: `p03-lowcost-${runId}@example.test`, password: lowCostPassword }
    });
    assert.equal(lowCostLogin.status, 200);
    const [upgradedRows] = await adminConn.execute('SELECT password_hash FROM users WHERE id = ?', [lowCostUserId]);
    assert.ok(upgradedRows[0].password_hash.startsWith('$argon2id$v=19$m=19456,t=2,p=1$'));

    // 6. AU-T18: Per-account login rate limit (5/min/account -> 6th returns 429 + Retry-After)
    const rlEmail = `p03-rl-${runId}@example.test`;
    for (let i = 0; i < 5; i += 1) {
      const attempt = await rawHttpRequest(authUrl, {
        method: 'POST',
        path: '/api/v1/auth/login',
        body: { email: rlEmail, password: 'WrongPassword12345!' }
      });
      assert.equal(attempt.status, 401);
    }
    const rlBlocked = await rawHttpRequest(authUrl, {
      method: 'POST',
      path: '/api/v1/auth/login',
      body: { email: rlEmail, password: 'WrongPassword12345!' }
    });
    assert.equal(rlBlocked.status, 429);
    assert.equal(rlBlocked.json.error.code, 'RATE_LIMITED');
    assert.ok(Number(rlBlocked.headers['retry-after']) >= 1);

    // 7. AU-T19: Argon2 max concurrency cap (=4) enforced under parallel burst
    const burstResults = await Promise.all(
      Array.from({ length: 8 }, (_, idx) =>
        rawHttpRequest(authUrl, {
          method: 'POST',
          path: '/api/v1/auth/login',
          body: { email: `p03-burst-${idx}-${runId}@example.test`, password: 'BurstPassword12345!' }
        })
      )
    );
    assert.ok(burstResults.some((r) => r.status === 429), 'Expected excess parallel Argon2 attempts to be rejected with 429');
    assert.ok(userApp.locals.services.credentialsService.getPeakConcurrency() <= 4);

    // 8. AU-T26, AU-T27, AU-T28: Profile GET & PATCH via Gateway + audit row
    const getMe = await rawHttpRequest(gatewayUrl, {
      method: 'GET',
      path: '/api/v1/users/me',
      headers: { authorization: `Bearer ${custToken}` }
    });
    assert.equal(getMe.status, 200);
    assert.equal(getMe.headers['cache-control'], 'no-store');
    assert.equal(getMe.json.data.id, custId);

    const patchMe = await rawHttpRequest(gatewayUrl, {
      method: 'PATCH',
      path: '/api/v1/users/me',
      headers: { authorization: `Bearer ${custToken}` },
      body: { full_name: 'Pelanggan Updated Phase03', phone: '+6281999888777' }
    });
    assert.equal(patchMe.status, 200);
    assert.equal(patchMe.json.data.full_name, 'Pelanggan Updated Phase03');
    assert.equal(patchMe.json.data.phone, '+6281999888777');

    const badPatch = await rawHttpRequest(gatewayUrl, {
      method: 'PATCH',
      path: '/api/v1/users/me',
      headers: { authorization: `Bearer ${custToken}` },
      body: { role: 'ADMIN' }
    });
    assert.equal(badPatch.status, 422);

    const [profileAudits] = await adminConn.execute(
      "SELECT action, resource_id FROM audit_events WHERE resource_id = ? AND action = 'PROFILE_UPDATED'",
      [custId]
    );
    assert.equal(profileAudits.length, 1);

    // 9. AU-T29..AU-T35: Admin operator provision, cross-admin replay isolation, list pagination, disable/re-enable, immediate 403
    const admin1Login = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/auth/login',
      body: { email: `p03-admin1-${runId}@example.test`, password: adminPassword }
    });
    const admin2Login = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/auth/login',
      body: { email: `p03-admin2-${runId}@example.test`, password: adminPassword }
    });
    assert.equal(admin1Login.status, 200);
    assert.equal(admin2Login.status, 200);
    const admin1Token = admin1Login.json.data.access_token;
    const admin2Token = admin2Login.json.data.access_token;

    // Customer forbidden from admin endpoints
    const custAdminDeny = await rawHttpRequest(gatewayUrl, {
      method: 'GET',
      path: '/api/v1/admin/users/operators',
      headers: { authorization: `Bearer ${custToken}` }
    });
    assert.equal(custAdminDeny.status, 403);

    const opEmail = `p03-op-${runId}@example.test`;
    const opKey = `p03-opkey-${runId}-0001`;
    const opCreate = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/admin/users/operators',
      headers: {
        authorization: `Bearer ${admin1Token}`,
        'idempotency-key': opKey
      },
      body: {
        full_name: 'Operator Phase03',
        email: opEmail,
        password: opPassword,
        phone: '+6281333000111'
      }
    });
    assert.equal(opCreate.status, 201);
    assert.equal(opCreate.json.data.role, 'OPERATOR');
    assert.equal(opCreate.json.data.status, 'ACTIVE');
    const opId = opCreate.json.data.id;
    createdUserIds.push(opId);

    // Same admin replay -> 200
    const opReplay = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/admin/users/operators',
      headers: {
        authorization: `Bearer ${admin1Token}`,
        'idempotency-key': opKey
      },
      body: {
        full_name: 'Operator Phase03',
        email: opEmail,
        password: opPassword,
        phone: '+6281333000111'
      }
    });
    assert.equal(opReplay.status, 200);
    assert.equal(opReplay.json.data.id, opId);

    // AU-T30: Different admin reusing same key with same email gets 409 EMAIL_UNAVAILABLE (NOT admin1's replay!)
    const crossAdminReplay = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/admin/users/operators',
      headers: {
        authorization: `Bearer ${admin2Token}`,
        'idempotency-key': opKey
      },
      body: {
        full_name: 'Operator Phase03',
        email: opEmail,
        password: opPassword,
        phone: '+6281333000111'
      }
    });
    assert.equal(crossAdminReplay.status, 409);
    assert.equal(crossAdminReplay.json.error.code, 'EMAIL_UNAVAILABLE');

    // Operator list pagination (PUB-06)
    const opList = await rawHttpRequest(gatewayUrl, {
      method: 'GET',
      path: '/api/v1/admin/users/operators?page=1&limit=2&status=ACTIVE',
      headers: { authorization: `Bearer ${admin1Token}` }
    });
    assert.equal(opList.status, 200);
    assert.ok(Array.isArray(opList.json.data));
    assert.ok(opList.json.data.every((u) => u.role === 'OPERATOR' && u.status === 'ACTIVE'));
    assert.equal(opList.json.meta.pagination.page, 1);
    assert.equal(opList.json.meta.pagination.limit, 2);
    assert.equal(typeof opList.json.meta.pagination.has_more, 'boolean');

    // Operator logs in -> gets valid JWT
    const opLogin = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/auth/login',
      body: { email: opEmail, password: opPassword }
    });
    assert.equal(opLogin.status, 200);
    const opToken = opLogin.json.data.access_token;

    // Non-operator target on PUB-07 returns 404
    const nonOpPatch = await rawHttpRequest(gatewayUrl, {
      method: 'PATCH',
      path: `/api/v1/admin/users/operators/${custId}/status`,
      headers: { authorization: `Bearer ${admin1Token}` },
      body: { status: 'DISABLED' }
    });
    assert.equal(nonOpPatch.status, 404);

    // Disable operator (PUB-07)
    const disableOp = await rawHttpRequest(gatewayUrl, {
      method: 'PATCH',
      path: `/api/v1/admin/users/operators/${opId}/status`,
      headers: { authorization: `Bearer ${admin1Token}` },
      body: { status: 'DISABLED' }
    });
    assert.equal(disableOp.status, 200);
    assert.equal(disableOp.json.data.status, 'DISABLED');

    // AU-T35: Disabled operator's existing valid JWT immediately fails with 403 ACCOUNT_DISABLED on next request
    const disabledMe = await rawHttpRequest(gatewayUrl, {
      method: 'GET',
      path: '/api/v1/users/me',
      headers: { authorization: `Bearer ${opToken}` }
    });
    assert.equal(disabledMe.status, 403);
    assert.equal(disabledMe.json.error.code, 'ACCOUNT_DISABLED');

    // Re-enable operator -> existing valid JWT works again
    const reenableOp = await rawHttpRequest(gatewayUrl, {
      method: 'PATCH',
      path: `/api/v1/admin/users/operators/${opId}/status`,
      headers: { authorization: `Bearer ${admin1Token}` },
      body: { status: 'ACTIVE' }
    });
    assert.equal(reenableOp.status, 200);
    assert.equal(reenableOp.json.data.status, 'ACTIVE');
    const reenabledMe = await rawHttpRequest(gatewayUrl, {
      method: 'GET',
      path: '/api/v1/users/me',
      headers: { authorization: `Bearer ${opToken}` }
    });
    assert.equal(reenabledMe.status, 200);

    // 10. AU-T36..AU-T42: Internal security matrix (INT-01, INT-02, INT-03)
    // Missing service auth -> 401
    const noSvcAuth = await rawHttpRequest(userUrl, {
      method: 'POST',
      path: '/internal/v1/credentials/verify',
      body: { email: custEmail, password: custPassword }
    });
    assert.equal(noSvcAuth.status, 401);
    assert.equal(noSvcAuth.json.error.code, 'INVALID_SERVICE_IDENTITY');

    // Body hash tamper -> 401
    const signedBody = Buffer.from(JSON.stringify({ email: custEmail, password: custPassword }), 'utf8');
    const tamperedBody = Buffer.from(JSON.stringify({ email: custEmail, password: 'TamperedPassword123!' }), 'utf8');
    const validSvcTokenForOriginal = signServiceAssertion({
      caller: 'auth-service',
      audience: 'user-service',
      scope: 'INT-02',
      method: 'POST',
      target: '/internal/v1/credentials/verify',
      rawBody: signedBody,
      privateKeyPem: authSvcPair.privateKey,
      kid: 'p03-auth-k1'
    });
    const tamperedRes = await rawHttpRequest(userUrl, {
      method: 'POST',
      path: '/internal/v1/credentials/verify',
      headers: { 'x-service-authorization': `Bearer ${validSvcTokenForOriginal}` },
      body: tamperedBody
    });
    assert.equal(tamperedRes.status, 401);

    // auth-service calling INT-03 -> 403 CALLER_NOT_ALLOWED
    const admin1Claims = verifyAccessJwt(admin1Token, { keyRing: accessKeyRing });
    const authActorAssertion = signActorAssertion({
      caller: 'auth-service',
      sub: admin1Id,
      role: 'ADMIN',
      audience: 'user-service',
      scope: 'INT-03',
      accessToken: admin1Token,
      accessTokenExp: admin1Claims.exp,
      privateKeyPem: authSvcPair.privateKey,
      kid: 'p03-auth-k1'
    });
    const authCallingInt03Token = signServiceAssertion({
      caller: 'auth-service',
      audience: 'user-service',
      scope: 'INT-03',
      method: 'GET',
      target: `/internal/v1/identities/${admin1Id}`,
      actorAssertion: authActorAssertion,
      privateKeyPem: authSvcPair.privateKey,
      kid: 'p03-auth-k1'
    });
    const authInt03Deny = await rawHttpRequest(userUrl, {
      method: 'GET',
      path: `/internal/v1/identities/${admin1Id}`,
      headers: {
        authorization: `Bearer ${admin1Token}`,
        'x-service-authorization': `Bearer ${authCallingInt03Token}`,
        'x-actor-assertion': authActorAssertion
      }
    });
    assert.equal(authInt03Deny.status, 403);
    assert.equal(authInt03Deny.json.error.code, 'CALLER_NOT_ALLOWED');

    // INT-03 self lookup by booking-service -> 200
    const bookingSelfActor = signActorAssertion({
      caller: 'booking-service',
      sub: custId,
      role: 'CUSTOMER',
      audience: 'user-service',
      scope: 'INT-03',
      accessToken: custToken,
      accessTokenExp: custClaims.exp,
      privateKeyPem: bookingSvcPair.privateKey,
      kid: 'p03-booking-k1'
    });
    const bookingSelfSvc = signServiceAssertion({
      caller: 'booking-service',
      audience: 'user-service',
      scope: 'INT-03',
      method: 'GET',
      target: `/internal/v1/identities/${custId}`,
      actorAssertion: bookingSelfActor,
      privateKeyPem: bookingSvcPair.privateKey,
      kid: 'p03-booking-k1'
    });
    const selfIdentityRes = await rawHttpRequest(userUrl, {
      method: 'GET',
      path: `/internal/v1/identities/${custId}`,
      headers: {
        authorization: `Bearer ${custToken}`,
        'x-service-authorization': `Bearer ${bookingSelfSvc}`,
        'x-actor-assertion': bookingSelfActor
      }
    });
    assert.equal(selfIdentityRes.status, 200);
    assert.equal(selfIdentityRes.json.data.id, custId);
    assert.equal(selfIdentityRes.json.data.role, 'CUSTOMER');
    assert.equal(selfIdentityRes.json.data.status, 'ACTIVE');
    assert.equal(selfIdentityRes.json.data.email, undefined);

    // INT-03 transport-service active ADMIN looking up OPERATOR -> 200
    const transportActor = signActorAssertion({
      caller: 'transport-service',
      sub: admin1Id,
      role: 'ADMIN',
      audience: 'user-service',
      scope: 'INT-03',
      accessToken: admin1Token,
      accessTokenExp: admin1Claims.exp,
      privateKeyPem: transportSvcPair.privateKey,
      kid: 'p03-transport-k1'
    });
    const transportOpSvc = signServiceAssertion({
      caller: 'transport-service',
      audience: 'user-service',
      scope: 'INT-03',
      method: 'GET',
      target: `/internal/v1/identities/${opId}`,
      actorAssertion: transportActor,
      privateKeyPem: transportSvcPair.privateKey,
      kid: 'p03-transport-k1'
    });
    const transportOpLookup = await rawHttpRequest(userUrl, {
      method: 'GET',
      path: `/internal/v1/identities/${opId}`,
      headers: {
        authorization: `Bearer ${admin1Token}`,
        'x-service-authorization': `Bearer ${transportOpSvc}`,
        'x-actor-assertion': transportActor
      }
    });
    assert.equal(transportOpLookup.status, 200);
    assert.equal(transportOpLookup.json.data.id, opId);
    assert.equal(transportOpLookup.json.data.role, 'OPERATOR');

    // INT-03 transport-service active ADMIN looking up CUSTOMER -> 404
    const transportCustSvc = signServiceAssertion({
      caller: 'transport-service',
      audience: 'user-service',
      scope: 'INT-03',
      method: 'GET',
      target: `/internal/v1/identities/${custId}`,
      actorAssertion: transportActor,
      privateKeyPem: transportSvcPair.privateKey,
      kid: 'p03-transport-k1'
    });
    const transportCustLookup = await rawHttpRequest(userUrl, {
      method: 'GET',
      path: `/internal/v1/identities/${custId}`,
      headers: {
        authorization: `Bearer ${admin1Token}`,
        'x-service-authorization': `Bearer ${transportCustSvc}`,
        'x-actor-assertion': transportActor
      }
    });
    assert.equal(transportCustLookup.status, 404);

    // 11. AU-T44 & AU-T45: Gateway blocks /internal/*, future owners return 503, SQLi safely rejected
    const gwInternal = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/internal/v1/credentials/verify',
      body: { email: custEmail, password: custPassword }
    });
    assert.equal(gwInternal.status, 404);

    const futureOwner = await rawHttpRequest(gatewayUrl, {
      method: 'GET',
      path: '/api/v1/trips'
    });
    assert.equal(futureOwner.status, 503);
    assert.equal(futureOwner.json.error.code, 'UPSTREAM_UNAVAILABLE');

    const sqliLogin = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/auth/login',
      body: { email: "' OR '1'='1'--@example.test", password: 'SomePassword123!' }
    });
    assert.ok(sqliLogin.status === 401 || sqliLogin.status === 422);

    // 12. AU-T47: Secret/PII leak check across all captured logs
    assert.ok(capturedLogs.length > 10, 'Expected real structured logs to be captured');
    const joinedLogs = capturedLogs.join('\n');
    assert.equal(joinedLogs.includes(custPassword), false);
    assert.equal(joinedLogs.includes(adminPassword), false);
    assert.equal(joinedLogs.includes(opPassword), false);
    assert.equal(joinedLogs.includes(custToken), false);
    assert.equal(joinedLogs.includes(admin1Token), false);
    assert.equal(joinedLogs.includes('$argon2id$'), false);

    // 13. Argon2id latency & memory benchmark verification (m=19456, t=2, p=1)
    const rssBeforeMb = process.memoryUsage().rss / (1024 * 1024);
    const benchStart = process.hrtime.bigint();
    await argon2.hash('BenchmarkPassword-Phase03!', {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
      hashLength: 32
    });
    const benchMs = Number(process.hrtime.bigint() - benchStart) / 1e6;
    const rssAfterMb = process.memoryUsage().rss / (1024 * 1024);
    assert.ok(benchMs > 0 && benchMs < 2000, `Argon2id latency unexpected: ${benchMs.toFixed(1)}ms`);
    process.stdout.write(
      `[Phase03 Benchmark] Argon2id(m=19456,t=2,p=1): ${benchMs.toFixed(1)} ms, RSS: ${rssBeforeMb.toFixed(1)} -> ${rssAfterMb.toFixed(1)} MiB\n`
    );
  } finally {
    // Clean up all Phase 03 test-created rows in user_db_test (preserve seeded fixtures).
    if (createdUserIds.length > 0) {
      const placeholders = createdUserIds.map(() => '?').join(', ');
      await adminConn.execute(`DELETE FROM audit_events WHERE resource_id IN (${placeholders}) OR actor_user_id IN (${placeholders})`, [...createdUserIds, ...createdUserIds]);
      await adminConn.execute(`DELETE FROM account_operations WHERE user_id IN (${placeholders})`, createdUserIds);
      await adminConn.execute(`DELETE FROM users WHERE id IN (${placeholders})`, createdUserIds);
    }
    await adminConn.end();
    await gatewayServer.shutdown('TEST');
    await authServer.shutdown('TEST');
    await userServer.shutdown('TEST');
  }
});
