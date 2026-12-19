const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const { createWebhookRelay } = require('../../scripts/sandbox-webhook-relay');
const liveSandbox = process.env.RUN_MIDTRANS_SANDBOX === '1';
const withAggregation = process.env.TEST_AGGREGATION === '1';
const sandboxConfig = liveSandbox ? require('dotenv').parse(fs.readFileSync('apps/payment-service/.env')) : {};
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
const { loadConfig: loadTicketConfig } = require('../../apps/ticket-service/src/config/env');
const { createApp: createTicketApp } = require('../../apps/ticket-service/src/app');
const { loadConfig: loadTicketValConfig } = require('../../apps/ticket-validation-service/src/config/env');
const { createApp: createTicketValApp } = require('../../apps/ticket-validation-service/src/app');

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
        orders.set(orderId, {
          order_id: orderId,
          transaction_id: `tx-${crypto.randomBytes(6).toString('hex')}`,
          transaction_status: 'pending',
          status_code: '201',
          gross_amount: `${grossAmount}.00`,
          currency: 'IDR',
          payment_type: 'bank_transfer'
        });
        res.statusCode = 201;
        res.end(JSON.stringify({ token, redirect_url: `https://app.sandbox.midtrans.com/snap/v4/redirection/${token}` }));
        return;
      }

      const statusMatch = /^\/v2\/([^/]+)\/status$/.exec(req.url);
      if (req.method === 'GET' && statusMatch) {
        const state = orders.get(statusMatch[1]);
        if (!state) {
          res.statusCode = 404;
          res.end(JSON.stringify({ status_code: '404', status_message: 'Transaction does not exist' }));
          return;
        }
        res.statusCode = 200;
        res.end(JSON.stringify(state));
        return;
      }

      res.statusCode = 404;
      res.end(JSON.stringify({ status_code: '404' }));
    });
  });

  return {
    server,
    setOrderStatus(orderId, patch) {
      const current = orders.get(orderId) || { order_id: orderId };
      orders.set(orderId, { ...current, ...patch });
    },
    start() {
      return new Promise((resolve) => {
        server.listen(0, '127.0.0.1', () => {
          const { port } = server.address();
          resolve(`http://127.0.0.1:${port}`);
        });
      });
    },
    close() {
      return new Promise((resolve) => server.close(resolve));
    }
  };
}

function buildWebhookPayload({ orderId, statusCode = '200', grossAmount, transactionStatus = 'settlement', serverKey }) {
  const sig = crypto
    .createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}${serverKey}`, 'utf8')
    .digest('hex');
  return {
    order_id: orderId,
    transaction_id: `tx-${crypto.randomBytes(6).toString('hex')}`,
    status_code: statusCode,
    gross_amount: grossAmount,
    currency: 'IDR',
    transaction_status: transactionStatus,
    fraud_status: 'accept',
    payment_type: 'bank_transfer',
    settlement_time: new Date().toISOString().replace('T', ' ').slice(0, 19),
    signature_key: sig
  };
}

async function seedUser(conn, { email, password, role, fullName, phone }) {
  const id = crypto.randomUUID();
  const hash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  await conn.execute(
    `INSERT INTO users (id, email, password_hash, full_name, phone, role, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', UTC_TIMESTAMP(6), UTC_TIMESTAMP(6))`,
    [id, email.toLowerCase(), hash, fullName, phone, role]
  );
  return id;
}

test('Phase 07 E2E: Ticket issuance, customer read, operator validate, concurrent check-in & projections', async () => {
  const userCreds = getOwnerCredentials('user', 'test', 'runtime');
  const transportCreds = getOwnerCredentials('transport', 'test', 'runtime');
  const bookingCreds = getOwnerCredentials('booking', 'test', 'runtime');
  const paymentCreds = getOwnerCredentials('payment', 'test', 'runtime');
  const ticketCreds = getOwnerCredentials('ticket', 'test', 'runtime');

  const accessPair = generateRsaPair();
  const authPair = generateRsaPair();
  const transportPair = generateRsaPair();
  const bookingPair = generateRsaPair();
  const paymentPair = generateRsaPair();
  const ticketPair = generateRsaPair();
  const ticketValPair = generateRsaPair();
  const aggPair = generateRsaPair();

  const accessKeyRing = createPublicKeyRing({ 'access-k1': accessPair.publicKey });
  const trustRegistry = createServiceTrustRegistry({
    callers: {
      'auth-service': { scopes: ['INT-01', 'INT-02'], keys: { 'auth-k1': authPair.publicKey } },
      'transport-service': { scopes: ['INT-03'], keys: { 'tr-k1': transportPair.publicKey } },
      'booking-service': {
        scopes: ['INT-03', 'INT-07', 'INT-08', 'INT-09', 'INT-10', 'INT-11', 'INT-21', 'INT-22', 'INT-23', 'INT-26', 'INT-27', 'INT-33'],
        keys: { 'bk-k1': bookingPair.publicKey }
      },
      'payment-service': { scopes: ['INT-03', 'INT-15', 'INT-16'], keys: { 'pm-k1': paymentPair.publicKey } },
      'ticket-service': { scopes: ['INT-03', 'INT-12', 'INT-13', 'INT-17', 'INT-18'], keys: { 'tk-k1': ticketPair.publicKey } },
      'ticket-validation-service': { scopes: ['INT-03', 'INT-13', 'INT-28', 'INT-29'], keys: { 'tv-k1': ticketValPair.publicKey } },
      'aggregation-service': { scopes: ['INT-03', 'INT-04', 'INT-05', 'INT-06', 'INT-12', 'INT-14', 'INT-18', 'INT-19', 'INT-20', 'INT-24', 'INT-25', 'INT-30', 'INT-31', 'INT-32'], keys: { 'ag-k1': aggPair.publicKey } }
    }
  });
  const checkoutKeyRing = createCheckoutKeyRing({
    keysByKid: { 'chk-k1': crypto.randomBytes(32) },
    activeKeyId: 'chk-k1'
  });
  const midtransServerKey = liveSandbox ? sandboxConfig.MIDTRANS_SERVER_KEY : 'SB-Mid-server-phase07-test-key';

  const silentLogger = (name) => createLogger({ serviceName: name, level: 'error', sink: () => {} });
  const midtransStub = createMidtransStubServer();
  const midtransOrigin = await midtransStub.start();

  const running = [];
  async function boot(app, cfg, name) {
    const started = await startServiceServer({
      app,
      config: { ...cfg, port: 0 },
      logger: silentLogger(name),
      installSignalHandlers: false
    });
    running.push({ app, close: started.shutdown });
    return `http://127.0.0.1:${started.server.address().port}`;
  }

  let userDbConn;
  let transportDbConn;
  let bookingDbConn;
  let paymentDbConn;
  let ticketDbConn;

  const suffix = crypto.randomBytes(4).toString('hex');
  const adminEmail = `p7-admin-${suffix}@example.com`;
  const customerEmail = `p7-cust-${suffix}@example.com`;
  const otherCustomerEmail = `p7-other-${suffix}@example.com`;
  const operatorEmail = `p7-op-${suffix}@example.com`;
  const unassignedOpEmail = `p7-unop-${suffix}@example.com`;
  const testPassword = 'Phase07!SecurePassword';

  const createdUserIds = [];
  let fleetId = null;
  let routeId = null;
  let scheduleId = null;
  let bookingId = null;

  try {
    const userCfg = loadUserConfig({
      loadEnvFile: false,
      env: { NODE_ENV: 'test', PORT: '3002', DB_HOST, DB_PORT: String(DB_PORT), DB_NAME: 'user_db_test', DB_USER: userCreds.user, DB_PASSWORD: userCreds.password },
      accessJwtKeyRing: accessKeyRing,
      serviceTrustRegistry: trustRegistry
    });
    const userUrl = await boot(createUserApp({ config: userCfg, logger: silentLogger('user-service') }), userCfg, 'user-service');

    const authCfg = loadAuthConfig({
      loadEnvFile: false,
      env: { NODE_ENV: 'test', PORT: '3001', USER_SERVICE_URL: userUrl },
      accessSigningKey: { kid: 'access-k1', privateKeyPem: accessPair.privateKey },
      serviceSigningKey: { kid: 'auth-k1', privateKeyPem: authPair.privateKey }
    });
    const authUrl = await boot(createAuthApp({ config: authCfg, logger: silentLogger('auth-service') }), authCfg, 'auth-service');

    const transportCfg = loadTransportConfig({
      loadEnvFile: false,
      env: {
        NODE_ENV: 'test',
        PORT: '3003',
        USER_SERVICE_URL: userUrl,
        DB_HOST,
        DB_PORT: String(DB_PORT),
        DB_NAME: 'transport_db_test',
        DB_USER: transportCreds.user,
        DB_PASSWORD: transportCreds.password
      },
      accessJwtKeyRing: accessKeyRing,
      serviceTrustRegistry: trustRegistry,
      serviceSigningKey: { kid: 'tr-k1', privateKeyPem: transportPair.privateKey }
    });
    const transportUrl = await boot(createTransportApp({ config: transportCfg, logger: silentLogger('transport-service') }), transportCfg, 'transport-service');

    // Fixed test ports resolve the Booking/Payment/Ticket dependency cycle.
    const payPort = withAggregation ? 48005 : 3105;
    const tktPort = withAggregation ? 48006 : 3106;
    const paymentUrl = `http://127.0.0.1:${payPort}`;
    const ticketUrl = `http://127.0.0.1:${tktPort}`;

    const bookingCfg = loadBookingConfig({
      loadEnvFile: false,
      env: {
        NODE_ENV: 'test',
        PORT: '3004',
        USER_SERVICE_URL: userUrl,
        TRANSPORT_SERVICE_URL: transportUrl,
        PAYMENT_SERVICE_URL: paymentUrl,
        TICKET_SERVICE_URL: ticketUrl,
        PAYMENT_ENABLED: 'true',
        TICKET_ENABLED: 'true',
        DB_HOST,
        DB_PORT: String(DB_PORT),
        DB_NAME: 'booking_db_test',
        DB_USER: bookingCreds.user,
        DB_PASSWORD: bookingCreds.password
      },
      accessJwtKeyRing: accessKeyRing,
      serviceTrustRegistry: trustRegistry,
      serviceSigningKey: { kid: 'bk-k1', privateKeyPem: bookingPair.privateKey }
    });
    const bookingApp = createBookingApp({ config: bookingCfg, logger: silentLogger('booking-service') });
    const bookingUrl = await boot(bookingApp, bookingCfg, 'booking-service');

    const paymentCfg = loadPaymentConfig({
      loadEnvFile: false,
      env: {
        NODE_ENV: 'test',
        PORT: String(payPort),
        USER_SERVICE_URL: userUrl,
        BOOKING_SERVICE_URL: bookingUrl,
        MIDTRANS_SNAP_ORIGIN: liveSandbox ? 'https://app.sandbox.midtrans.com' : midtransOrigin,
        MIDTRANS_API_ORIGIN: liveSandbox ? 'https://api.sandbox.midtrans.com' : midtransOrigin,
        MIDTRANS_NOTIFICATION_URL: liveSandbox ? process.env.MIDTRANS_NOTIFICATION_URL : '',
        MIDTRANS_SERVER_KEY: midtransServerKey,
        MIDTRANS_ENABLED_PAYMENTS: 'bca_va',
        MIDTRANS_SIGNATURE_SECRET_KEY: liveSandbox ? sandboxConfig.MIDTRANS_SIGNATURE_SECRET_KEY : midtransServerKey,
        DB_HOST,
        DB_PORT: String(DB_PORT),
        DB_NAME: 'payment_db_test',
        DB_USER: paymentCreds.user,
        DB_PASSWORD: paymentCreds.password
      },
      accessJwtKeyRing: accessKeyRing,
      serviceTrustRegistry: trustRegistry,
      serviceSigningKey: { kid: 'pm-k1', privateKeyPem: paymentPair.privateKey },
      checkoutKeyRing
    });
    const paymentApp = createPaymentApp({ config: paymentCfg, logger: silentLogger('payment-service') });
    const startedPay = await startServiceServer({ app: paymentApp, config: paymentCfg, logger: silentLogger('payment-service'), installSignalHandlers: false });
    running.push({ app: paymentApp, close: startedPay.shutdown });

    const ticketCfg = loadTicketConfig({
      loadEnvFile: false,
      env: {
        NODE_ENV: 'test',
        PORT: String(tktPort),
        USER_SERVICE_URL: userUrl,
        TRANSPORT_SERVICE_URL: transportUrl,
        BOOKING_SERVICE_URL: bookingUrl,
        CHECKIN_WINDOW_MINUTES: '60',
        DB_HOST,
        DB_PORT: String(DB_PORT),
        DB_NAME: 'ticket_db_test',
        DB_USER: ticketCreds.user,
        DB_PASSWORD: ticketCreds.password
      },
      accessJwtKeyRing: accessKeyRing,
      serviceTrustRegistry: trustRegistry,
      serviceSigningKey: { kid: 'tk-k1', privateKeyPem: ticketPair.privateKey }
    });
    const ticketApp = createTicketApp({ config: ticketCfg, logger: silentLogger('ticket-service') });
    const startedTkt = await startServiceServer({ app: ticketApp, config: ticketCfg, logger: silentLogger('ticket-service'), installSignalHandlers: false });
    running.push({ app: ticketApp, close: startedTkt.shutdown });

    const ticketValCfg = loadTicketValConfig({
      loadEnvFile: false,
      env: {
        NODE_ENV: 'test',
        PORT: '3007',
        USER_SERVICE_URL: userUrl,
        TRANSPORT_SERVICE_URL: transportUrl,
        TICKET_SERVICE_URL: ticketUrl
      },
      accessJwtKeyRing: accessKeyRing,
      serviceSigningKey: { kid: 'tv-k1', privateKeyPem: ticketValPair.privateKey }
    });
    const ticketValUrl = await boot(createTicketValApp({ config: ticketValCfg, logger: silentLogger('ticket-validation-service') }), ticketValCfg, 'ticket-validation-service');

    let aggregationUrl;
    if (withAggregation) {
      const aggregationConfig = require('../../apps/aggregation-service/src/config/env').loadConfig({
        loadEnvFile: false,
        env: { NODE_ENV: 'test', USER_SERVICE_URL: userUrl, TRANSPORT_SERVICE_URL: transportUrl,
          BOOKING_SERVICE_URL: bookingUrl, PAYMENT_SERVICE_URL: paymentUrl, TICKET_SERVICE_URL: ticketUrl },
        accessJwtKeyRing: accessKeyRing, serviceSigningKey: { kid: 'ag-k1', privateKeyPem: aggPair.privateKey }
      });
      const aggregationApp = require('../../apps/aggregation-service/src/app').createApp({ config: aggregationConfig, logger: silentLogger('aggregation-service') });
      aggregationUrl = await boot(aggregationApp, aggregationConfig, 'aggregation-service');
    }

    const gatewayCfg = loadGatewayConfig({
      loadEnvFile: false,
      env: {
        NODE_ENV: 'test',
        PORT: '3000',
        GATEWAY_ENABLED_OWNERS: 'auth-service,user-service,transport-service,booking-service,payment-service,ticket-service,ticket-validation-service' + (withAggregation ? ',aggregation-service' : ''),
        AGGREGATION_SERVICE_URL: aggregationUrl || 'http://127.0.0.1:3008',
        AUTH_SERVICE_URL: authUrl,
        USER_SERVICE_URL: userUrl,
        TRANSPORT_SERVICE_URL: transportUrl,
        BOOKING_SERVICE_URL: bookingUrl,
        PAYMENT_SERVICE_URL: paymentUrl,
        TICKET_SERVICE_URL: ticketUrl,
        TICKET_VALIDATION_SERVICE_URL: ticketValUrl
      },
      accessJwtKeyRing: accessKeyRing
    });
    const gatewayUrl = await boot(createGatewayApp({ config: gatewayCfg, logger: silentLogger('api-gateway') }), gatewayCfg, 'api-gateway');

    if (liveSandbox) {
      assert.ok(process.env.MIDTRANS_NOTIFICATION_URL, 'A temporary HTTPS webhook URL is required');
      const relay = createWebhookRelay({ gatewayOrigin: gatewayUrl });
      await new Promise((resolve, reject) => {
        relay.once('error', reject);
        relay.listen(3999, '127.0.0.1', resolve);
      });
      running.push({ close: () => new Promise((resolve) => relay.close(resolve)) });
    }

    // Verify readiness of both new Phase 07 services
    assert.equal((await rawHttpRequest(ticketUrl, { path: '/health/ready' })).status, 200);
    assert.equal((await rawHttpRequest(ticketValUrl, { path: '/health/ready' })).status, 200);

    // Seed users directly in user_db_test
    userDbConn = await openDedicatedConnection({ host: DB_HOST, port: DB_PORT, database: 'user_db_test', ...getOwnerCredentials('user', 'test', 'migrator') });
    transportDbConn = await openDedicatedConnection({ host: DB_HOST, port: DB_PORT, database: 'transport_db_test', ...getOwnerCredentials('transport', 'test', 'migrator') });
    bookingDbConn = await openDedicatedConnection({ host: DB_HOST, port: DB_PORT, database: 'booking_db_test', ...getOwnerCredentials('booking', 'test', 'migrator') });
    paymentDbConn = await openDedicatedConnection({ host: DB_HOST, port: DB_PORT, database: 'payment_db_test', ...getOwnerCredentials('payment', 'test', 'migrator') });
    ticketDbConn = await openDedicatedConnection({ host: DB_HOST, port: DB_PORT, database: 'ticket_db_test', ...getOwnerCredentials('ticket', 'test', 'migrator') });

    const adminId = await seedUser(userDbConn, { email: adminEmail, password: testPassword, role: 'ADMIN', fullName: 'Admin P7', phone: '08111111111' });
    const customerId = await seedUser(userDbConn, { email: customerEmail, password: testPassword, role: 'CUSTOMER', fullName: 'Customer P7', phone: '08222222222' });
    const otherCustId = await seedUser(userDbConn, { email: otherCustomerEmail, password: testPassword, role: 'CUSTOMER', fullName: 'Other Cust P7', phone: '08333333333' });
    const operatorId = await seedUser(userDbConn, { email: operatorEmail, password: testPassword, role: 'OPERATOR', fullName: 'Assigned Op P7', phone: '08444444444' });
    const unassignedOpId = await seedUser(userDbConn, { email: unassignedOpEmail, password: testPassword, role: 'OPERATOR', fullName: 'Unassigned Op P7', phone: '08555555555' });
    createdUserIds.push(adminId, customerId, otherCustId, operatorId, unassignedOpId);

    const login = async (email) => {
      const res = await rawHttpRequest(gatewayUrl, {
        method: 'POST',
        path: '/api/v1/auth/login',
        body: { email, password: testPassword }
      });
      assert.equal(res.status, 200, `login failed for ${email}: ${res.text}`);
      return res.json.data.access_token;
    };

    const adminToken = await login(adminEmail);
    const customerToken = await login(customerEmail);
    const otherCustToken = await login(otherCustomerEmail);
    const operatorToken = await login(operatorEmail);
    const unassignedOpToken = await login(unassignedOpEmail);

    // 1. Admin creates fleet, route, schedule (departs in 30 mins -> inside 60-min check-in window!), publishes, and assigns operator
    const fleetRes = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/admin/fleets',
      headers: { authorization: `Bearer ${adminToken}` },
      body: {
        fleet_code: `P7-${suffix.toUpperCase()}`,
        name: 'Executive Bus P7',
        vehicle_type: 'BUS',
        capacity: 4,
        seats: ['1A', '1B', '2A', '2B'].map((seat_label, i) => ({ seat_label, sort_order: i + 1 }))
      }
    });
    assert.equal(fleetRes.status, 201, fleetRes.text);
    fleetId = fleetRes.json.data.id;

    const routeRes = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/admin/routes',
      headers: { authorization: `Bearer ${adminToken}` },
      body: {
        route_code: `P7-${suffix.toUpperCase()}`,
        origin_city: 'Jakarta',
        destination_city: 'Bandung',
        boarding_point: 'Pool Slipi',
        dropping_point: 'Pool Pasteur'
      }
    });
    assert.equal(routeRes.status, 201, routeRes.text);
    routeId = routeRes.json.data.id;

    const departureAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const arrivalAt = new Date(Date.now() + 210 * 60 * 1000).toISOString();
    const schedRes = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/admin/schedules',
      headers: { authorization: `Bearer ${adminToken}` },
      body: {
        route_id: routeId,
        fleet_id: fleetId,
        departure_at: departureAt,
        arrival_at: arrivalAt,
        unit_price: 150000
      }
    });
    assert.equal(schedRes.status, 201, schedRes.text);
    scheduleId = schedRes.json.data.schedule_id;

    const pubRes = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: `/api/v1/admin/schedules/${scheduleId}/publish`,
      headers: { authorization: `Bearer ${adminToken}` },
      body: {}
    });
    assert.equal(pubRes.status, 200, pubRes.text);

    const assignRes = await rawHttpRequest(gatewayUrl, {
      method: 'PUT',
      path: `/api/v1/admin/schedules/${scheduleId}/operators/${operatorId}`,
      headers: { authorization: `Bearer ${adminToken}` },
      body: {}
    });
    assert.equal(assignRes.status, 200, assignRes.text);

    // Fetch seat IDs for booking
    const [seatRows] = await transportDbConn.execute(
      'SELECT id, seat_label FROM schedule_seats WHERE schedule_id = ? ORDER BY seat_label ASC',
      [scheduleId]
    );
    assert.equal(seatRows.length, 4);

    // 2. Customer creates 2-seat booking -> initiates payment -> settles via Midtrans webhook
    const bkRes = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/bookings',
      headers: {
        authorization: `Bearer ${customerToken}`,
        'idempotency-key': crypto.randomUUID()
      },
      body: {
        schedule_id: scheduleId,
        contact: { name: 'Customer P7', email: customerEmail, phone: '08222222222' },
        items: [
          { schedule_seat_id: seatRows[0].id, seat_label: seatRows[0].seat_label, passenger_name: 'Alice Passenger' },
          { schedule_seat_id: seatRows[1].id, seat_label: seatRows[1].seat_label, passenger_name: 'Bob Passenger' }
        ]
      }
    });
    assert.equal(bkRes.status, 201, bkRes.text);
    bookingId = bkRes.json.data.id;

    const payInitRes = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: `/api/v1/bookings/${bookingId}/payment`,
      headers: {
        authorization: `Bearer ${customerToken}`,
        'idempotency-key': crypto.randomUUID()
      },
      body: {}
    });
    assert.equal(payInitRes.status, 201, payInitRes.text);
    const [[attempt]] = await paymentDbConn.execute('SELECT provider_order_id FROM payment_attempts WHERE booking_id = ?', [bookingId]);
    const providerOrderId = attempt.provider_order_id;

    if (liveSandbox) {
      const checkoutUrl = payInitRes.json.data.checkout.redirect_url;
      fs.writeFileSync('secrets/live-sandbox-session.json', JSON.stringify({ booking_id: bookingId, order_id: providerOrderId, checkout_url: checkoutUrl }));
      fs.writeFileSync('secrets/live-sandbox-checkout.html', '<meta http-equiv="refresh" content="0;url=' + checkoutUrl + '">');
      process.stdout.write('LIVE_SANDBOX_CHECKOUT_READY: open secrets/live-sandbox-checkout.html and use the official bank simulator.\n');
      const deadline = Date.now() + 8 * 60 * 1000;
      let issued = false;
      while (Date.now() < deadline) {
        await paymentApp.locals.recoveryWorker.runPollOnce();
        await bookingApp.locals.recoveryWorker.runPollOnce();
        const [[current]] = await bookingDbConn.execute('SELECT status, issuance_status FROM bookings WHERE id = ?', [bookingId]);
        if (current.status === 'CONFIRMED' && current.issuance_status === 'ISSUED') {
          issued = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
      assert.equal(issued, true, 'Live webhook did not produce CONFIRMED/ISSUED before timeout');
      const [[webhooks]] = await paymentDbConn.execute("SELECT COUNT(*) AS count FROM provider_observations WHERE provider_order_id = ? AND source = 'WEBHOOK' AND verification_result = 'VERIFIED'", [providerOrderId]);
      assert.ok(Number(webhooks.count) > 0, 'A real verified webhook is required');
    } else {
      midtransStub.setOrderStatus(providerOrderId, {
        transaction_status: 'settlement',
        status_code: '200',
        fraud_status: 'accept',
        settlement_time: bkRes.json.data.held_at
      });
      const whRes = await rawHttpRequest(gatewayUrl, {
        method: 'POST',
        path: '/api/v1/webhooks/midtrans',
        body: buildWebhookPayload({
          orderId: providerOrderId,
          grossAmount: '300000.00',
          serverKey: midtransServerKey
        })
      });
      assert.equal(whRes.status, 200, whRes.text);

    }

    // Drive payment delivery worker + booking fulfillment worker (FINALIZE -> ISSUE_TICKETS)
    await paymentApp.locals.recoveryWorker.runPollOnce();
    await bookingApp.locals.recoveryWorker.runPollOnce();
    await bookingApp.locals.recoveryWorker.runPollOnce();

    // Verify booking is CONFIRMED & issuance_status === 'ISSUED'
    const bkStatusRes = await rawHttpRequest(gatewayUrl, {
      path: `/api/v1/bookings/${bookingId}/status`,
      headers: { authorization: `Bearer ${customerToken}` }
    });
    assert.equal(bkStatusRes.status, 200, bkStatusRes.text);
    assert.equal(bkStatusRes.json.data.status, 'CONFIRMED');
    assert.equal(bkStatusRes.json.data.issuance_status, 'ISSUED');

    // Replayed issuance must return the same receipt without creating another batch.
    const [[issuance]] = await ticketDbConn.execute('SELECT id FROM issuance_operations WHERE booking_id = ?', [bookingId]);
    const replayIssue = await signedInternalRequest(ticketUrl, {
      caller: 'booking-service', callerKey: bookingPair.privateKey, callerKid: 'bk-k1',
      audience: 'ticket-service', scope: 'INT-26', method: 'POST', path: '/internal/v1/issuances',
      body: { schema_version: 1, operation_id: issuance.id, booking_id: bookingId }
    });
    assert.equal(replayIssue.status, 200, replayIssue.text);
    const [[ticketCount]] = await ticketDbConn.execute('SELECT COUNT(*) AS count FROM tickets WHERE booking_id = ?', [bookingId]);
    assert.equal(Number(ticketCount.count), 2);
    const replayReceipt = await signedInternalRequest(ticketUrl, {
      caller: 'booking-service', callerKey: bookingPair.privateKey, callerKid: 'bk-k1',
      audience: 'ticket-service', scope: 'INT-27', path: `/internal/v1/issuances/${issuance.id}?booking_id=${bookingId}`
    });
    assert.equal(replayReceipt.status, 200, replayReceipt.text);
    assert.deepEqual(replayReceipt.json.data, replayIssue.json.data);

    // 3. Customer reads tickets via PUB-39 (no QR) and PUB-40 (with canonical QR)
    const listRes = await rawHttpRequest(gatewayUrl, {
      path: `/api/v1/bookings/${bookingId}/tickets`,
      headers: { authorization: `Bearer ${customerToken}` }
    });
    assert.equal(listRes.status, 200, listRes.text);
    assert.equal(listRes.json.data.issuance_status, 'ISSUED');
    assert.equal(listRes.json.data.tickets.length, 2);
    for (const t of listRes.json.data.tickets) {
      assert.equal(t.qr_code, undefined, 'PUB-39 must not expose qr_code');
      assert.equal(t.status, 'ISSUED');
    }

    // Foreign customer gets uniform 404 on PUB-39 and PUB-40
    const foreignList = await rawHttpRequest(gatewayUrl, {
      path: `/api/v1/bookings/${bookingId}/tickets`,
      headers: { authorization: `Bearer ${otherCustToken}` }
    });
    assert.equal(foreignList.status, 404);

    const ticket1Id = listRes.json.data.tickets[0].id;
    const foreignDetail = await rawHttpRequest(gatewayUrl, {
      path: `/api/v1/tickets/${ticket1Id}`,
      headers: { authorization: `Bearer ${otherCustToken}` }
    });
    assert.equal(foreignDetail.status, 404);

    const detailRes = await rawHttpRequest(gatewayUrl, {
      path: `/api/v1/tickets/${ticket1Id}`,
      headers: { authorization: `Bearer ${customerToken}` }
    });
    assert.equal(detailRes.status, 200, detailRes.text);
    const ticket1 = detailRes.json.data;
    assert.equal(ticket1.qr_code.length, 43);
    assert.equal(ticket1.trip_snapshot.origin_city, 'Jakarta');
    assert.equal(ticket1.trip_snapshot.destination_city, 'Bandung');

    // 4. Unassigned operator is rejected with 403 on PUB-41 and PUB-42
    const unopVal = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/operator/tickets/validate',
      headers: { authorization: `Bearer ${unassignedOpToken}` },
      body: { schedule_id: scheduleId, qr_code: ticket1.qr_code }
    });
    assert.equal(unopVal.status, 403, unopVal.text);

    const unopCheckin = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/operator/tickets/check-in',
      headers: { authorization: `Bearer ${unassignedOpToken}`, 'idempotency-key': crypto.randomUUID() },
      body: { schedule_id: scheduleId, qr_code: ticket1.qr_code }
    });
    assert.equal(unopCheckin.status, 403, unopCheckin.text);

    // 5. Assigned operator validates ticket (PUB-41, read-only)
    const valRes = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/operator/tickets/validate',
      headers: { authorization: `Bearer ${operatorToken}` },
      body: { schedule_id: scheduleId, qr_code: ticket1.qr_code }
    });
    assert.equal(valRes.status, 200, valRes.text);
    assert.equal(valRes.json.data.valid, true);
    assert.equal(valRes.json.data.reason_code, null);
    assert.equal(valRes.json.data.ticket.status, 'ISSUED');

    // Invalid QR returns valid:false, reason_code:TICKET_INVALID
    const invalidVal = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/operator/tickets/validate',
      headers: { authorization: `Bearer ${operatorToken}` },
      body: { schedule_id: scheduleId, qr_code: 'invalid-qr-payload' }
    });
    assert.equal(invalidVal.status, 200);
    assert.equal(invalidVal.json.data.valid, false);
    assert.equal(invalidVal.json.data.reason_code, 'TICKET_INVALID');

    // 6. Concurrent dual check-in (PUB-42) with 2 distinct idempotency keys -> EXACTLY 1x 200 & 1x 409 TICKET_ALREADY_USED
    const opKeyA = crypto.randomUUID();
    const opKeyB = crypto.randomUUID();
    const [raceA, raceB] = await Promise.all([
      rawHttpRequest(gatewayUrl, {
        method: 'POST',
        path: '/api/v1/operator/tickets/check-in',
        headers: { authorization: `Bearer ${operatorToken}`, 'idempotency-key': opKeyA },
        body: { schedule_id: scheduleId, qr_code: ticket1.qr_code }
      }),
      rawHttpRequest(gatewayUrl, {
        method: 'POST',
        path: '/api/v1/operator/tickets/check-in',
        headers: { authorization: `Bearer ${operatorToken}`, 'idempotency-key': opKeyB },
        body: { schedule_id: scheduleId, qr_code: ticket1.qr_code }
      })
    ]);
    const winner = raceA.status === 200 ? { res: raceA, key: opKeyA } : { res: raceB, key: opKeyB };
    const loser = raceA.status === 200 ? { res: raceB, key: opKeyB } : { res: raceA, key: opKeyA };
    assert.equal(winner.res.status, 200, `expected 1 winner: A=${raceA.status} B=${raceB.status}`);
    assert.equal(winner.res.json.data.status, 'USED');
    assert.equal(loser.res.status, 409, `expected 1 loser 409: A=${raceA.status} B=${raceB.status}`);
    assert.equal(loser.res.json.error.code, 'TICKET_ALREADY_USED');

    // 7. Same-key replay of winning check-in returns identical 200 CheckinReceipt
    const replayRes = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/operator/tickets/check-in',
      headers: { authorization: `Bearer ${operatorToken}`, 'idempotency-key': winner.key },
      body: { schedule_id: scheduleId, qr_code: ticket1.qr_code }
    });
    assert.equal(replayRes.status, 200, replayRes.text);
    assert.deepEqual(replayRes.json.data, winner.res.json.data);

    // 8. PUB-41 validate after check-in reports TICKET_ALREADY_USED
    const afterVal = await rawHttpRequest(gatewayUrl, {
      method: 'POST',
      path: '/api/v1/operator/tickets/validate',
      headers: { authorization: `Bearer ${operatorToken}` },
      body: { schedule_id: scheduleId, qr_code: ticket1.qr_code }
    });
    assert.equal(afterVal.status, 200);
    assert.equal(afterVal.json.data.valid, false);
    assert.equal(afterVal.json.data.reason_code, 'TICKET_ALREADY_USED');

    // 9. Verify internal contracts INT-30 (projection), INT-31 (manifest, no QR), INT-32 (metrics)
    const custClaims = verifyAccessJwt(customerToken, { keyRing: accessKeyRing });
    const opClaims = verifyAccessJwt(operatorToken, { keyRing: accessKeyRing });
    const adminClaims = verifyAccessJwt(adminToken, { keyRing: accessKeyRing });

    const projRes = await signedInternalRequest(ticketUrl, {
      caller: 'aggregation-service',
      callerKey: aggPair.privateKey,
      callerKid: 'ag-k1',
      audience: 'ticket-service',
      scope: 'INT-30',
      path: `/internal/v1/bookings/${bookingId}/projection`,
      accessToken: customerToken,
      actorClaims: custClaims
    });
    assert.equal(projRes.status, 200, projRes.text);
    assert.equal(projRes.json.data.tickets.length, 2);

    const manifestRes = await signedInternalRequest(ticketUrl, {
      caller: 'aggregation-service',
      callerKey: aggPair.privateKey,
      callerKid: 'ag-k1',
      audience: 'ticket-service',
      scope: 'INT-31',
      path: `/internal/v1/schedules/${scheduleId}/manifest?page=1&limit=10`,
      accessToken: operatorToken,
      actorClaims: opClaims
    });
    assert.equal(manifestRes.status, 200, manifestRes.text);
    assert.equal(manifestRes.json.data.length, 2);
    assert.equal(manifestRes.json.data[0].qr_code, undefined);

    const startUtc = new Date(Date.now() - 3600_000).toISOString();
    const endUtc = new Date(Date.now() + 3600_000).toISOString();
    const metricsRes = await signedInternalRequest(ticketUrl, {
      caller: 'aggregation-service',
      callerKey: aggPair.privateKey,
      callerKid: 'ag-k1',
      audience: 'ticket-service',
      scope: 'INT-32',
      path: `/internal/v1/metrics?start_utc=${encodeURIComponent(startUtc)}&end_utc=${encodeURIComponent(endUtc)}`,
      accessToken: adminToken,
      actorClaims: adminClaims
    });
    assert.equal(metricsRes.status, 200, metricsRes.text);
    assert.ok(metricsRes.json.data.tickets_issued >= 2);
    assert.ok(metricsRes.json.data.checkins >= 1);
    if (withAggregation) {
      await require('./helpers/phase08-assertions').verifyAggregation({
        gatewayUrl, rawHttpRequest, adminToken, customerToken, otherCustToken, operatorToken,
        unassignedOpToken, bookingId, scheduleId, departureAt, bookingDbConn, transportDbConn,
        paymentDbConn, ticketDbConn, transportUrl, signedInternalRequest, aggPair, adminClaims,
        liveSandbox
      });
    }

    if (liveSandbox) {
      fs.writeFileSync('secrets/live-sandbox-evidence.json', JSON.stringify({
        verified_at: new Date().toISOString(), booking_id: bookingId, order_id: providerOrderId,
        provider: 'MIDTRANS_SANDBOX', webhook_verified: true, booking_status: 'CONFIRMED',
        issuance_status: 'ISSUED', ticket_count: 2, concurrent_checkin_winners: 1,
        issuance_replay: 'PASS', ownership: 'PASS', manifest: 'PASS', metrics: 'PASS',
        aggregation_read_suite: withAggregation ? 'PASS' : 'NOT_RUN'
      }, null, 2));
    }

  } finally {
    try {
      // Cleanup test rows across all 5 *_test schemas
      if (ticketDbConn && bookingId) {
        await ticketDbConn.execute('DELETE FROM checkins WHERE schedule_id = ?', [scheduleId]);
        await ticketDbConn.execute('DELETE FROM tickets WHERE booking_id = ?', [bookingId]);
        await ticketDbConn.execute('DELETE FROM issuance_operations WHERE booking_id = ?', [bookingId]);
      }
      if (paymentDbConn && bookingId) {
        await paymentDbConn.execute('DELETE FROM recovery_jobs WHERE resource_id = ?', [bookingId]);
        await paymentDbConn.execute('DELETE FROM payment_cases WHERE booking_id = ?', [bookingId]);
        await paymentDbConn.execute('DELETE FROM provider_observations WHERE payment_id IN (SELECT id FROM payment_attempts WHERE booking_id = ?)', [bookingId]);
        await paymentDbConn.execute('DELETE FROM payment_attempts WHERE booking_id = ?', [bookingId]);
        await paymentDbConn.execute('DELETE FROM payment_fences WHERE booking_id = ?', [bookingId]);
        await bookingDbConn.execute('DELETE FROM payment_inbox WHERE booking_id = ? OR claimed_booking_id = ?', [bookingId, bookingId]);
        await bookingDbConn.execute('DELETE FROM recovery_jobs WHERE resource_id = ?', [bookingId]);
        await bookingDbConn.execute('DELETE FROM booking_events WHERE booking_id = ?', [bookingId]);
        await bookingDbConn.execute('DELETE FROM booking_operations WHERE booking_id = ?', [bookingId]);
        await bookingDbConn.execute('DELETE FROM booking_items WHERE booking_id = ?', [bookingId]);
        await bookingDbConn.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);
      }
      if (transportDbConn && scheduleId) {
        await transportDbConn.execute('DELETE FROM seat_operations WHERE schedule_id = ?', [scheduleId]);
        await transportDbConn.execute('DELETE FROM reservation_items WHERE schedule_id = ?', [scheduleId]);
        await transportDbConn.execute("UPDATE schedule_seats SET status = 'AVAILABLE', reservation_id = NULL, booking_id = NULL, expires_at = NULL, sold_at = NULL WHERE schedule_id = ?", [scheduleId]);
        await transportDbConn.execute('DELETE FROM reservations WHERE schedule_id = ?', [scheduleId]);
        await transportDbConn.execute('DELETE FROM schedule_seats WHERE schedule_id = ?', [scheduleId]);
        await transportDbConn.execute('DELETE FROM operator_assignments WHERE schedule_id = ?', [scheduleId]);
        await transportDbConn.execute('DELETE FROM schedules WHERE id = ?', [scheduleId]);
      }
      if (transportDbConn && routeId) {
        await transportDbConn.execute('DELETE FROM routes WHERE id = ?', [routeId]);
      }
      if (transportDbConn && fleetId) {
        await transportDbConn.execute('DELETE FROM fleet_seats WHERE fleet_id = ?', [fleetId]);
        await transportDbConn.execute('DELETE FROM fleets WHERE id = ?', [fleetId]);
      }
      for (const id of [scheduleId, routeId, fleetId].filter(Boolean)) {
        await transportDbConn.execute('DELETE FROM audit_events WHERE resource_id = ?', [id]);
      }
      if (userDbConn && createdUserIds.length > 0) {
        const placeholders = createdUserIds.map(() => '?').join(', ');
        await userDbConn.execute(`DELETE FROM audit_events WHERE resource_id IN (${placeholders}) OR actor_user_id IN (${placeholders})`, [...createdUserIds, ...createdUserIds]);
        await userDbConn.execute(`DELETE FROM account_operations WHERE user_id IN (${placeholders})`, createdUserIds);
        await userDbConn.execute(`DELETE FROM users WHERE id IN (${placeholders})`, createdUserIds);
      }

    } finally {
      for (const conn of [ticketDbConn, paymentDbConn, bookingDbConn, transportDbConn, userDbConn]) {
        if (conn) {
          await conn.end();
        }
      }
      for (const item of running.reverse()) {
        await item.close();
        if (item.app && typeof item.app.closeResources === 'function') {
          await item.app.closeResources();
        }
      }
      await midtransStub.close();
    }
  }
});
