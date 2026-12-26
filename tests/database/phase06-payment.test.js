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
const { createCheckoutKeyRing } = require('../../apps/payment-service/src/security/checkout-crypto');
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
const { loadConfig: loadPaymentConfig } = require('../../apps/payment-service/src/config/env');
const { createApp: createPaymentApp } = require('../../apps/payment-service/src/app');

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
      { hostname: url.hostname, port: url.port, method, path: `${url.pathname}${url.search}`, headers: reqHeaders },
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
  caller, callerKey, callerKid, audience, scope, method = 'GET', path, body = null, accessToken = null, actorClaims = null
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

function createMidtransStubServer() {
  const orders = new Map();
  const sessions = new Map();
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const bodyText = Buffer.concat(chunks).toString('utf8');
      res.setHeader('content-type', 'application/json');

      if (req.method === 'POST' && req.url === '/snap/v1/transactions') {
        const body = JSON.parse(bodyText);
        const orderId = body.transaction_details.order_id;
        const grossAmount = body.transaction_details.gross_amount;
        const token = `snap-tok-${crypto.randomBytes(6).toString('hex')}`;
        sessions.set(token, { canceled_at: null });
        orders.set(orderId, {
          order_id: orderId,
          transaction_id: `tx-${crypto.randomBytes(6).toString('hex')}`,
          transaction_status: 'pending',
          fraud_status: 'accept',
          gross_amount: `${grossAmount}.00`,
          currency: 'IDR',
          settlement_time: null
        });
        res.statusCode = 201;
        res.end(JSON.stringify({
          token,
          redirect_url: `https://app.sandbox.midtrans.com/snap/v4/redirection/${token}`
        }));
        return;
      }

      const sessionMatch = /^\/snap\/v1\/transactions\/([^/]+)\/cancel$/.exec(req.url || '');
      if (req.method === 'POST' && sessionMatch && sessions.has(sessionMatch[1])) {
        const session = sessions.get(sessionMatch[1]);
        session.canceled_at = session.canceled_at || new Date().toISOString();
        res.end(JSON.stringify(session));
        return;
      }
      const statusMatch = /^\/v2\/([^/]+)\/status$/.exec(req.url || '');
      if (req.method === 'GET' && statusMatch) {
        const orderId = decodeURIComponent(statusMatch[1]);
        const record = orders.get(orderId);
        if (!record) {
          res.statusCode = 404;
          res.end(JSON.stringify({ status_code: '404', status_message: 'Transaction does not exist' }));
          return;
        }
        res.statusCode = 200;
        res.end(JSON.stringify({ status_code: '200', ...record }));
        return;
      }

      const cancelMatch = /^\/v2\/([^/]+)\/cancel$/.exec(req.url || '');
      if (req.method === 'POST' && cancelMatch) {
        const orderId = decodeURIComponent(cancelMatch[1]);
        const record = orders.get(orderId);
        if (record && record.transaction_status === 'pending') {
          record.transaction_status = 'cancel';
        }
        res.statusCode = 200;
        res.end(JSON.stringify({ status_code: '200', transaction_status: 'cancel' }));
        return;
      }

      res.statusCode = 404;
      res.end('{}');
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}`,
        orders,
        close: () => new Promise((r) => server.close(r))
      });
    });
  });
}

test('Phase 06 E2E (6 live services + local Midtrans Sandbox stub + *_db_test): checkout, webhook -> SOLD/CONFIRMED, cancel -> fence -> RELEASED, security', async () => {
  const runId = crypto.randomBytes(4).toString('hex');
  const codeTag = runId.toUpperCase();
  const midtransServerKey = 'SB-Mid-server-test-only-key';
  const midtransSigSecret = 'SB-Mid-signature-secret-test-only';

  const userRuntimeCreds = getOwnerCredentials('user', 'test', 'runtime');
  const userMigratorCreds = getOwnerCredentials('user', 'test', 'migrator');
  const trRuntimeCreds = getOwnerCredentials('transport', 'test', 'runtime');
  const trMigratorCreds = getOwnerCredentials('transport', 'test', 'migrator');
  const bkRuntimeCreds = getOwnerCredentials('booking', 'test', 'runtime');
  const bkMigratorCreds = getOwnerCredentials('booking', 'test', 'migrator');
  const payRuntimeCreds = getOwnerCredentials('payment', 'test', 'runtime');
  const payMigratorCreds = getOwnerCredentials('payment', 'test', 'migrator');

  const accessPair = generateRsaPair();
  const authSvcPair = generateRsaPair();
  const transportSvcPair = generateRsaPair();
  const bookingSvcPair = generateRsaPair();
  const paymentSvcPair = generateRsaPair();
  const aggregationSvcPair = generateRsaPair();

  const accessKeyRing = createPublicKeyRing({ 'p06-access-k1': accessPair.publicKey });
  const checkoutKeyRing = createCheckoutKeyRing({
    keysByKid: { 'p06-chk-k1': crypto.randomBytes(32) },
    activeKeyId: 'p06-chk-k1'
  });

  const userTrust = createServiceTrustRegistry({
    callers: {
      'auth-service': { scopes: ['INT-01', 'INT-02'], keys: { 'p06-auth-k1': authSvcPair.publicKey } },
      'transport-service': { scopes: ['INT-03'], keys: { 'p06-tr-k1': transportSvcPair.publicKey } },
      'booking-service': { scopes: ['INT-03'], keys: { 'p06-bk-k1': bookingSvcPair.publicKey } },
      'payment-service': { scopes: ['INT-03'], keys: { 'p06-pay-k1': paymentSvcPair.publicKey } }
    }
  });
  const transportTrust = createServiceTrustRegistry({
    callers: {
      'booking-service': { scopes: ['INT-07', 'INT-08', 'INT-09', 'INT-10', 'INT-11'], keys: { 'p06-bk-k1': bookingSvcPair.publicKey } },
      'aggregation-service': { scopes: ['INT-04', 'INT-05', 'INT-06', 'INT-12', 'INT-14'], keys: { 'p06-agg-k1': aggregationSvcPair.publicKey } }
    }
  });
  const bookingTrust = createServiceTrustRegistry({
    callers: {
      'payment-service': { scopes: ['INT-15', 'INT-16'], keys: { 'p06-pay-k1': paymentSvcPair.publicKey } },
      'aggregation-service': { scopes: ['INT-18', 'INT-19', 'INT-20'], keys: { 'p06-agg-k1': aggregationSvcPair.publicKey } }
    }
  });
  const paymentTrust = createServiceTrustRegistry({
    callers: {
      'booking-service': { scopes: ['INT-21', 'INT-22', 'INT-23', 'INT-33'], keys: { 'p06-bk-k1': bookingSvcPair.publicKey } },
      'aggregation-service': { scopes: ['INT-24', 'INT-25'], keys: { 'p06-agg-k1': aggregationSvcPair.publicKey } }
    }
  });

  const sink = () => {};
  const midtransStub = await createMidtransStubServer();

  // Start User, Auth, Transport
  const userConfig = loadUserConfig({
    loadEnvFile: false,
    env: { NODE_ENV: 'test', HOST: '127.0.0.1', PORT: '3002', LOG_LEVEL: 'error', DB_HOST, DB_PORT: String(DB_PORT), DB_NAME: 'user_db_test', DB_USER: userRuntimeCreds.user, DB_PASSWORD: userRuntimeCreds.password },
    accessJwtKeyRing: accessKeyRing,
    serviceTrustRegistry: userTrust
  });
  const userApp = createUserApp({ config: userConfig, logger: createLogger({ serviceName: 'user-service', level: 'error', sink }) });
  const userServer = await startServiceServer({ app: userApp, config: { ...userConfig, port: 0 }, logger: createLogger({ serviceName: 'user-service', level: 'error', sink }), onClose: () => userApp.closeResources(), installSignalHandlers: false });
  const userUrl = `http://127.0.0.1:${userServer.server.address().port}`;

  const authConfig = loadAuthConfig({
    loadEnvFile: false,
    env: { NODE_ENV: 'test', HOST: '127.0.0.1', PORT: '3001', LOG_LEVEL: 'error', USER_SERVICE_URL: userUrl, INTERNAL_HTTP_TIMEOUT_MS: '5000' },
    accessSigningKey: { kid: 'p06-access-k1', privateKeyPem: accessPair.privateKey },
    serviceSigningKey: { kid: 'p06-auth-k1', privateKeyPem: authSvcPair.privateKey }
  });
  const authApp = createAuthApp({ config: authConfig, logger: createLogger({ serviceName: 'auth-service', level: 'error', sink }) });
  const authServer = await startServiceServer({ app: authApp, config: { ...authConfig, port: 0 }, logger: createLogger({ serviceName: 'auth-service', level: 'error', sink }), installSignalHandlers: false });
  const authUrl = `http://127.0.0.1:${authServer.server.address().port}`;

  const trConfig = loadTransportConfig({
    loadEnvFile: false,
    env: { NODE_ENV: 'test', HOST: '127.0.0.1', PORT: '3003', LOG_LEVEL: 'error', DB_HOST, DB_PORT: String(DB_PORT), DB_NAME: 'transport_db_test', DB_USER: trRuntimeCreds.user, DB_PASSWORD: trRuntimeCreds.password, USER_SERVICE_URL: userUrl, INTERNAL_HTTP_TIMEOUT_MS: '5000' },
    accessJwtKeyRing: accessKeyRing,
    serviceTrustRegistry: transportTrust,
    serviceSigningKey: { kid: 'p06-tr-k1', privateKeyPem: transportSvcPair.privateKey }
  });
  const trApp = createTransportApp({ config: trConfig, logger: createLogger({ serviceName: 'transport-service', level: 'error', sink }) });
  const trServer = await startServiceServer({ app: trApp, config: { ...trConfig, port: 0 }, logger: createLogger({ serviceName: 'transport-service', level: 'error', sink }), onClose: () => trApp.closeResources(), installSignalHandlers: false });
  const trUrl = `http://127.0.0.1:${trServer.server.address().port}`;

  // Start Payment Service first? Booking needs Payment URL, Payment needs Booking URL -> bind Payment on ephemeral port after Booking? Or pre-reserve port!
  // Simplest: start Booking with a mutable paymentClient or bind Payment first, wait: Booking calls Payment via paymentClient, Payment calls Booking via internalClients.
  // Start Payment with placeholder? No: start Booking on ephemeral port, start Payment with Booking's URL, and start a second Booking? Even simpler: bind an empty http.Server on port 0? No, use fixed test-only high ports (43004 & 43005) — deterministic and clean!
  const bkPort = 43004;
  const payPort = 43005;
  const bkUrl = `http://127.0.0.1:${bkPort}`;
  const payUrl = `http://127.0.0.1:${payPort}`;

  const bkConfig = loadBookingConfig({
    loadEnvFile: false,
    env: {
      NODE_ENV: 'test', HOST: '127.0.0.1', PORT: String(bkPort), LOG_LEVEL: 'error',
      DB_HOST, DB_PORT: String(DB_PORT), DB_NAME: 'booking_db_test', DB_USER: bkRuntimeCreds.user, DB_PASSWORD: bkRuntimeCreds.password,
      USER_SERVICE_URL: userUrl, TRANSPORT_SERVICE_URL: trUrl, PAYMENT_SERVICE_URL: payUrl,
      PAYMENT_ENABLED: 'true', TICKET_ENABLED: 'false', INTERNAL_HTTP_TIMEOUT_MS: '5000'
    },
    accessJwtKeyRing: accessKeyRing,
    serviceTrustRegistry: bookingTrust,
    serviceSigningKey: { kid: 'p06-bk-k1', privateKeyPem: bookingSvcPair.privateKey }
  });
  const bkApp = createBookingApp({ config: bkConfig, logger: createLogger({ serviceName: 'booking-service', level: 'error', sink }) });
  const bkServer = await startServiceServer({ app: bkApp, config: bkConfig, logger: createLogger({ serviceName: 'booking-service', level: 'error', sink }), onClose: () => bkApp.closeResources(), installSignalHandlers: false });

  const payConfig = loadPaymentConfig({
    loadEnvFile: false,
    env: {
      NODE_ENV: 'test', HOST: '127.0.0.1', PORT: String(payPort), LOG_LEVEL: 'error',
      DB_HOST, DB_PORT: String(DB_PORT), DB_NAME: 'payment_db_test', DB_USER: payRuntimeCreds.user, DB_PASSWORD: payRuntimeCreds.password,
      USER_SERVICE_URL: userUrl, BOOKING_SERVICE_URL: bkUrl,
      MIDTRANS_ENV: 'sandbox', MIDTRANS_SNAP_ORIGIN: midtransStub.url, MIDTRANS_API_ORIGIN: midtransStub.url,
      MIDTRANS_SERVER_KEY: midtransServerKey, MIDTRANS_SIGNATURE_SECRET_KEY: midtransSigSecret,
      MIDTRANS_ENABLED_PAYMENTS: 'bca_va,qris', INTERNAL_HTTP_TIMEOUT_MS: '5000', PROVIDER_HTTP_TIMEOUT_MS: '5000'
    },
    accessJwtKeyRing: accessKeyRing,
    serviceTrustRegistry: paymentTrust,
    serviceSigningKey: { kid: 'p06-pay-k1', privateKeyPem: paymentSvcPair.privateKey },
    checkoutKeyRing
  });
  const payApp = createPaymentApp({ config: payConfig, logger: createLogger({ serviceName: 'payment-service', level: 'error', sink }) });
  const payServer = await startServiceServer({ app: payApp, config: payConfig, logger: createLogger({ serviceName: 'payment-service', level: 'error', sink }), onClose: () => payApp.closeResources(), installSignalHandlers: false });

  const gwConfig = loadGatewayConfig({
    loadEnvFile: false,
    env: {
      NODE_ENV: 'test', HOST: '127.0.0.1', PORT: '3000', LOG_LEVEL: 'error',
      GATEWAY_ENABLED_OWNERS: 'auth-service,user-service,transport-service,booking-service,payment-service',
      AUTH_SERVICE_URL: authUrl, USER_SERVICE_URL: userUrl, TRANSPORT_SERVICE_URL: trUrl, BOOKING_SERVICE_URL: bkUrl, PAYMENT_SERVICE_URL: payUrl
    },
    accessJwtKeyRing: accessKeyRing
  });
  const gwApp = createGatewayApp({ config: gwConfig, logger: createLogger({ serviceName: 'api-gateway', level: 'error', sink }) });
  const gwServer = await startServiceServer({ app: gwApp, config: { ...gwConfig, port: 0 }, logger: createLogger({ serviceName: 'api-gateway', level: 'error', sink }), installSignalHandlers: false });
  const gwUrl = `http://127.0.0.1:${gwServer.server.address().port}`;

  const userAdminConn = await openDedicatedConnection({ host: DB_HOST, port: DB_PORT, user: userMigratorCreds.user, password: userMigratorCreds.password, database: 'user_db_test' });
  const trAdminConn = await openDedicatedConnection({ host: DB_HOST, port: DB_PORT, user: trMigratorCreds.user, password: trMigratorCreds.password, database: 'transport_db_test' });
  const bkAdminConn = await openDedicatedConnection({ host: DB_HOST, port: DB_PORT, user: bkMigratorCreds.user, password: bkMigratorCreds.password, database: 'booking_db_test' });
  const payAdminConn = await openDedicatedConnection({ host: DB_HOST, port: DB_PORT, user: payMigratorCreds.user, password: payMigratorCreds.password, database: 'payment_db_test' });

  const createdUserIds = [];
  const createdFleetIds = [];
  const createdRouteIds = [];
  const createdScheduleIds = [];
  const createdBookingIds = [];

  try {
    assert.equal((await rawHttpRequest(payUrl, { path: '/health/ready' })).status, 200);

    // Seed isolated users
    const nowUtc = '2026-12-20 00:00:00.000000';
    const testPass = `Phase06Pass-${runId}!`;
    const passHash = await argon2.hash(testPass, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1, hashLength: 32 });
    const adminId = crypto.randomUUID();
    const custId = crypto.randomUUID();
    for (const u of [
      [adminId, `p06-admin-${runId}@example.test`, passHash, 'P06 Admin', '+62816000001', 'ADMIN', 'ACTIVE', nowUtc, nowUtc, null],
      [custId, `p06-cust-${runId}@example.test`, passHash, 'P06 Customer', '+62816000002', 'CUSTOMER', 'ACTIVE', nowUtc, nowUtc, null]
    ]) {
      await userAdminConn.execute(
        'INSERT INTO users (id, email, password_hash, full_name, phone, role, status, created_at, updated_at, disabled_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        u
      );
      createdUserIds.push(u[0]);
    }

    const loginAs = async (email) => {
      const r = await rawHttpRequest(gwUrl, { method: 'POST', path: '/api/v1/auth/login', body: { email, password: testPass } });
      assert.equal(r.status, 200);
      return r.json.data.access_token;
    };
    const adminToken = await loginAs(`p06-admin-${runId}@example.test`);
    const custToken = await loginAs(`p06-cust-${runId}@example.test`);
    const adminClaims = verifyAccessJwt(adminToken, { keyRing: accessKeyRing });
    const custClaims = verifyAccessJwt(custToken, { keyRing: accessKeyRing });

    // Create Fleet, Route, Published Schedule
    const fleetRes = await rawHttpRequest(gwUrl, {
      method: 'POST', path: '/api/v1/admin/fleets', headers: { authorization: `Bearer ${adminToken}` },
      body: { fleet_code: `PAY-BUS-${codeTag}`, name: 'Pay Bus', vehicle_type: 'BUS', capacity: 3, seats: [{ seat_label: '1A', sort_order: 1 }, { seat_label: '1B', sort_order: 2 }, { seat_label: '2A', sort_order: 3 }] }
    });
    const fleetId = fleetRes.json.data.id;
    createdFleetIds.push(fleetId);

    const routeRes = await rawHttpRequest(gwUrl, {
      method: 'POST', path: '/api/v1/admin/routes', headers: { authorization: `Bearer ${adminToken}` },
      body: { route_code: `PAY-RT-${codeTag}`, origin_city: 'Jakarta', destination_city: 'Semarang', boarding_point: 'Terminal A', dropping_point: 'Terminal B' }
    });
    const routeId = routeRes.json.data.id;
    createdRouteIds.push(routeId);

    const schedRes = await rawHttpRequest(gwUrl, {
      method: 'POST', path: '/api/v1/admin/schedules', headers: { authorization: `Bearer ${adminToken}` },
      body: { route_id: routeId, fleet_id: fleetId, departure_at: '2027-08-10T02:00:00Z', arrival_at: '2027-08-10T09:00:00Z', unit_price: 200000 }
    });
    const scheduleId = schedRes.json.data.schedule_id;
    createdScheduleIds.push(scheduleId);

    await rawHttpRequest(gwUrl, { method: 'POST', path: `/api/v1/admin/schedules/${scheduleId}/publish`, headers: { authorization: `Bearer ${adminToken}` }, body: {} });
    const seatMapRes = await signedInternalRequest(trUrl, {
      caller: 'aggregation-service', callerKey: aggregationSvcPair.privateKey, callerKid: 'p06-agg-k1',
      audience: 'transport-service', scope: 'INT-06', method: 'GET', path: `/internal/v1/trips/${scheduleId}/seats`
    });
    const seats = seatMapRes.json.data.seats;

    // === FLOW 1: Full Payment -> Webhook -> Booking CONFIRMED -> Transport SOLD ===
    const bk1Res = await rawHttpRequest(gwUrl, {
      method: 'POST', path: '/api/v1/bookings',
      headers: { authorization: `Bearer ${custToken}`, 'idempotency-key': `p06-bk1-${runId}-0001` },
      body: {
        schedule_id: scheduleId,
        items: [{ schedule_seat_id: seats[0].schedule_seat_id, seat_label: seats[0].seat_label, passenger_name: 'Buyer One' }],
        contact: { name: 'Buyer One', email: 'buyer1@example.test', phone: '+6281234567890' }
      }
    });
    assert.equal(bk1Res.status, 201);
    const bk1Id = bk1Res.json.data.id;
    createdBookingIds.push(bk1Id);

    // PUB-32 Initiate Checkout
    const payInit = await rawHttpRequest(gwUrl, {
      method: 'POST', path: `/api/v1/bookings/${bk1Id}/payment`,
      headers: { authorization: `Bearer ${custToken}` },
      body: {}
    });
    assert.equal(payInit.status, 201);
    assert.equal(payInit.json.data.status, 'PENDING');
    assert.ok(payInit.json.data.checkout.redirect_url.startsWith('https://app.sandbox.midtrans.com/'));
    const pay1Id = payInit.json.data.id;

    // PUB-33 Customer GET returns encrypted->decrypted checkout
    const payGet = await rawHttpRequest(gwUrl, {
      method: 'GET', path: `/api/v1/bookings/${bk1Id}/payment`,
      headers: { authorization: `Bearer ${custToken}` }
    });
    assert.equal(payGet.status, 200);
    assert.equal(payGet.json.data.checkout.redirect_url, payInit.json.data.checkout.redirect_url);

    // Invalid webhook signature -> 401
    const order1Id = `BKG-${bk1Id}`;
    const badWebhook = await rawHttpRequest(gwUrl, {
      method: 'POST', path: '/api/v1/webhooks/midtrans',
      body: { order_id: order1Id, status_code: '200', gross_amount: '200000.00', signature_key: '0'.repeat(128) }
    });
    assert.equal(badWebhook.status, 401);

    // Mark order settled in Midtrans stub (with timely settlement_time = held_at)
    const stubOrder1 = midtransStub.orders.get(order1Id);
    stubOrder1.transaction_status = 'settlement';
    stubOrder1.settlement_time = bk1Res.json.data.held_at;

    // Valid signed webhook PUB-38 via Gateway
    const validSig = crypto.createHash('sha512').update(`${order1Id}200200000.00${midtransSigSecret}`, 'utf8').digest('hex');
    const webhookRes = await rawHttpRequest(gwUrl, {
      method: 'POST', path: '/api/v1/webhooks/midtrans',
      body: { order_id: order1Id, status_code: '200', gross_amount: '200000.00', signature_key: validSig }
    });
    assert.equal(webhookRes.status, 200);
    assert.equal(webhookRes.json.received, true);

    // Run Payment recovery poll -> delivers INT-16 PaymentDelivery to Booking
    await payApp.locals.recoveryWorker.runPollOnce('p06-pay-worker');
    // Run Booking recovery poll -> calls Transport INT-10 FINALIZE_SEATS -> CONFIRMED + SOLD!
    await bkApp.locals.recoveryWorker.runPollOnce('p06-bk-worker');

    const bk1Final = await rawHttpRequest(gwUrl, {
      method: 'GET', path: `/api/v1/bookings/${bk1Id}/status`,
      headers: { authorization: `Bearer ${custToken}` }
    });
    assert.equal(bk1Final.status, 200);
    assert.equal(bk1Final.json.data.status, 'CONFIRMED');
    assert.equal(bk1Final.json.data.issuance_status, 'PENDING');

    const [seat0Row] = await trAdminConn.execute('SELECT status FROM schedule_seats WHERE id = ?', [seats[0].schedule_seat_id]);
    assert.equal(seat0Row[0].status, 'SOLD');

    // === FLOW 2: Customer Cancel -> Booking CLOSING -> Payment Fence -> Midtrans Cancel -> SAFE_TO_RELEASE -> Transport AVAILABLE & Booking CANCELLED ===
    const bk2Res = await rawHttpRequest(gwUrl, {
      method: 'POST', path: '/api/v1/bookings',
      headers: { authorization: `Bearer ${custToken}`, 'idempotency-key': `p06-bk2-${runId}-0001` },
      body: {
        schedule_id: scheduleId,
        items: [{ schedule_seat_id: seats[1].schedule_seat_id, seat_label: seats[1].seat_label, passenger_name: 'Buyer Two' }],
        contact: { name: 'Buyer Two', email: 'buyer2@example.test', phone: '+6281234567891' }
      }
    });
    assert.equal(bk2Res.status, 201);
    const bk2Id = bk2Res.json.data.id;
    createdBookingIds.push(bk2Id);

    // Initiate checkout for bk2 (active PENDING attempt)
    const pay2Init = await rawHttpRequest(gwUrl, {
      method: 'POST', path: `/api/v1/bookings/${bk2Id}/payment`,
      headers: { authorization: `Bearer ${custToken}` },
      body: {}
    });
    assert.equal(pay2Init.status, 201);

    // Customer cancels bk2 -> 202 CLOSING
    const cancel2 = await rawHttpRequest(gwUrl, {
      method: 'POST', path: `/api/v1/bookings/${bk2Id}/cancel`,
      headers: { authorization: `Bearer ${custToken}` },
      body: {}
    });
    assert.equal(cancel2.status, 202);

    // Booking worker calls Payment INT-21 -> installs CLOSED + PENDING_RECONCILIATION + RECONCILE_CLOSE job
    await bkApp.locals.recoveryWorker.runPollOnce('p06-bk-close-1');
    // Payment worker runs RECONCILE_CLOSE -> cancels Midtrans order + verifies cancel -> SAFE_TO_RELEASE!
    await payApp.locals.recoveryWorker.runPollOnce('p06-pay-reconcile-close');
    // Force retry due immediately for test speed, then Booking worker polls INT-22 -> SAFE_TO_RELEASE -> enqueues RELEASE_SEATS!
    await bkAdminConn.execute("UPDATE recovery_jobs SET next_run_at = '2020-01-01 00:00:00.000000' WHERE resource_id = ? AND status = 'RETRY'", [bk2Id]);
    await bkApp.locals.recoveryWorker.runPollOnce('p06-bk-close-2');
    // Booking worker executes RELEASE_SEATS -> Transport INT-11 -> AVAILABLE + Booking CANCELLED!
    await bkApp.locals.recoveryWorker.runPollOnce('p06-bk-release');

    const bk2Final = await rawHttpRequest(gwUrl, {
      method: 'GET', path: `/api/v1/bookings/${bk2Id}/status`,
      headers: { authorization: `Bearer ${custToken}` }
    });
    assert.equal(bk2Final.status, 200);
    assert.equal(bk2Final.json.data.status, 'CANCELLED');

    const [seat1Row] = await trAdminConn.execute('SELECT status, reservation_id FROM schedule_seats WHERE id = ?', [seats[1].schedule_seat_id]);
    assert.equal(seat1Row[0].status, 'AVAILABLE');
    assert.equal(seat1Row[0].reservation_id, null);

    // === FLOW 2b: paid after cancellation -> PAYMENT_EXCEPTION -> INT-33 case, exactly once, surviving a Payment outage ===
    const order2 = midtransStub.orders.get(`BKG-${bk2Id}`);
    order2.transaction_status = 'settlement';
    order2.settlement_time = bk2Res.json.data.held_at;
    const sig2 = crypto.createHash('sha512').update(`BKG-${bk2Id}200200000.00${midtransSigSecret}`, 'utf8').digest('hex');
    assert.equal((await rawHttpRequest(gwUrl, {
      method: 'POST', path: '/api/v1/webhooks/midtrans',
      body: { order_id: `BKG-${bk2Id}`, status_code: '200', gross_amount: '200000.00', signature_key: sig2 }
    })).status, 200);
    await payApp.locals.recoveryWorker.runPollOnce('p06-pay-late');
    const readBk2 = async () => (await bkAdminConn.execute('SELECT status, exception_reason, payment_case_id, updated_at FROM bookings WHERE id = ?', [bk2Id]))[0][0];
    const excepted = await readBk2();
    assert.equal(excepted.status, 'PAYMENT_EXCEPTION');
    assert.equal(excepted.exception_reason, 'SEAT_OWNERSHIP_LOST');
    assert.equal(excepted.payment_case_id, null);

    const readJob = async () => (await bkAdminConn.execute("SELECT id, status, attempt_count FROM recovery_jobs WHERE resource_id = ? AND job_type = 'RECONCILE_BOOKING'", [bk2Id]))[0];
    const retryNow = () => bkAdminConn.execute("UPDATE recovery_jobs SET next_run_at = '2020-01-01 00:00:00.000000' WHERE resource_id = ? AND job_type = 'RECONCILE_BOOKING'", [bk2Id]);
    // Payment unreachable: more attempts than the automatic limit must still leave the work pending.
    const deadWorker = createBookingApp({
      config: { ...bkConfig, paymentServiceUrl: 'http://127.0.0.1:1' },
      logger: createLogger({ serviceName: 'booking-service', level: 'error', sink })
    });
    try {
      await Promise.all([deadWorker.locals.recoveryWorker.runDeadlineScanOnce(), bkApp.locals.recoveryWorker.runDeadlineScanOnce()]);
      for (let i = 0; i < 10; i += 1) {
        await deadWorker.locals.recoveryWorker.runPollOnce('p06-bk-case-down');
        await retryNow();
      }
    } finally {
      await deadWorker.closeResources();
    }
    const waiting = await readJob();
    assert.equal(waiting.length, 1);
    assert.equal(waiting[0].status, 'RETRY');
    assert.equal(Number(waiting[0].attempt_count), 10);

    await bkApp.locals.recoveryWorker.runPollOnce('p06-bk-case');
    const linked = await readBk2();
    const readCases = () => rawHttpRequest(gwUrl, { method: 'GET', path: `/api/v1/admin/payment-cases?booking_id=${bk2Id}`, headers: { authorization: `Bearer ${adminToken}` } });
    const cases = await readCases();
    assert.equal(cases.status, 200);
    assert.equal(cases.json.data.length, 1);
    assert.equal(cases.json.data[0].id, linked.payment_case_id);
    assert.equal(cases.json.data[0].reason, 'SEAT_OWNERSHIP_LOST');
    assert.equal(cases.json.data[0].status, 'OPEN');
    assert.deepEqual(linked.updated_at, excepted.updated_at);

    // Lost response: replaying the same job returns the same case instead of a second one.
    await bkAdminConn.execute("UPDATE recovery_jobs SET status = 'RETRY', completed_at = NULL, completion_evidence = NULL WHERE id = ?", [waiting[0].id]);
    await retryNow();
    await bkApp.locals.recoveryWorker.runPollOnce('p06-bk-case-replay');
    assert.equal((await readJob())[0].status, 'DONE');
    assert.equal((await readCases()).json.data.length, 1);

    // === FLOW 3: Admin reads (PUB-34/35), INT-24 projection, INT-25 metrics ===
    const adminPayList = await rawHttpRequest(gwUrl, {
      method: 'GET', path: `/api/v1/admin/payments?booking_id=${bk1Id}`,
      headers: { authorization: `Bearer ${adminToken}` }
    });
    assert.equal(adminPayList.status, 200);
    assert.equal(adminPayList.json.data.length, 1);
    assert.equal(adminPayList.json.data[0].id, pay1Id);
    assert.equal(adminPayList.json.data[0].checkout, undefined);

    const projRes = await signedInternalRequest(payUrl, {
      caller: 'aggregation-service', callerKey: aggregationSvcPair.privateKey, callerKid: 'p06-agg-k1',
      audience: 'payment-service', scope: 'INT-24', method: 'GET', path: `/internal/v1/bookings/${bk1Id}/projection`,
      accessToken: custToken, actorClaims: custClaims
    });
    assert.equal(projRes.status, 200);
    assert.equal(projRes.json.data.payment.status, 'SUCCESS');

    const metricsRes = await signedInternalRequest(payUrl, {
      caller: 'aggregation-service', callerKey: aggregationSvcPair.privateKey, callerKid: 'p06-agg-k1',
      audience: 'payment-service', scope: 'INT-25', method: 'GET', path: '/internal/v1/metrics?start_utc=2020-01-01T00:00:00Z&end_utc=2030-01-01T00:00:00Z',
      accessToken: adminToken, actorClaims: adminClaims
    });
    assert.equal(metricsRes.status, 200);
    assert.ok(metricsRes.json.data.verified_success_count >= 1);
    assert.ok(metricsRes.json.data.verified_success_amount >= 200000);
  } finally {
    if (createdBookingIds.length > 0) {
      const ph = createdBookingIds.map(() => '?').join(', ');
      await payAdminConn.execute(`DELETE FROM recovery_jobs WHERE resource_id IN (${ph})`, createdBookingIds);
      await payAdminConn.execute(`DELETE FROM payment_cases WHERE booking_id IN (${ph})`, createdBookingIds);
      const [payRows] = await payAdminConn.execute(`SELECT id FROM payment_attempts WHERE booking_id IN (${ph})`, createdBookingIds);
      const payIds = payRows.map((r) => r.id);
      if (payIds.length > 0) {
        const pph = payIds.map(() => '?').join(', ');
        await payAdminConn.execute(`DELETE FROM provider_observations WHERE payment_id IN (${pph})`, payIds);
      }
      await payAdminConn.execute(`DELETE FROM payment_attempts WHERE booking_id IN (${ph})`, createdBookingIds);
      await payAdminConn.execute(`DELETE FROM payment_fences WHERE booking_id IN (${ph})`, createdBookingIds);

      await bkAdminConn.execute(`DELETE FROM payment_inbox WHERE booking_id IN (${ph}) OR claimed_booking_id IN (${ph})`, [...createdBookingIds, ...createdBookingIds]);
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
      await trAdminConn.execute(`UPDATE schedule_seats SET status = 'AVAILABLE', reservation_id = NULL, booking_id = NULL, expires_at = NULL, sold_at = NULL WHERE schedule_id IN (${ph})`, createdScheduleIds);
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

    await payAdminConn.end();
    await bkAdminConn.end();
    await trAdminConn.end();
    await userAdminConn.end();
    await gwServer.shutdown('TEST');
    await payServer.shutdown('TEST');
    await bkServer.shutdown('TEST');
    await trServer.shutdown('TEST');
    await authServer.shutdown('TEST');
    await userServer.shutdown('TEST');
    await midtransStub.close();
  }
});
