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
const { loadConfig: loadBookingConfig } = require('../../apps/booking-service/src/config/env');
const { createApp: createBookingApp } = require('../../apps/booking-service/src/app');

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
  audience,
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
      audience,
      scope,
      accessToken,
      accessTokenExp: actorClaims.exp,
      privateKeyPem: callerKey,
      kid: callerKid
    });
  }

  const svcToken = signServiceAssertion({
    caller,
    audience,
    scope,
    method,
    target: path,
    rawBody,
    actorAssertion,
    privateKeyPem: callerKey,
    kid: callerKid
  });

  const headers = { 'x-service-authorization': `Bearer ${svcToken}` };
  if (actorAssertion) {
    headers['x-actor-assertion'] = actorAssertion;
    headers.authorization = `Bearer ${accessToken}`;
  }

  return rawHttpRequest(baseUrl, { method, path, headers, body: body === null ? null : rawBody });
}

test('Phase 05 E2E (Gateway + Auth + User + Transport + Booking + live MySQL *_db_test): PUB-29..31, INT-15..20, races, recovery, fixtures', async () => {
  const runId = crypto.randomBytes(4).toString('hex');
  const codeTag = runId.toUpperCase();

  const userRuntimeCreds = getOwnerCredentials('user', 'test', 'runtime');
  const userMigratorCreds = getOwnerCredentials('user', 'test', 'migrator');
  const trRuntimeCreds = getOwnerCredentials('transport', 'test', 'runtime');
  const trMigratorCreds = getOwnerCredentials('transport', 'test', 'migrator');
  const bkRuntimeCreds = getOwnerCredentials('booking', 'test', 'runtime');
  const bkMigratorCreds = getOwnerCredentials('booking', 'test', 'migrator');

  const accessPair = generateRsaPair();
  const authSvcPair = generateRsaPair();
  const transportSvcPair = generateRsaPair();
  const bookingSvcPair = generateRsaPair();
  const paymentSvcPair = generateRsaPair();
  const ticketSvcPair = generateRsaPair();
  const aggregationSvcPair = generateRsaPair();

  const accessKeyRing = createPublicKeyRing({ 'p05-access-k1': accessPair.publicKey });

  const userTrustRegistry = createServiceTrustRegistry({
    callers: {
      'auth-service': { scopes: ['INT-01', 'INT-02'], keys: { 'p05-auth-k1': authSvcPair.publicKey } },
      'transport-service': { scopes: ['INT-03'], keys: { 'p05-tr-k1': transportSvcPair.publicKey } },
      'booking-service': { scopes: ['INT-03'], keys: { 'p05-bk-k1': bookingSvcPair.publicKey } }
    }
  });
  const transportTrustRegistry = createServiceTrustRegistry({
    callers: {
      'booking-service': {
        scopes: ['INT-07', 'INT-08', 'INT-09', 'INT-10', 'INT-11'],
        keys: { 'p05-bk-k1': bookingSvcPair.publicKey }
      },
      'aggregation-service': {
        scopes: ['INT-04', 'INT-05', 'INT-06', 'INT-12', 'INT-14'],
        keys: { 'p05-agg-k1': aggregationSvcPair.publicKey }
      }
    }
  });
  const bookingTrustRegistry = createServiceTrustRegistry({
    callers: {
      'payment-service': { scopes: ['INT-15', 'INT-16'], keys: { 'p05-pay-k1': paymentSvcPair.publicKey } },
      'ticket-service': { scopes: ['INT-17', 'INT-18'], keys: { 'p05-tkt-k1': ticketSvcPair.publicKey } },
      'aggregation-service': { scopes: ['INT-18', 'INT-19', 'INT-20'], keys: { 'p05-agg-k1': aggregationSvcPair.publicKey } }
    }
  });

  const sink = () => {};

  // Start User Service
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

  // Start Auth Service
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
    accessSigningKey: { kid: 'p05-access-k1', privateKeyPem: accessPair.privateKey },
    serviceSigningKey: { kid: 'p05-auth-k1', privateKeyPem: authSvcPair.privateKey }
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

  // Start Transport Service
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
      INTERNAL_HTTP_TIMEOUT_MS: '5000'
    },
    accessJwtKeyRing: accessKeyRing,
    serviceTrustRegistry: transportTrustRegistry,
    serviceSigningKey: { kid: 'p05-tr-k1', privateKeyPem: transportSvcPair.privateKey }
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

  // Start Booking Service (PAYMENT_ENABLED=false, TICKET_ENABLED=false per Phase 05)
  const bkConfig = loadBookingConfig({
    loadEnvFile: false,
    env: {
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: '3004',
      LOG_LEVEL: 'error',
      DB_HOST,
      DB_PORT: String(DB_PORT),
      DB_NAME: 'booking_db_test',
      DB_USER: bkRuntimeCreds.user,
      DB_PASSWORD: bkRuntimeCreds.password,
      USER_SERVICE_URL: userUrl,
      TRANSPORT_SERVICE_URL: trUrl,
      PAYMENT_ENABLED: 'false',
      TICKET_ENABLED: 'false',
      INTERNAL_HTTP_TIMEOUT_MS: '5000'
    },
    accessJwtKeyRing: accessKeyRing,
    serviceTrustRegistry: bookingTrustRegistry,
    serviceSigningKey: { kid: 'p05-bk-k1', privateKeyPem: bookingSvcPair.privateKey }
  });
  const bkLogger = createLogger({ serviceName: 'booking-service', level: 'error', sink });
  const bkApp = createBookingApp({ config: bkConfig, logger: bkLogger });
  const bkServer = await startServiceServer({
    app: bkApp,
    config: { ...bkConfig, port: 0 },
    logger: bkLogger,
    onClose: () => bkApp.closeResources(),
    installSignalHandlers: false
  });
  const bkUrl = `http://127.0.0.1:${bkServer.server.address().port}`;

  // Start API Gateway with auth, user, transport, booking enabled
  const gwConfig = loadGatewayConfig({
    loadEnvFile: false,
    env: {
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: '3000',
      LOG_LEVEL: 'error',
      GATEWAY_ENABLED_OWNERS: 'auth-service,user-service,transport-service,booking-service',
      AUTH_SERVICE_URL: authUrl,
      USER_SERVICE_URL: userUrl,
      TRANSPORT_SERVICE_URL: trUrl,
      BOOKING_SERVICE_URL: bkUrl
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
    host: DB_HOST, port: DB_PORT, user: userMigratorCreds.user, password: userMigratorCreds.password, database: 'user_db_test'
  });
  const trAdminConn = await openDedicatedConnection({
    host: DB_HOST, port: DB_PORT, user: trMigratorCreds.user, password: trMigratorCreds.password, database: 'transport_db_test'
  });
  const bkAdminConn = await openDedicatedConnection({
    host: DB_HOST, port: DB_PORT, user: bkMigratorCreds.user, password: bkMigratorCreds.password, database: 'booking_db_test'
  });

  const createdUserIds = [];
  const createdFleetIds = [];
  const createdRouteIds = [];
  const createdScheduleIds = [];
  const createdBookingIds = [];
  const createdInboxEventIds = [];

  try {
    assert.equal((await rawHttpRequest(bkUrl, { path: '/health/ready' })).status, 200);

    // Seed isolated test users
    const nowUtc = '2026-12-20 00:00:00.000000';
    const testPass = `Phase05Pass-${runId}!`;
    const passHash = await argon2.hash(testPass, {
      type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1, hashLength: 32
    });
    const adminId = crypto.randomUUID();
    const cust1Id = crypto.randomUUID();
    const cust2Id = crypto.randomUUID();
    for (const u of [
      [adminId, `p05-admin-${runId}@example.test`, passHash, 'P05 Admin', '+62815000001', 'ADMIN', 'ACTIVE', nowUtc, nowUtc, null],
      [cust1Id, `p05-cust1-${runId}@example.test`, passHash, 'P05 Cust 1', '+62815000002', 'CUSTOMER', 'ACTIVE', nowUtc, nowUtc, null],
      [cust2Id, `p05-cust2-${runId}@example.test`, passHash, 'P05 Cust 2', '+62815000003', 'CUSTOMER', 'ACTIVE', nowUtc, nowUtc, null]
    ]) {
      await userAdminConn.execute(
        `INSERT INTO users (id, email, password_hash, full_name, phone, role, status, created_at, updated_at, disabled_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        u
      );
      createdUserIds.push(u[0]);
    }

    const loginAs = async (email) => {
      const r = await rawHttpRequest(gwUrl, { method: 'POST', path: '/api/v1/auth/login', body: { email, password: testPass } });
      assert.equal(r.status, 200);
      return r.json.data.access_token;
    };
    const adminToken = await loginAs(`p05-admin-${runId}@example.test`);
    const cust1Token = await loginAs(`p05-cust1-${runId}@example.test`);
    const cust2Token = await loginAs(`p05-cust2-${runId}@example.test`);
    const adminClaims = verifyAccessJwt(adminToken, { keyRing: accessKeyRing });
    const cust1Claims = verifyAccessJwt(cust1Token, { keyRing: accessKeyRing });

    // Create Fleet, Route, Published Schedule via real Gateway -> Transport
    const fleetRes = await rawHttpRequest(gwUrl, {
      method: 'POST',
      path: '/api/v1/admin/fleets',
      headers: { authorization: `Bearer ${adminToken}` },
      body: {
        fleet_code: `BK-BUS-${codeTag}`,
        name: 'Booking Bus P05',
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
    assert.equal(fleetRes.status, 201);
    const fleetId = fleetRes.json.data.id;
    createdFleetIds.push(fleetId);

    const routeRes = await rawHttpRequest(gwUrl, {
      method: 'POST',
      path: '/api/v1/admin/routes',
      headers: { authorization: `Bearer ${adminToken}` },
      body: {
        route_code: `BK-RT-${codeTag}`,
        origin_city: 'Jakarta',
        destination_city: 'Surabaya',
        boarding_point: 'Terminal Pulogebang',
        dropping_point: 'Terminal Purabaya'
      }
    });
    assert.equal(routeRes.status, 201);
    const routeId = routeRes.json.data.id;
    createdRouteIds.push(routeId);

    const schedRes = await rawHttpRequest(gwUrl, {
      method: 'POST',
      path: '/api/v1/admin/schedules',
      headers: { authorization: `Bearer ${adminToken}` },
      body: {
        route_id: routeId,
        fleet_id: fleetId,
        departure_at: '2027-07-10T02:00:00Z',
        arrival_at: '2027-07-10T10:00:00Z',
        unit_price: 250000
      }
    });
    assert.equal(schedRes.status, 201);
    const scheduleId = schedRes.json.data.schedule_id;
    createdScheduleIds.push(scheduleId);

    const pubRes = await rawHttpRequest(gwUrl, {
      method: 'POST',
      path: `/api/v1/admin/schedules/${scheduleId}/publish`,
      headers: { authorization: `Bearer ${adminToken}` },
      body: {}
    });
    assert.equal(pubRes.status, 200);

    const seatMapRes = await signedInternalRequest(trUrl, {
      caller: 'aggregation-service',
      callerKey: aggregationSvcPair.privateKey,
      callerKid: 'p05-agg-k1',
      audience: 'transport-service',
      scope: 'INT-06',
      method: 'GET',
      path: `/internal/v1/trips/${scheduleId}/seats`
    });
    assert.equal(seatMapRes.status, 200);
    const seats = seatMapRes.json.data.seats;

    // 1. BK-T01, BK-T06, BK-T09, BK-T10: Create booking via Gateway -> Booking -> User & Transport -> 201 PENDING_PAYMENT
    const bk1Key = `p05-bk1-${runId}-0001`;
    const bk1Res = await rawHttpRequest(gwUrl, {
      method: 'POST',
      path: '/api/v1/bookings',
      headers: { authorization: `Bearer ${cust1Token}`, 'idempotency-key': bk1Key },
      body: {
        schedule_id: scheduleId,
        expected_unit_price: 250000,
        items: [{ schedule_seat_id: seats[0].schedule_seat_id, seat_label: seats[0].seat_label, passenger_name: 'Penumpang Satu' }],
        contact: { name: 'Cust One', email: 'cust1@example.test', phone: '+6281234567890' }
      }
    });
    assert.equal(bk1Res.status, 201);
    assert.equal(bk1Res.json.data.status, 'PENDING_PAYMENT');
    assert.equal(bk1Res.json.data.unit_price, 250000);
    assert.equal(bk1Res.json.data.total_amount, 250000);
    const bk1Id = bk1Res.json.data.id;
    createdBookingIds.push(bk1Id);

    // Idempotent replay returns 200 with exact same booking ID & expires_at
    const bk1Replay = await rawHttpRequest(gwUrl, {
      method: 'POST',
      path: '/api/v1/bookings',
      headers: { authorization: `Bearer ${cust1Token}`, 'idempotency-key': bk1Key },
      body: {
        schedule_id: scheduleId,
        expected_unit_price: 250000,
        items: [{ schedule_seat_id: seats[0].schedule_seat_id, seat_label: seats[0].seat_label, passenger_name: 'Penumpang Satu' }],
        contact: { name: 'Cust One', email: 'cust1@example.test', phone: '+6281234567890' }
      }
    });
    assert.equal(bk1Replay.status, 200);
    assert.equal(bk1Replay.json.data.id, bk1Id);
    assert.equal(bk1Replay.json.data.expires_at, bk1Res.json.data.expires_at);

    // Changed passenger name with same key -> 409 IDEMPOTENCY_CONFLICT
    const bk1Conflict = await rawHttpRequest(gwUrl, {
      method: 'POST',
      path: '/api/v1/bookings',
      headers: { authorization: `Bearer ${cust1Token}`, 'idempotency-key': bk1Key },
      body: {
        schedule_id: scheduleId,
        expected_unit_price: 250000,
        items: [{ schedule_seat_id: seats[0].schedule_seat_id, seat_label: seats[0].seat_label, passenger_name: 'Penumpang Beda' }],
        contact: { name: 'Cust One', email: 'cust1@example.test', phone: '+6281234567890' }
      }
    });
    assert.equal(bk1Conflict.status, 409);
    assert.equal(bk1Conflict.json.error.code, 'IDEMPOTENCY_CONFLICT');

    // BK-T06: PRICE_CHANGED -> 409
    const priceMismatchRes = await rawHttpRequest(gwUrl, {
      method: 'POST',
      path: '/api/v1/bookings',
      headers: { authorization: `Bearer ${cust1Token}`, 'idempotency-key': `p05-pm-${runId}-00001` },
      body: {
        schedule_id: scheduleId,
        expected_unit_price: 100000,
        items: [{ schedule_seat_id: seats[1].schedule_seat_id, seat_label: seats[1].seat_label, passenger_name: 'Price Test' }],
        contact: { name: 'Cust One', email: 'cust1@example.test', phone: '+6281234567890' }
      }
    });
    assert.equal(priceMismatchRes.status, 409);
    assert.equal(priceMismatchRes.json.error.code, 'PRICE_CHANGED');
    const [failedRows] = await bkAdminConn.execute('SELECT id FROM bookings WHERE schedule_id = ? AND status = "FAILED"', [scheduleId]);
    for (const fr of failedRows) {
      createdBookingIds.push(fr.id);
    }

    // 2. BK-T13: Concurrent different customers competing for seat[1] -> exactly 1x 201, 1x 409 SEAT_UNAVAILABLE
    const raceResults = await Promise.all([
      rawHttpRequest(gwUrl, {
        method: 'POST',
        path: '/api/v1/bookings',
        headers: { authorization: `Bearer ${cust1Token}`, 'idempotency-key': `p05-race1-${runId}-01` },
        body: {
          schedule_id: scheduleId,
          items: [{ schedule_seat_id: seats[1].schedule_seat_id, seat_label: seats[1].seat_label, passenger_name: 'Racer 1' }],
          contact: { name: 'Cust One', email: 'cust1@example.test', phone: '+6281234567890' }
        }
      }),
      rawHttpRequest(gwUrl, {
        method: 'POST',
        path: '/api/v1/bookings',
        headers: { authorization: `Bearer ${cust2Token}`, 'idempotency-key': `p05-race2-${runId}-01` },
        body: {
          schedule_id: scheduleId,
          items: [{ schedule_seat_id: seats[1].schedule_seat_id, seat_label: seats[1].seat_label, passenger_name: 'Racer 2' }],
          contact: { name: 'Cust Two', email: 'cust2@example.test', phone: '+6281234567891' }
        }
      })
    ]);
    assert.equal(raceResults.filter((r) => r.status === 201).length, 1);
    assert.equal(raceResults.filter((r) => r.status === 409 && r.json.error.code === 'SEAT_UNAVAILABLE').length, 1);
    const [allRaceRows] = await bkAdminConn.execute('SELECT id FROM bookings WHERE schedule_id = ?', [scheduleId]);
    for (const r of allRaceRows) {
      if (!createdBookingIds.includes(r.id)) {
        createdBookingIds.push(r.id);
      }
    }

    // 3. BK-T22..T25: Ownership & Role checks on PUB-30 / PUB-31
    assert.equal((await rawHttpRequest(gwUrl, {
      method: 'GET',
      path: `/api/v1/bookings/${bk1Id}/status`,
      headers: { authorization: `Bearer ${cust1Token}` }
    })).status, 200);
    assert.equal((await rawHttpRequest(gwUrl, {
      method: 'GET',
      path: `/api/v1/bookings/${bk1Id}/status`,
      headers: { authorization: `Bearer ${adminToken}` }
    })).status, 200);
    assert.equal((await rawHttpRequest(gwUrl, {
      method: 'GET',
      path: `/api/v1/bookings/${bk1Id}/status`,
      headers: { authorization: `Bearer ${cust2Token}` }
    })).status, 404);
    assert.equal((await rawHttpRequest(gwUrl, {
      method: 'POST',
      path: `/api/v1/bookings/${bk1Id}/cancel`,
      headers: { authorization: `Bearer ${adminToken}` },
      body: {}
    })).status, 403);

    // 4. BK-T31/T32: Customer cancel with PAYMENT_ENABLED=false -> 202 CLOSING, seat remains HELD
    const cancelBk = await rawHttpRequest(gwUrl, {
      method: 'POST',
      path: `/api/v1/bookings/${bk1Id}/cancel`,
      headers: { authorization: `Bearer ${cust1Token}` },
      body: {}
    });
    assert.equal(cancelBk.status, 202);
    assert.equal(cancelBk.json.data.status, 'CLOSING');
    assert.equal(cancelBk.json.data.close_reason, 'CUSTOMER_CANCEL');

    // Run worker poll once: Payment disabled -> job stays deferred, seat stays HELD
    await bkApp.locals.recoveryWorker.runPollOnce('test-worker-1');
    const [seatAfterCancel] = await trAdminConn.execute('SELECT status FROM schedule_seats WHERE id = ?', [seats[0].schedule_seat_id]);
    assert.equal(seatAfterCancel[0].status, 'HELD');

    // 5. BK-T37..T44, BK-T48: Fixture INT-15 eligibility, INT-16 PaymentDelivery -> CONFIRMING -> FINALIZE_SEATS -> CONFIRMED -> INT-17 IssuanceEvidence
    const bk2Res = await rawHttpRequest(gwUrl, {
      method: 'POST',
      path: '/api/v1/bookings',
      headers: { authorization: `Bearer ${cust1Token}`, 'idempotency-key': `p05-bk2-${runId}-0001` },
      body: {
        schedule_id: scheduleId,
        items: [{ schedule_seat_id: seats[2].schedule_seat_id, seat_label: seats[2].seat_label, passenger_name: 'Fulfill User' }],
        contact: { name: 'Cust One', email: 'cust1@example.test', phone: '+6281234567890' }
      }
    });
    assert.equal(bk2Res.status, 201);
    const bk2Id = bk2Res.json.data.id;
    createdBookingIds.push(bk2Id);

    // INT-15 EligibilityEvidence
    const eligRes = await signedInternalRequest(bkUrl, {
      caller: 'payment-service',
      callerKey: paymentSvcPair.privateKey,
      callerKid: 'p05-pay-k1',
      audience: 'booking-service',
      scope: 'INT-15',
      method: 'GET',
      path: `/internal/v1/bookings/${bk2Id}/payment-eligibility`,
      accessToken: cust1Token,
      actorClaims: cust1Claims
    });
    assert.equal(eligRes.status, 200);
    assert.equal(eligRes.json.data.eligible, true);
    const bk2ResId = eligRes.json.data.reservation_id;

    // BK-T48: INT-17 non-confirmed -> 409 INVALID_STATE
    const issueNotConfirmed = await signedInternalRequest(bkUrl, {
      caller: 'ticket-service',
      callerKey: ticketSvcPair.privateKey,
      callerKid: 'p05-tkt-k1',
      audience: 'booking-service',
      scope: 'INT-17',
      method: 'GET',
      path: `/internal/v1/bookings/${bk2Id}/issuance-eligibility`
    });
    assert.equal(issueNotConfirmed.status, 409);

    // INT-16 timely SUCCESS fixture -> InboxReceipt APPLIED, booking CONFIRMING
    const payEventId = crypto.randomUUID();
    const paymentId = crypto.randomUUID();
    createdInboxEventIds.push(payEventId);
    const paidAt = bk2Res.json.data.held_at;
    const deliveryBody = {
      schema_version: 1,
      event_id: payEventId,
      payment_case_id: null,
      reason_code: null,
      fact: {
        schema_version: 1,
        payment_id: paymentId,
        booking_id: bk2Id,
        reservation_id: bk2ResId,
        provider_order_id: `ORD-P05-${runId}`,
        amount: 250000,
        currency: 'IDR',
        status: 'SUCCESS',
        fact_version: 1,
        observation_id: crypto.randomUUID(),
        verified_at: paidAt,
        paid_at: paidAt,
        provider_status: 'settlement'
      }
    };
    const inboxRes = await signedInternalRequest(bkUrl, {
      caller: 'payment-service',
      callerKey: paymentSvcPair.privateKey,
      callerKid: 'p05-pay-k1',
      audience: 'booking-service',
      scope: 'INT-16',
      method: 'POST',
      path: '/internal/v1/payment-events',
      body: deliveryBody
    });
    assert.equal(inboxRes.status, 200);
    assert.equal(inboxRes.json.data.outcome, 'APPLIED');

    // Replay same event_id -> identical InboxReceipt
    const inboxReplay = await signedInternalRequest(bkUrl, {
      caller: 'payment-service',
      callerKey: paymentSvcPair.privateKey,
      callerKid: 'p05-pay-k1',
      audience: 'booking-service',
      scope: 'INT-16',
      method: 'POST',
      path: '/internal/v1/payment-events',
      body: deliveryBody
    });
    assert.equal(inboxReplay.status, 200);
    assert.equal(inboxReplay.json.data.received_at, inboxRes.json.data.received_at);

    // Run worker poll -> executes real Transport INT-10 FINALIZE_SEATS -> booking CONFIRMED!
    await bkApp.locals.recoveryWorker.runPollOnce('test-worker-finalize');
    const bk2Confirmed = await rawHttpRequest(gwUrl, {
      method: 'GET',
      path: `/api/v1/bookings/${bk2Id}/status`,
      headers: { authorization: `Bearer ${cust1Token}` }
    });
    assert.equal(bk2Confirmed.status, 200);
    assert.equal(bk2Confirmed.json.data.status, 'CONFIRMED');
    assert.equal(bk2Confirmed.json.data.issuance_status, 'PENDING');

    // INT-17 IssuanceEvidence now succeeds!
    const issueConfirmed = await signedInternalRequest(bkUrl, {
      caller: 'ticket-service',
      callerKey: ticketSvcPair.privateKey,
      callerKid: 'p05-tkt-k1',
      audience: 'booking-service',
      scope: 'INT-17',
      method: 'GET',
      path: `/internal/v1/bookings/${bk2Id}/issuance-eligibility`
    });
    assert.equal(issueConfirmed.status, 200);
    assert.equal(issueConfirmed.json.data.status, 'CONFIRMED');
    assert.equal(issueConfirmed.json.data.items.length, 1);

    // 6. BK-T50..T52: INT-18 projection (Ticket omits contact), INT-19 history, INT-20 admin metrics
    const tktProj = await signedInternalRequest(bkUrl, {
      caller: 'ticket-service',
      callerKey: ticketSvcPair.privateKey,
      callerKid: 'p05-tkt-k1',
      audience: 'booking-service',
      scope: 'INT-18',
      method: 'GET',
      path: `/internal/v1/bookings/${bk2Id}/projection`,
      accessToken: cust1Token,
      actorClaims: cust1Claims
    });
    assert.equal(tktProj.status, 200);
    assert.equal(tktProj.json.data.contact, undefined);

    const histRes = await signedInternalRequest(bkUrl, {
      caller: 'aggregation-service',
      callerKey: aggregationSvcPair.privateKey,
      callerKid: 'p05-agg-k1',
      audience: 'booking-service',
      scope: 'INT-19',
      method: 'GET',
      path: '/internal/v1/bookings?page=1&limit=10',
      accessToken: cust1Token,
      actorClaims: cust1Claims
    });
    assert.equal(histRes.status, 200);
    assert.ok(histRes.json.data.length >= 2);

    const metricsRes = await signedInternalRequest(bkUrl, {
      caller: 'aggregation-service',
      callerKey: aggregationSvcPair.privateKey,
      callerKid: 'p05-agg-k1',
      audience: 'booking-service',
      scope: 'INT-20',
      method: 'GET',
      path: '/internal/v1/metrics?start_utc=2020-01-01T00:00:00Z&end_utc=2030-01-01T00:00:00Z',
      accessToken: adminToken,
      actorClaims: adminClaims
    });
    assert.equal(metricsRes.status, 200);
    assert.ok(metricsRes.json.data.confirmed_bookings >= 1);

    // Gateway blocks /internal/v1/*
    assert.equal((await rawHttpRequest(gwUrl, { method: 'GET', path: '/internal/v1/metrics' })).status, 404);
  } finally {
    // Clean up test-created rows across *_db_test in reverse FK order.
    if (createdInboxEventIds.length > 0) {
      const ph = createdInboxEventIds.map(() => '?').join(', ');
      await bkAdminConn.execute(`DELETE FROM payment_inbox WHERE event_id IN (${ph})`, createdInboxEventIds);
    }
    if (createdBookingIds.length > 0) {
      const ph = createdBookingIds.map(() => '?').join(', ');
      await bkAdminConn.execute(`DELETE FROM recovery_jobs WHERE resource_id IN (${ph})`, createdBookingIds);
      await bkAdminConn.execute(`DELETE FROM booking_events WHERE booking_id IN (${ph})`, createdBookingIds);
      await bkAdminConn.execute(`DELETE FROM booking_operations WHERE booking_id IN (${ph})`, createdBookingIds);
      await bkAdminConn.execute(`DELETE FROM booking_items WHERE booking_id IN (${ph})`, createdBookingIds);
      await bkAdminConn.execute(`DELETE FROM bookings WHERE id IN (${ph})`, createdBookingIds);
    }
    if (createdScheduleIds.length > 0) {
      const ph = createdScheduleIds.map(() => '?').join(', ');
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
    if (createdFleetIds.length > 0) {
      const ph = createdFleetIds.map(() => '?').join(', ');
      await trAdminConn.execute(`DELETE FROM fleet_seats WHERE fleet_id IN (${ph})`, createdFleetIds);
      await trAdminConn.execute(`DELETE FROM fleets WHERE id IN (${ph})`, createdFleetIds);
    }
    if (createdRouteIds.length > 0) {
      const ph = createdRouteIds.map(() => '?').join(', ');
      await trAdminConn.execute(`DELETE FROM routes WHERE id IN (${ph})`, createdRouteIds);
    }
    const allTrAudits = [...createdFleetIds, ...createdRouteIds, ...createdScheduleIds];
    if (allTrAudits.length > 0) {
      const ph = allTrAudits.map(() => '?').join(', ');
      await trAdminConn.execute(`DELETE FROM audit_events WHERE resource_id IN (${ph})`, allTrAudits);
    }
    if (createdUserIds.length > 0) {
      const ph = createdUserIds.map(() => '?').join(', ');
      await userAdminConn.execute(`DELETE FROM audit_events WHERE resource_id IN (${ph}) OR actor_user_id IN (${ph})`, [...createdUserIds, ...createdUserIds]);
      await userAdminConn.execute(`DELETE FROM account_operations WHERE user_id IN (${ph})`, createdUserIds);
      await userAdminConn.execute(`DELETE FROM users WHERE id IN (${ph})`, createdUserIds);
    }

    await bkAdminConn.end();
    await trAdminConn.end();
    await userAdminConn.end();
    await gwServer.shutdown('TEST');
    await bkServer.shutdown('TEST');
    await trServer.shutdown('TEST');
    await authServer.shutdown('TEST');
    await userServer.shutdown('TEST');
  }
});
