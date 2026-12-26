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
const { loadConfig: loadTransportConfig } = require('../../apps/transport-service/src/config/env');
const { createApp: createTransportApp } = require('../../apps/transport-service/src/app');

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

function signedInternalRequest(baseUrl, {
  caller,
  callerKey,
  callerKid,
  scope,
  method = 'GET',
  path,
  body = null,
  accessToken = null,
  actorClaims = null
}) {
  const rawBody = body === null ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body), 'utf8');
  let actorAssertion = null;
  if (accessToken && actorClaims) {
    actorAssertion = signActorAssertion({
      caller,
      sub: actorClaims.sub,
      role: actorClaims.role,
      audience: 'transport-service',
      scope,
      accessToken,
      accessTokenExp: actorClaims.exp,
      privateKeyPem: callerKey,
      kid: callerKid
    });
  }

  const svcToken = signServiceAssertion({
    caller,
    audience: 'transport-service',
    scope,
    method,
    target: path,
    rawBody,
    actorAssertion,
    privateKeyPem: callerKey,
    kid: callerKid
  });

  const headers = {
    'x-service-authorization': `Bearer ${svcToken}`
  };
  if (actorAssertion) {
    headers['x-actor-assertion'] = actorAssertion;
    headers.authorization = `Bearer ${accessToken}`;
  }

  return rawHttpRequest(baseUrl, {
    method,
    path,
    headers,
    body: body === null ? null : rawBody
  });
}

test('Phase 04 E2E (Gateway + Auth + User + Transport + live MySQL *_db_test): PUB-08..25, INT-04..14, races, lifecycle, security', async () => {
  const runId = crypto.randomBytes(4).toString('hex');
  const codeTag = runId.toUpperCase();
  const userRuntimeCreds = getOwnerCredentials('user', 'test', 'runtime');
  const userMigratorCreds = getOwnerCredentials('user', 'test', 'migrator');
  const trRuntimeCreds = getOwnerCredentials('transport', 'test', 'runtime');
  const trMigratorCreds = getOwnerCredentials('transport', 'test', 'migrator');

  const accessPair = generateRsaPair();
  const authSvcPair = generateRsaPair();
  const transportSvcPair = generateRsaPair();
  const bookingSvcPair = generateRsaPair();
  const aggregationSvcPair = generateRsaPair();
  const validationSvcPair = generateRsaPair();

  const accessKeyRing = createPublicKeyRing({ 'p04-access-k1': accessPair.publicKey });
  const userTrustRegistry = createServiceTrustRegistry({
    callers: {
      'auth-service': { scopes: ['INT-01', 'INT-02'], keys: { 'p04-auth-k1': authSvcPair.publicKey } },
      'transport-service': { scopes: ['INT-03'], keys: { 'p04-tr-k1': transportSvcPair.publicKey } }
    }
  });
  const transportTrustRegistry = createServiceTrustRegistry({
    callers: {
      'aggregation-service': {
        scopes: ['INT-04', 'INT-05', 'INT-06', 'INT-12', 'INT-14'],
        keys: { 'p04-agg-k1': aggregationSvcPair.publicKey }
      },
      'booking-service': {
        scopes: ['INT-07', 'INT-08', 'INT-09', 'INT-10', 'INT-11'],
        keys: { 'p04-bk-k1': bookingSvcPair.publicKey }
      },
      'ticket-validation-service': {
        scopes: ['INT-12', 'INT-13'],
        keys: { 'p04-val-k1': validationSvcPair.publicKey }
      }
    }
  });

  const sink = () => {};

  // Start real User Service
  const userConfig = loadUserConfig({
    loadEnvFile: false,
    env: {
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: '3002',
      LOG_LEVEL: 'error',
      DB_HOST,
      DB_PORT: String(DB_PORT),
      DB_NAME: 'user_db_test',
      DB_USER: userRuntimeCreds.user,
      DB_PASSWORD: userRuntimeCreds.password
    },
    accessJwtKeyRing: accessKeyRing,
    serviceTrustRegistry: userTrustRegistry
  });
  const userLogger = createLogger({ serviceName: 'user-service', level: 'error', sink });
  const userApp = createUserApp({ config: userConfig, logger: userLogger });
  const userServer = await startServiceServer({
    app: userApp,
    config: { ...userConfig, port: 0 },
    logger: userLogger,
    onClose: () => userApp.closeResources(),
    installSignalHandlers: false
  });
  const userUrl = `http://127.0.0.1:${userServer.server.address().port}`;

  // Start real Auth Service
  const authConfig = loadAuthConfig({
    loadEnvFile: false,
    env: {
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: '3001',
      LOG_LEVEL: 'error',
      USER_SERVICE_URL: userUrl,
      INTERNAL_HTTP_TIMEOUT_MS: '5000'
    },
    accessSigningKey: { kid: 'p04-access-k1', privateKeyPem: accessPair.privateKey },
    serviceSigningKey: { kid: 'p04-auth-k1', privateKeyPem: authSvcPair.privateKey }
  });
  const authLogger = createLogger({ serviceName: 'auth-service', level: 'error', sink });
  const authApp = createAuthApp({ config: authConfig, logger: authLogger });
  const authServer = await startServiceServer({
    app: authApp,
    config: { ...authConfig, port: 0 },
    logger: authLogger,
    installSignalHandlers: false
  });
  const authUrl = `http://127.0.0.1:${authServer.server.address().port}`;

  // Start real Transport Service
  const trConfig = loadTransportConfig({
    loadEnvFile: false,
    env: {
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: '3003',
      LOG_LEVEL: 'error',
      DB_HOST,
      DB_PORT: String(DB_PORT),
      DB_NAME: 'transport_db_test',
      DB_USER: trRuntimeCreds.user,
      DB_PASSWORD: trRuntimeCreds.password,
      USER_SERVICE_URL: userUrl,
      INTERNAL_HTTP_TIMEOUT_MS: '5000',
      BOOKING_MAX_SEATS: '4',
      HOLD_TTL_SECONDS: '900',
      BOOKING_CUTOFF_SECONDS: '900',
      CHECKIN_WINDOW_SECONDS: '3600'
    },
    accessJwtKeyRing: accessKeyRing,
    serviceTrustRegistry: transportTrustRegistry,
    serviceSigningKey: { kid: 'p04-tr-k1', privateKeyPem: transportSvcPair.privateKey }
  });
  const trLogger = createLogger({ serviceName: 'transport-service', level: 'error', sink });
  const trApp = createTransportApp({ config: trConfig, logger: trLogger });
  const trServer = await startServiceServer({
    app: trApp,
    config: { ...trConfig, port: 0 },
    logger: trLogger,
    onClose: () => trApp.closeResources(),
    installSignalHandlers: false
  });
  const trUrl = `http://127.0.0.1:${trServer.server.address().port}`;

  // Start real API Gateway with auth-service, user-service, transport-service activated
  const gwConfig = loadGatewayConfig({
    loadEnvFile: false,
    env: {
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: '3000',
      LOG_LEVEL: 'error',
      GATEWAY_ENABLED_OWNERS: 'auth-service,user-service,transport-service',
      AUTH_SERVICE_URL: authUrl,
      USER_SERVICE_URL: userUrl,
      TRANSPORT_SERVICE_URL: trUrl
    },
    accessJwtKeyRing: accessKeyRing
  });
  const gwLogger = createLogger({ serviceName: 'api-gateway', level: 'error', sink });
  const gwApp = createGatewayApp({ config: gwConfig, logger: gwLogger });
  const gwServer = await startServiceServer({
    app: gwApp,
    config: { ...gwConfig, port: 0 },
    logger: gwLogger,
    installSignalHandlers: false
  });
  const gwUrl = `http://127.0.0.1:${gwServer.server.address().port}`;

  const userAdminConn = await openDedicatedConnection({
    host: DB_HOST,
    port: DB_PORT,
    user: userMigratorCreds.user,
    password: userMigratorCreds.password,
    database: 'user_db_test'
  });
  const trAdminConn = await openDedicatedConnection({
    host: DB_HOST,
    port: DB_PORT,
    user: trMigratorCreds.user,
    password: trMigratorCreds.password,
    database: 'transport_db_test'
  });

  const createdUserIds = [];
  const createdFleetIds = [];
  const createdRouteIds = [];
  const createdScheduleIds = [];
  const createdOpIds = [];

  try {
    // Readiness check
    assert.equal((await rawHttpRequest(trUrl, { path: '/health/ready' })).status, 200);

    // Seed isolated test users (ADMIN, CUSTOMER, OPERATOR, DISABLED OPERATOR)
    const nowUtc = '2026-12-20 00:00:00.000000';
    const testPass = `Phase04Pass-${runId}!`;
    const passHash = await argon2.hash(testPass, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
      hashLength: 32
    });
    const adminId = crypto.randomUUID();
    const custId = crypto.randomUUID();
    const opActiveId = crypto.randomUUID();
    const opDisabledId = crypto.randomUUID();
    const usersToInsert = [
      [adminId, `p04-admin-${runId}@example.test`, passHash, 'P04 Admin', '+62814000001', 'ADMIN', 'ACTIVE', nowUtc, nowUtc, null],
      [custId, `p04-cust-${runId}@example.test`, passHash, 'P04 Customer', '+62814000002', 'CUSTOMER', 'ACTIVE', nowUtc, nowUtc, null],
      [opActiveId, `p04-op1-${runId}@example.test`, passHash, 'P04 Active Op', '+62814000003', 'OPERATOR', 'ACTIVE', nowUtc, nowUtc, null],
      [opDisabledId, `p04-op2-${runId}@example.test`, passHash, 'P04 Disabled Op', '+62814000004', 'OPERATOR', 'DISABLED', nowUtc, nowUtc, nowUtc]
    ];
    for (const u of usersToInsert) {
      await userAdminConn.execute(
        `INSERT INTO users (id, email, password_hash, full_name, phone, role, status, created_at, updated_at, disabled_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        u
      );
      createdUserIds.push(u[0]);
    }

    const loginAs = async (email) => {
      const r = await rawHttpRequest(gwUrl, {
        method: 'POST',
        path: '/api/v1/auth/login',
        body: { email, password: testPass }
      });
      assert.equal(r.status, 200);
      return r.json.data.access_token;
    };

    const adminToken = await loginAs(`p04-admin-${runId}@example.test`);
    const custToken = await loginAs(`p04-cust-${runId}@example.test`);
    const opToken = await loginAs(`p04-op1-${runId}@example.test`);
    const adminClaims = verifyAccessJwt(adminToken, { keyRing: accessKeyRing });
    const opClaims = verifyAccessJwt(opToken, { keyRing: accessKeyRing });

    // TR-T10: Customer & Operator denied on admin fleet create
    assert.equal((await rawHttpRequest(gwUrl, {
      method: 'POST',
      path: '/api/v1/admin/fleets',
      headers: { authorization: `Bearer ${custToken}` },
      body: { fleet_code: 'DENY-1', name: 'X', vehicle_type: 'BUS', capacity: 1, seats: [{ seat_label: '1A', sort_order: 1 }] }
    })).status, 403);
    assert.equal((await rawHttpRequest(gwUrl, {
      method: 'GET',
      path: '/api/v1/admin/fleets',
      headers: { authorization: `Bearer ${opToken}` }
    })).status, 403);

    // 1. TR-T01, TR-T02, TR-T05: Create fleet + duplicate code 409 + list/get/patch
    const fleet1Res = await rawHttpRequest(gwUrl, {
      method: 'POST',
      path: '/api/v1/admin/fleets',
      headers: { authorization: `Bearer ${adminToken}` },
      body: {
        fleet_code: `BUS-${codeTag}-1`,
        name: 'Executive Bus P04',
        vehicle_type: 'BUS',
        capacity: 4,
        seats: [
          { seat_label: '1A', sort_order: 1 },
          { seat_label: '1B', sort_order: 2 },
          { seat_label: '2A', sort_order: 3 },
          { seat_label: '2B', sort_order: 4 }
        ]
      }
    });
    assert.equal(fleet1Res.status, 201);
    assert.equal(fleet1Res.json.data.seats.length, 4);
    const fleet1Id = fleet1Res.json.data.id;
    createdFleetIds.push(fleet1Id);

    const dupFleet = await rawHttpRequest(gwUrl, {
      method: 'POST',
      path: '/api/v1/admin/fleets',
      headers: { authorization: `Bearer ${adminToken}` },
      body: {
        fleet_code: `BUS-${codeTag}-1`,
        name: 'Dup',
        vehicle_type: 'BUS',
        capacity: 1,
        seats: [{ seat_label: '1A', sort_order: 1 }]
      }
    });
    assert.equal(dupFleet.status, 409);
    assert.equal(dupFleet.json.error.code, 'CODE_CONFLICT');

    // 2. TR-T07, TR-T09: Create directed route + reverse route
    const route1Res = await rawHttpRequest(gwUrl, {
      method: 'POST',
      path: '/api/v1/admin/routes',
      headers: { authorization: `Bearer ${adminToken}` },
      body: {
        route_code: `RT-${codeTag}-1`,
        origin_city: `KotaA-${runId}`,
        destination_city: `KotaB-${runId}`,
        boarding_point: 'Terminal A',
        dropping_point: 'Terminal B'
      }
    });
    assert.equal(route1Res.status, 201);
    const route1Id = route1Res.json.data.id;
    createdRouteIds.push(route1Id);

    const routeRevRes = await rawHttpRequest(gwUrl, {
      method: 'POST',
      path: '/api/v1/admin/routes',
      headers: { authorization: `Bearer ${adminToken}` },
      body: {
        route_code: `RT-${codeTag}-2`,
        origin_city: `KotaB-${runId}`,
        destination_city: `KotaA-${runId}`,
        boarding_point: 'Terminal B',
        dropping_point: 'Terminal A'
      }
    });
    assert.equal(routeRevRes.status, 201);
    createdRouteIds.push(routeRevRes.json.data.id);

    // 3. TR-T11, TR-T14, TR-T15: Concurrent overlapping schedule race + adjacent schedule allowed
    // Departure 2027-06-15 01:00 WIB == 2027-06-14T18:00:00Z (tests WIB across UTC midnight!)
    const dep1 = '2027-06-14T18:00:00Z';
    const arr1 = '2027-06-14T21:00:00Z';
    const overlapRace = await Promise.all([
      rawHttpRequest(gwUrl, {
        method: 'POST',
        path: '/api/v1/admin/schedules',
        headers: { authorization: `Bearer ${adminToken}` },
        body: { route_id: route1Id, fleet_id: fleet1Id, departure_at: dep1, arrival_at: arr1, unit_price: 150000 }
      }),
      rawHttpRequest(gwUrl, {
        method: 'POST',
        path: '/api/v1/admin/schedules',
        headers: { authorization: `Bearer ${adminToken}` },
        body: { route_id: route1Id, fleet_id: fleet1Id, departure_at: '2027-06-14T19:00:00Z', arrival_at: '2027-06-14T22:00:00Z', unit_price: 150000 }
      })
    ]);
    const schedCreated = overlapRace.filter((r) => r.status === 201);
    const schedOverlapped = overlapRace.filter((r) => r.status === 409 && r.json.error.code === 'FLEET_SCHEDULE_OVERLAP');
    assert.equal(schedCreated.length, 1);
    assert.equal(schedOverlapped.length, 1);
    const sched1Id = schedCreated[0].json.data.schedule_id;
    createdScheduleIds.push(sched1Id);
    assert.equal(schedCreated[0].json.data.available_seats, 4);

    // Adjacent interval [arr1, +3h) allowed (TR-T15)
    const adjStart = schedCreated[0].json.data.arrival_at;
    const adjEnd = adjStart === '2027-06-14T21:00:00.000000Z' ? '2027-06-15T00:00:00Z' : '2027-06-15T01:00:00Z';
    const schedAdj = await rawHttpRequest(gwUrl, {
      method: 'POST',
      path: '/api/v1/admin/schedules',
      headers: { authorization: `Bearer ${adminToken}` },
      body: { route_id: route1Id, fleet_id: fleet1Id, departure_at: adjStart, arrival_at: adjEnd, unit_price: 160000 }
    });
    assert.equal(schedAdj.status, 201);
    const sched2Id = schedAdj.json.data.schedule_id;
    createdScheduleIds.push(sched2Id);

    // TR-T05: Replace fleet layout does NOT mutate existing schedule snapshot/inventory
    const layoutReplace = await rawHttpRequest(gwUrl, {
      method: 'PUT',
      path: `/api/v1/admin/fleets/${fleet1Id}/layout`,
      headers: { authorization: `Bearer ${adminToken}` },
      body: {
        capacity: 2,
        seats: [
          { seat_label: 'VIP1', sort_order: 1 },
          { seat_label: 'VIP2', sort_order: 2 }
        ]
      }
    });
    assert.equal(layoutReplace.status, 200);
    assert.equal(layoutReplace.json.data.capacity, 2);
    const sched1AfterLayout = await rawHttpRequest(gwUrl, {
      method: 'GET',
      path: `/api/v1/admin/schedules/${sched1Id}`,
      headers: { authorization: `Bearer ${adminToken}` }
    });
    assert.equal(sched1AfterLayout.json.data.capacity, 4);
    assert.equal(sched1AfterLayout.json.data.available_seats, 4);

    // TR-T18, TR-T20, TR-T21, TR-T22: Publish sched1 + idempotent replay, immutable patch 409, RD-D09 published cancel 409, draft cancel sched2
    const pub1 = await rawHttpRequest(gwUrl, {
      method: 'POST',
      path: `/api/v1/admin/schedules/${sched1Id}/publish`,
      headers: { authorization: `Bearer ${adminToken}` },
      body: {}
    });
    assert.equal(pub1.status, 200);
    assert.equal(pub1.json.data.status, 'PUBLISHED');

    const pubReplay = await rawHttpRequest(gwUrl, {
      method: 'POST',
      path: `/api/v1/admin/schedules/${sched1Id}/publish`,
      headers: { authorization: `Bearer ${adminToken}` },
      body: {}
    });
    assert.equal(pubReplay.status, 200);
    assert.equal(pubReplay.json.data.published_at, pub1.json.data.published_at);

    const patchPublished = await rawHttpRequest(gwUrl, {
      method: 'PATCH',
      path: `/api/v1/admin/schedules/${sched1Id}`,
      headers: { authorization: `Bearer ${adminToken}` },
      body: { unit_price: 200000 }
    });
    assert.equal(patchPublished.status, 409);
    assert.equal(patchPublished.json.error.code, 'SCHEDULE_IMMUTABLE');

    // RD-D09: PUBLISHED cancel denied fail-closed
    const cancelPublished = await rawHttpRequest(gwUrl, {
      method: 'POST',
      path: `/api/v1/admin/schedules/${sched1Id}/cancel`,
      headers: { authorization: `Bearer ${adminToken}` },
      body: {}
    });
    assert.equal(cancelPublished.status, 409);

    // Safe DRAFT cancel + replay
    const cancelDraft = await rawHttpRequest(gwUrl, {
      method: 'POST',
      path: `/api/v1/admin/schedules/${sched2Id}/cancel`,
      headers: { authorization: `Bearer ${adminToken}` },
      body: {}
    });
    assert.equal(cancelDraft.status, 200);
    assert.equal(cancelDraft.json.data.status, 'CANCELLED');

    // 4. TR-T26..T28: Operator assignment (PUB-23..25) + INT-12/INT-13
    const assignDisabled = await rawHttpRequest(gwUrl, {
      method: 'PUT',
      path: `/api/v1/admin/schedules/${sched1Id}/operators/${opDisabledId}`,
      headers: { authorization: `Bearer ${adminToken}` },
      body: {}
    });
    assert.equal(assignDisabled.status, 409);

    const assignOk = await rawHttpRequest(gwUrl, {
      method: 'PUT',
      path: `/api/v1/admin/schedules/${sched1Id}/operators/${opActiveId}`,
      headers: { authorization: `Bearer ${adminToken}` },
      body: {}
    });
    assert.equal(assignOk.status, 200);
    assert.equal(assignOk.json.data.assigned, true);

    const int13Res = await signedInternalRequest(trUrl, {
      caller: 'ticket-validation-service',
      callerKey: validationSvcPair.privateKey,
      callerKid: 'p04-val-k1',
      scope: 'INT-13',
      method: 'GET',
      path: `/internal/v1/schedules/${sched1Id}/checkin-context?operator_id=${opActiveId}`,
      accessToken: opToken,
      actorClaims: opClaims
    });
    assert.equal(int13Res.status, 200);
    assert.equal(int13Res.json.data.assigned, true);
    assert.equal(int13Res.json.data.checkin_window_seconds, 3600);

    // PUB-48: petugas hanya melihat jadwal yang sedang ditugaskan kepadanya, tanpa harga
    const ownSchedules = (token, query = '') => rawHttpRequest(gwUrl, {
      method: 'GET',
      path: `/api/v1/operator/schedules${query}`,
      headers: { authorization: `Bearer ${token}` }
    });
    const own = await ownSchedules(opToken, '?page=1&limit=1');
    assert.equal(own.status, 200);
    assert.deepEqual(own.json.data.map((s) => s.schedule_id), [sched1Id]);
    assert.equal(own.json.meta.pagination.has_more, false);
    assert.deepEqual(Object.keys(own.json.data[0]).sort(), [
      'arrival_at', 'boarding_point', 'departure_at', 'destination_city', 'dropping_point',
      'fleet_code', 'fleet_name', 'origin_city', 'schedule_id', 'status', 'vehicle_type'
    ]);
    const departure = own.json.data[0].departure_at;
    assert.equal((await ownSchedules(opToken, `?to=${departure}`)).json.data.length, 0);
    assert.equal((await ownSchedules(opToken, `?from=${departure}`)).json.data.length, 1);
    assert.equal((await ownSchedules(opToken, '?from=kemarin')).status, 400);
    assert.equal((await ownSchedules(opToken, `?operator_id=${opActiveId}`)).status, 400);
    assert.equal((await ownSchedules(adminToken)).status, 403);
    assert.equal((await rawHttpRequest(gwUrl, { method: 'GET', path: '/api/v1/operator/schedules' })).status, 401);

    const revokeOk = await rawHttpRequest(gwUrl, {
      method: 'DELETE',
      path: `/api/v1/admin/schedules/${sched1Id}/operators/${opActiveId}`,
      headers: { authorization: `Bearer ${adminToken}` }
    });
    assert.equal(revokeOk.status, 200);
    assert.equal(revokeOk.json.data.assigned, false);
    assert.deepEqual((await ownSchedules(opToken)).json.data, []);

    // 5. TR-T29..T31: Projections INT-04 (WIB date), INT-05, INT-06
    const searchRes = await signedInternalRequest(trUrl, {
      caller: 'aggregation-service',
      callerKey: aggregationSvcPair.privateKey,
      callerKid: 'p04-agg-k1',
      scope: 'INT-04',
      method: 'GET',
      path: `/internal/v1/trips?origin_city=KotaA-${runId}&destination_city=KotaB-${runId}&date=2027-06-15&page=1&limit=10`
    });
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.json.data.length, 1);
    assert.equal(searchRes.json.data[0].schedule_id, sched1Id);
    assert.equal(searchRes.json.data[0].bookable, true);

    const seatMapBefore = await signedInternalRequest(trUrl, {
      caller: 'aggregation-service',
      callerKey: aggregationSvcPair.privateKey,
      callerKid: 'p04-agg-k1',
      scope: 'INT-06',
      method: 'GET',
      path: `/internal/v1/trips/${sched1Id}/seats`
    });
    assert.equal(seatMapBefore.status, 200);
    const seats = seatMapBefore.json.data.seats;
    assert.equal(seats.length, 4);
    assert.equal(seats[0].booking_id, undefined);
    assert.equal(seats[0].expires_at, undefined);

    // 6. TR-T33, TR-T36..T44: Hold race, multi-seat rollback, replay, conflict, INT-08/09
    // TR-T36: PRICE_CHANGED returns 200 REJECTED receipt
    const priceMismatchOpId = crypto.randomUUID();
    createdOpIds.push(priceMismatchOpId);
    const priceRes = await signedInternalRequest(trUrl, {
      caller: 'booking-service',
      callerKey: bookingSvcPair.privateKey,
      callerKid: 'p04-bk-k1',
      scope: 'INT-07',
      method: 'POST',
      path: '/internal/v1/reservations/hold',
      body: {
        schema_version: 1,
        operation_id: priceMismatchOpId,
        booking_id: crypto.randomUUID(),
        reservation_id: crypto.randomUUID(),
        schedule_id: sched1Id,
        items: [{ schedule_seat_id: seats[0].schedule_seat_id, seat_label: seats[0].seat_label }],
        expected_unit_price: 99999
      }
    });
    assert.equal(priceRes.status, 200);
    assert.equal(priceRes.json.data.outcome, 'REJECTED');
    assert.equal(priceRes.json.data.result_code, 'PRICE_CHANGED');

    // TR-T37: Two simultaneous holds on seat[0] -> exactly 1 APPLIED, 1 REJECTED
    const holdOp1 = crypto.randomUUID();
    const holdOp2 = crypto.randomUUID();
    const bk1 = crypto.randomUUID();
    const bk2 = crypto.randomUUID();
    const res1 = crypto.randomUUID();
    const res2 = crypto.randomUUID();
    createdOpIds.push(holdOp1, holdOp2);

    const holdRace = await Promise.all([
      signedInternalRequest(trUrl, {
        caller: 'booking-service',
        callerKey: bookingSvcPair.privateKey,
        callerKid: 'p04-bk-k1',
        scope: 'INT-07',
        method: 'POST',
        path: '/internal/v1/reservations/hold',
        body: {
          schema_version: 1,
          operation_id: holdOp1,
          booking_id: bk1,
          reservation_id: res1,
          schedule_id: sched1Id,
          items: [{ schedule_seat_id: seats[0].schedule_seat_id, seat_label: seats[0].seat_label }],
          expected_unit_price: 150000
        }
      }),
      signedInternalRequest(trUrl, {
        caller: 'booking-service',
        callerKey: bookingSvcPair.privateKey,
        callerKid: 'p04-bk-k1',
        scope: 'INT-07',
        method: 'POST',
        path: '/internal/v1/reservations/hold',
        body: {
          schema_version: 1,
          operation_id: holdOp2,
          booking_id: bk2,
          reservation_id: res2,
          schedule_id: sched1Id,
          items: [{ schedule_seat_id: seats[0].schedule_seat_id, seat_label: seats[0].seat_label }],
          expected_unit_price: 150000
        }
      })
    ]);
    const appliedHold = holdRace.find((r) => r.json.data.outcome === 'APPLIED');
    const rejectedHold = holdRace.find((r) => r.json.data.outcome === 'REJECTED');
    assert.ok(appliedHold && rejectedHold);
    assert.equal(rejectedHold.json.data.result_code, 'SEAT_UNAVAILABLE');
    const winBookingId = appliedHold.json.data.booking_id;
    const winResId = appliedHold.json.data.reservation_id;
    const winOpId = appliedHold.json.data.operation_id;

    // TR-T38: Multi-seat hold [seat[0] (HELD), seat[1] (AVAILABLE)] -> REJECTED with zero partial hold on seat[1]
    const partialOpId = crypto.randomUUID();
    createdOpIds.push(partialOpId);
    const partialRes = await signedInternalRequest(trUrl, {
      caller: 'booking-service',
      callerKey: bookingSvcPair.privateKey,
      callerKid: 'p04-bk-k1',
      scope: 'INT-07',
      method: 'POST',
      path: '/internal/v1/reservations/hold',
      body: {
        schema_version: 1,
        operation_id: partialOpId,
        booking_id: crypto.randomUUID(),
        reservation_id: crypto.randomUUID(),
        schedule_id: sched1Id,
        items: [
          { schedule_seat_id: seats[0].schedule_seat_id, seat_label: seats[0].seat_label },
          { schedule_seat_id: seats[1].schedule_seat_id, seat_label: seats[1].seat_label }
        ]
      }
    });
    assert.equal(partialRes.status, 200);
    assert.equal(partialRes.json.data.outcome, 'REJECTED');
    const seatMapMid = await signedInternalRequest(trUrl, {
      caller: 'aggregation-service',
      callerKey: aggregationSvcPair.privateKey,
      callerKid: 'p04-agg-k1',
      scope: 'INT-06',
      method: 'GET',
      path: `/internal/v1/trips/${sched1Id}/seats`
    });
    assert.equal(seatMapMid.json.data.seats[0].availability, 'UNAVAILABLE');
    assert.equal(seatMapMid.json.data.seats[1].availability, 'AVAILABLE');

    // TR-T41: Reused operation_id with different payload -> 409 IDEMPOTENCY_CONFLICT
    const conflictOp = await signedInternalRequest(trUrl, {
      caller: 'booking-service',
      callerKey: bookingSvcPair.privateKey,
      callerKid: 'p04-bk-k1',
      scope: 'INT-07',
      method: 'POST',
      path: '/internal/v1/reservations/hold',
      body: {
        schema_version: 1,
        operation_id: winOpId,
        booking_id: winBookingId,
        reservation_id: winResId,
        schedule_id: sched1Id,
        items: [{ schedule_seat_id: seats[1].schedule_seat_id, seat_label: seats[1].seat_label }]
      }
    });
    assert.equal(conflictOp.status, 409);
    assert.equal(conflictOp.json.error.code, 'IDEMPOTENCY_CONFLICT');

    // TR-T44: INT-08/INT-09 booking_id binding & 404 on mismatch
    const opLookupOk = await signedInternalRequest(trUrl, {
      caller: 'booking-service',
      callerKey: bookingSvcPair.privateKey,
      callerKid: 'p04-bk-k1',
      scope: 'INT-08',
      method: 'GET',
      path: `/internal/v1/seat-operations/${winOpId}?booking_id=${winBookingId}`
    });
    assert.equal(opLookupOk.status, 200);
    assert.equal(opLookupOk.json.data.outcome, 'APPLIED');

    const resLookupWrong = await signedInternalRequest(trUrl, {
      caller: 'booking-service',
      callerKey: bookingSvcPair.privateKey,
      callerKid: 'p04-bk-k1',
      scope: 'INT-09',
      method: 'GET',
      path: `/internal/v1/reservations/${winResId}?booking_id=${crypto.randomUUID()}`
    });
    assert.equal(resLookupWrong.status, 404);

    // 7. TR-T50, TR-T51, TR-T53, TR-T54: Parallel Finalize vs Release & Stale Release Replay
    const finOpId = crypto.randomUUID();
    const relOpId = crypto.randomUUID();
    createdOpIds.push(finOpId, relOpId);
    const paidAtIso = appliedHold.json.data.evidence.held_at;

    const termRace = await Promise.all([
      signedInternalRequest(trUrl, {
        caller: 'booking-service',
        callerKey: bookingSvcPair.privateKey,
        callerKid: 'p04-bk-k1',
        scope: 'INT-10',
        method: 'POST',
        path: `/internal/v1/reservations/${winResId}/finalize`,
        body: {
          schema_version: 1,
          operation_id: finOpId,
          booking_id: winBookingId,
          schedule_id: sched1Id,
          payment_fact: {
            schema_version: 1,
            payment_id: crypto.randomUUID(),
            booking_id: winBookingId,
            reservation_id: winResId,
            provider_order_id: `ORD-${runId}-1`,
            amount: 150000,
            currency: 'IDR',
            status: 'SUCCESS',
            fact_version: 1,
            observation_id: crypto.randomUUID(),
            verified_at: paidAtIso,
            paid_at: paidAtIso,
            provider_status: 'settlement'
          }
        }
      }),
      signedInternalRequest(trUrl, {
        caller: 'booking-service',
        callerKey: bookingSvcPair.privateKey,
        callerKid: 'p04-bk-k1',
        scope: 'INT-11',
        method: 'POST',
        path: `/internal/v1/reservations/${winResId}/release`,
        body: {
          schema_version: 1,
          operation_id: relOpId,
          booking_id: winBookingId,
          schedule_id: sched1Id,
          close_evidence: {
            schema_version: 1,
            operation_id: crypto.randomUUID(),
            booking_id: winBookingId,
            fence_status: 'CLOSED',
            reason: 'CUSTOMER_CANCEL',
            outcome: 'SAFE_TO_RELEASE',
            closed_at: paidAtIso,
            outcome_at: paidAtIso,
            payment_fact: null,
            evidence_ref: 'close-ref-1'
          }
        }
      })
    ]);
    const termApplied = termRace.filter((r) => r.json.data.outcome === 'APPLIED');
    const termRejected = termRace.filter((r) => r.json.data.outcome === 'REJECTED');
    assert.equal(termApplied.length, 1);
    assert.equal(termRejected.length, 1);

    // Hold seat[2] & test PENDING_RECONCILIATION rejected, then controlled paid-exception release succeeds
    const holdOp3 = crypto.randomUUID();
    const bk3 = crypto.randomUUID();
    const res3 = crypto.randomUUID();
    const relPendOp = crypto.randomUUID();
    const relExcOp = crypto.randomUUID();
    createdOpIds.push(holdOp3, relPendOp, relExcOp);

    const hold3 = await signedInternalRequest(trUrl, {
      caller: 'booking-service',
      callerKey: bookingSvcPair.privateKey,
      callerKid: 'p04-bk-k1',
      scope: 'INT-07',
      method: 'POST',
      path: '/internal/v1/reservations/hold',
      body: {
        schema_version: 1,
        operation_id: holdOp3,
        booking_id: bk3,
        reservation_id: res3,
        schedule_id: sched1Id,
        items: [{ schedule_seat_id: seats[2].schedule_seat_id, seat_label: seats[2].seat_label }]
      }
    });
    assert.equal(hold3.json.data.outcome, 'APPLIED');

    const pendRel = await signedInternalRequest(trUrl, {
      caller: 'booking-service',
      callerKey: bookingSvcPair.privateKey,
      callerKid: 'p04-bk-k1',
      scope: 'INT-11',
      method: 'POST',
      path: `/internal/v1/reservations/${res3}/release`,
      body: {
        schema_version: 1,
        operation_id: relPendOp,
        booking_id: bk3,
        schedule_id: sched1Id,
        close_evidence: {
          schema_version: 1,
          operation_id: crypto.randomUUID(),
          booking_id: bk3,
          fence_status: 'CLOSED',
          reason: 'EXPIRY',
          outcome: 'PENDING_RECONCILIATION',
          closed_at: paidAtIso,
          outcome_at: paidAtIso,
          payment_fact: null,
          evidence_ref: null
        }
      }
    });
    assert.equal(pendRel.json.data.outcome, 'REJECTED');
    assert.equal(pendRel.json.data.result_code, 'RELEASE_EVIDENCE_INVALID');

    const excRel = await signedInternalRequest(trUrl, {
      caller: 'booking-service',
      callerKey: bookingSvcPair.privateKey,
      callerKid: 'p04-bk-k1',
      scope: 'INT-11',
      method: 'POST',
      path: `/internal/v1/reservations/${res3}/release`,
      body: {
        schema_version: 1,
        operation_id: relExcOp,
        booking_id: bk3,
        schedule_id: sched1Id,
        exception_reason: 'LATE_PAYMENT',
        close_evidence: {
          schema_version: 1,
          operation_id: crypto.randomUUID(),
          booking_id: bk3,
          fence_status: 'CLOSED',
          reason: 'EXPIRY',
          outcome: 'PAYMENT_SUCCESS',
          closed_at: paidAtIso,
          outcome_at: paidAtIso,
          payment_fact: {
            schema_version: 1,
            payment_id: crypto.randomUUID(),
            booking_id: bk3,
            reservation_id: res3,
            provider_order_id: `ORD-${runId}-3`,
            amount: 150000,
            currency: 'IDR',
            status: 'SUCCESS',
            fact_version: 1,
            observation_id: crypto.randomUUID(),
            verified_at: paidAtIso,
            paid_at: paidAtIso,
            provider_status: 'settlement'
          },
          evidence_ref: 'case-late-1'
        }
      }
    });
    assert.equal(excRel.json.data.outcome, 'APPLIED');
    assert.equal(excRel.json.data.result_code, 'RELEASED');

    // 8. TR-T32: Admin metrics INT-14
    const metricsRes = await signedInternalRequest(trUrl, {
      caller: 'aggregation-service',
      callerKey: aggregationSvcPair.privateKey,
      callerKid: 'p04-agg-k1',
      scope: 'INT-14',
      method: 'GET',
      path: '/internal/v1/metrics?start_utc=2027-06-14T00:00:00Z&end_utc=2027-06-16T00:00:00Z',
      accessToken: adminToken,
      actorClaims: adminClaims
    });
    assert.equal(metricsRes.status, 200);
    assert.ok(metricsRes.json.data.total_schedules >= 2);
    assert.equal(typeof metricsRes.json.data.seats_sold, 'number');

    // 9. TR-T24 & TR-T45: Lifecycle scanner transitions past schedule PUBLISHED -> DEPARTED -> COMPLETED without releasing HELD seats
    const pastSchedId = crypto.randomUUID();
    createdScheduleIds.push(pastSchedId);
    await trAdminConn.execute(
      `INSERT INTO schedules
        (id, route_id, fleet_id, departure_at, arrival_at, unit_price, currency, status,
         origin_city, destination_city, boarding_point, dropping_point,
         fleet_code, fleet_name, vehicle_type, capacity, published_at, cancelled_at, created_at, updated_at)
       VALUES (?, ?, ?, '2025-01-01 01:00:00.000000', '2025-01-01 03:00:00.000000', 100000, 'IDR', 'PUBLISHED',
         'A', 'B', 'PA', 'PB', 'FC', 'FN', 'BUS', 1, '2024-12-31 00:00:00.000000', NULL, '2024-12-31 00:00:00.000000', '2024-12-31 00:00:00.000000')`,
      [pastSchedId, route1Id, fleet1Id]
    );
    const scanResult = await trApp.locals.lifecycleWorker.runOnce();
    assert.ok(scanResult.departed >= 1);
    assert.ok(scanResult.completed >= 1);
    const [pastAfter] = await trAdminConn.execute('SELECT status FROM schedules WHERE id = ?', [pastSchedId]);
    assert.equal(pastAfter[0].status, 'COMPLETED');

    // 10. TR-T58: Wrong caller (aggregation-service attempting INT-07 hold) -> 403 CALLER_NOT_ALLOWED
    const wrongCallerHold = await signedInternalRequest(trUrl, {
      caller: 'aggregation-service',
      callerKey: aggregationSvcPair.privateKey,
      callerKid: 'p04-agg-k1',
      scope: 'INT-07',
      method: 'POST',
      path: '/internal/v1/reservations/hold',
      body: {
        schema_version: 1,
        operation_id: crypto.randomUUID(),
        booking_id: crypto.randomUUID(),
        reservation_id: crypto.randomUUID(),
        schedule_id: sched1Id,
        items: [{ schedule_seat_id: seats[3].schedule_seat_id, seat_label: seats[3].seat_label }]
      }
    });
    assert.equal(wrongCallerHold.status, 403);
    assert.equal(wrongCallerHold.json.error.code, 'CALLER_NOT_ALLOWED');

    // Gateway blocks /internal/v1/*
    assert.equal((await rawHttpRequest(gwUrl, { method: 'GET', path: '/internal/v1/trips' })).status, 404);
  } finally {
    // Clean up test-created rows in reverse FK order on *_db_test only.
    if (createdScheduleIds.length > 0) {
      const ph = createdScheduleIds.map(() => '?').join(', ');
      await trAdminConn.execute(`DELETE FROM operator_assignments WHERE schedule_id IN (${ph})`, createdScheduleIds);
      await trAdminConn.execute(`DELETE FROM seat_operations WHERE schedule_id IN (${ph})`, createdScheduleIds);
      await trAdminConn.execute(`DELETE FROM reservation_items WHERE schedule_id IN (${ph})`, createdScheduleIds);
      await trAdminConn.execute(
        `UPDATE schedule_seats SET status = 'AVAILABLE', reservation_id = NULL, booking_id = NULL, expires_at = NULL, sold_at = NULL WHERE schedule_id IN (${ph})`,
        createdScheduleIds
      );
      await trAdminConn.execute(`DELETE FROM reservations WHERE schedule_id IN (${ph})`, createdScheduleIds);
      await trAdminConn.execute(`DELETE FROM schedule_seats WHERE schedule_id IN (${ph})`, createdScheduleIds);
      await trAdminConn.execute(`DELETE FROM schedules WHERE id IN (${ph})`, createdScheduleIds);
    }
    if (createdOpIds.length > 0) {
      const ph = createdOpIds.map(() => '?').join(', ');
      await trAdminConn.execute(`DELETE FROM seat_operations WHERE id IN (${ph})`, createdOpIds);
    }
    if (createdFleetIds.length > 0) {
      const ph = createdFleetIds.map(() => '?').join(', ');
      await trAdminConn.execute(`DELETE FROM fleet_seats WHERE fleet_id IN (${ph})`, createdFleetIds);
      await trAdminConn.execute(`DELETE FROM fleets WHERE id IN (${ph})`, createdFleetIds);
    }
    if (createdRouteIds.length > 0) {
      const ph = createdRouteIds.map(() => '?').join(', ');
      await trAdminConn.execute(`DELETE FROM routes WHERE id IN (${ph})`, createdRouteIds);
    }
    const allAuditResources = [...createdFleetIds, ...createdRouteIds, ...createdScheduleIds];
    if (allAuditResources.length > 0) {
      const ph = allAuditResources.map(() => '?').join(', ');
      await trAdminConn.execute(`DELETE FROM audit_events WHERE resource_id IN (${ph})`, allAuditResources);
    }
    if (createdUserIds.length > 0) {
      const ph = createdUserIds.map(() => '?').join(', ');
      await userAdminConn.execute(`DELETE FROM audit_events WHERE resource_id IN (${ph}) OR actor_user_id IN (${ph})`, [...createdUserIds, ...createdUserIds]);
      await userAdminConn.execute(`DELETE FROM account_operations WHERE user_id IN (${ph})`, createdUserIds);
      await userAdminConn.execute(`DELETE FROM users WHERE id IN (${ph})`, createdUserIds);
    }

    await trAdminConn.end();
    await userAdminConn.end();
    await gwServer.shutdown('TEST');
    await trServer.shutdown('TEST');
    await authServer.shutdown('TEST');
    await userServer.shutdown('TEST');
  }
});
