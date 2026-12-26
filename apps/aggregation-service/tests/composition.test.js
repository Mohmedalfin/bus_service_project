const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const { createPublicKeyRing, signAccessJwt, createLogger } = require('@travel-booking/shared-utils');
const { loadConfig } = require('../src/config/env');
const { createApp } = require('../src/app');
const { dateRange, validateQuery } = require('../src/validators/query.validator');
const { upstreamError } = require('../src/clients/owner.client');
const { BOOKING_STATUSES } = require('../src/validators/query.validator');

const keys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const ids = Array.from({ length: 9 }, () => crypto.randomUUID());
const [customerId, adminId, operatorId, bookingId, scheduleId, routeId, fleetId, reservationId, itemId] = ids;
const now = '2026-12-20T01:00:00.000Z';
const trip = { schedule_id: scheduleId, route_id: routeId, fleet_id: fleetId, origin_city: 'Jakarta', destination_city: 'Bandung',
  boarding_point: 'Pool A', dropping_point: 'Pool B', fleet_code: 'BUS-1', fleet_name: 'Bus', vehicle_type: 'BUS',
  departure_at: '2026-12-20T02:00:00.000Z', arrival_at: '2026-12-20T05:00:00.000Z', unit_price: 100000, currency: 'IDR', capacity: 1, available_seats: 0, bookable: false, status: 'PUBLISHED' };
const booking = { id: bookingId, customer_id: customerId, schedule_id: scheduleId, status: 'CONFIRMED', issuance_status: 'PENDING', seat_count: 1,
  unit_price: 100000, total_amount: 100000, currency: 'IDR', held_at: now, expires_at: now, confirmed_at: now, close_reason: null, exception_reason: null, created_at: now, updated_at: now,
  trip_snapshot: { ...trip, schema_version: 1, reservation_id: reservationId, held_at: now, expires_at: now, seats: [{ schedule_seat_id: itemId, seat_label: '1A' }] },
  items: [{ id: itemId, schedule_seat_id: itemId, seat_label: '1A', passenger_name: 'Synthetic Passenger' }], contact: { name: 'Demo', email: 'demo@example.test', phone: '+62810000001' } };
const envelope = (data, extra = {}) => ({ data, meta: { as_of: now, ...extra } });
function token(role, sub) { return signAccessJwt({ sub, role, kid: 'access-k1', privateKeyPem: keys.privateKey }); }

async function fixture(t) {
  const calls = [];
  const overrides = {};
  const client = { async read(operation, input) {
    calls.push(operation);
    if (overrides[operation]) { return overrides[operation](input); }
    if (operation === 'identity') { return envelope({ id: input.actor.id, role: input.actor.role, status: 'ACTIVE', checked_at: now }); }
    if (operation === 'booking') { return envelope(booking); }
    if (operation === 'payment') { return envelope({ payment: null, checkout_token: 'must-strip' }); }
    if (operation === 'ticket') { return envelope({ booking_id: bookingId, tickets: [] }); }
    if (operation === 'trip') { return envelope(trip); }
    if (operation === 'assignment') { return envelope({ schedule_id: scheduleId, operator_id: operatorId, assigned: true, checked_at: now }); }
    if (operation === 'manifest') { return envelope([], { pagination: { page: 1, limit: 20, has_more: false } }); }
    if (operation === 'history') {
      return envelope(Array.from({ length: input.query.limit }, () => ({ ...booking, origin_city: 'Jakarta', destination_city: 'Bandung', departure_at: trip.departure_at })),
        { pagination: { page: input.query.page, limit: input.query.limit, has_more: true } });
    }
    if (operation === 'search') { return envelope([{ ...trip, qr_code: 'must-strip' }], { pagination: { page: input.query.page, limit: input.query.limit, has_more: false } }); }
    const base = { start_utc: input.query.start_utc, end_utc: input.query.end_utc };
    if (operation === 'bookingMetrics') { return envelope({ ...base, total_bookings: 0, booking_confirmed: 0, ...Object.fromEntries(BOOKING_STATUSES.map((s) => [`${s.toLowerCase()}_bookings`, 0])) }); }
    if (operation === 'transportMetrics') { return envelope({ ...base, total_schedules: 0, cancelled_schedules: 0, seats_sold: 0 }); }
    if (operation === 'paymentMetrics') { return envelope({ ...base, verified_success_amount: 0, success_without_paid_at_count: 0, total_cases: 0, open_cases: 0 }); }
    if (operation === 'ticketMetrics') { return envelope({ ...base, tickets_issued: 0, checkins: 0 }); }
    throw new Error(`Unexpected fixture operation ${operation}`);
  } };
  const config = loadConfig({ loadEnvFile: false, env: { NODE_ENV: 'test' }, accessJwtKeyRing: createPublicKeyRing({ 'access-k1': keys.publicKey }), serviceSigningKey: { kid: 'agg-k1', privateKeyPem: keys.privateKey } });
  const app = createApp({ config, client, logger: createLogger({ serviceName: 'aggregation-service', level: 'silent' }) });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { await app.closeResources(); await new Promise((resolve) => server.close(resolve)); });
  async function get(path, role = 'CUSTOMER', sub = customerId) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1${path}`, { headers: role ? { authorization: `Bearer ${token(role, sub)}` } : {} });
    return { status: response.status, body: await response.json(), headers: response.headers };
  }
  return { get, calls, overrides };
}

test('AGG-T06/07/08/09/10/41: real-calendar WIB ranges, query scalars and bounded pagination', () => {
  assert.deepEqual(dateRange({ from: '2026-12-20', to: '2026-12-21' }), { from: '2026-12-20', to: '2026-12-21', timezone: 'Asia/Jakarta', start_utc: '2026-12-19T17:00:00.000Z', end_utc: '2026-12-20T17:00:00.000Z' });
  for (const q of [{ page: ['1', '2'] }, { limit: '101' }, { page: '10001' }, { customer_id: customerId }, { from: '2026-02-30', to: '2026-03-01' }, { from: '2026-01-01' }, { from: '2026-01-01', to: '2028-01-01' }]) {
    assert.throws(() => validateQuery(q, 'history'), { code: 'INVALID_QUERY' });
  }
  assert.equal(validateQuery({ page: '10000', limit: '100' }, 'history').page, 10000);
});

test('AGG-T04/12/16/18/47: guest facade strips extras, preserves sold-out and rejects malformed DTO', async (t) => {
  const f = await fixture(t);
  const path = '/trips?origin_city=Jakarta&destination_city=Bandung&date=2026-12-20';
  const result = await f.get(path, null);
  assert.equal(result.status, 200); assert.equal(result.body.data[0].bookable, false); assert.equal(result.body.data[0].qr_code, undefined);
  f.overrides.search = () => envelope([], { pagination: { page: 1, limit: 20, has_more: false } });
  assert.deepEqual((await f.get(path, null)).body.data, []);
  f.overrides.search = () => envelope([{ ...trip, unit_price: '100000' }]);
  assert.equal((await f.get(path, null)).status, 502);
});

test('AGG-T19/20/21/24: history uses one page projection; forbidden roles never reach owner', async (t) => {
  const f = await fixture(t);
  const result = await f.get('/bookings?limit=100');
  assert.equal(result.status, 200); assert.equal(result.body.data.length, 100); assert.equal(result.body.meta.has_more, true);
  assert.deepEqual(f.calls, ['identity', 'history']); assert.equal(result.body.data[0].contact, undefined); assert.equal(result.body.data[0].customer_id, undefined);
  f.calls.length = 0;
  assert.equal((await f.get('/admin/bookings')).status, 403); assert.equal(f.calls.length, 0);
  assert.equal((await f.get(`/bookings?customer_id=${adminId}`)).status, 400);
});

test('history: WIB calendar dates reach Booking as UTC instants, and are omitted when absent', async (t) => {
  const f = await fixture(t);
  const seen = [];
  f.overrides.history = ({ query }) => { seen.push(query); return envelope([], { pagination: { page: query.page, limit: query.limit, has_more: false } }); };
  assert.equal((await f.get('/admin/bookings?from=2026-12-26&to=2026-12-27&status=CONFIRMED', 'ADMIN', adminId)).status, 200);
  assert.equal((await f.get('/bookings?from=2026-12-26&to=2026-12-27')).status, 200);
  assert.equal((await f.get('/bookings')).status, 200);
  const range = { from: '2026-12-25T17:00:00.000Z', to: '2026-12-26T17:00:00.000Z' };
  assert.deepEqual(seen, [{ page: 1, limit: 20, status: 'CONFIRMED', ...range }, { page: 1, limit: 20, ...range }, { page: 1, limit: 20 }]);
  assert.equal((await f.get('/bookings?from=2026-12-26')).status, 400);
});

test('AGG-T25/26/27/28/29/30/31/32/33/47: ownership-first composition and critical/optional failures', async (t) => {
  const f = await fixture(t);
  const path = `/bookings/${bookingId}`;
  let result = await f.get(path);
  assert.equal(result.status, 200); assert.equal(result.body.data.payment, null); assert.deepEqual(result.body.data.tickets, []);
  assert.equal(result.body.data.booking.customer_id, undefined); assert.equal(result.headers.get('cache-control'), 'no-store');
  f.calls.length = 0;
  assert.equal((await f.get(path, 'CUSTOMER', adminId)).status, 404); assert.deepEqual(f.calls, ['identity', 'booking']);
  result = await f.get(path, 'ADMIN', adminId); assert.equal(result.status, 200); assert.equal(result.body.data.booking.contact, undefined);
  f.overrides.trip = () => { throw upstreamError('UPSTREAM_TIMEOUT', 504); };
  result = await f.get(path); assert.equal(result.status, 200); assert.equal(result.body.data.live_trip, null); assert.equal(result.body.meta.sources.transport.status, 'UNAVAILABLE');
  for (const operation of ['payment', 'ticket']) {
    f.overrides[operation] = () => { throw upstreamError('UPSTREAM_UNAVAILABLE', 503); };
    assert.equal((await f.get(path)).status, 503); delete f.overrides[operation];
  }
  f.overrides.payment = () => envelope({ payment: { booking_id: adminId } });
  assert.equal((await f.get(path)).status, 502);
  f.overrides.payment = () => { throw upstreamError('FORBIDDEN', 403); };
  assert.equal((await f.get(path)).status, 403);
});

test('AGG-T34/35/36/37/38/39: complete zero dashboard, source-level nulls, fail-closed authorization', async (t) => {
  const f = await fixture(t);
  const path = '/admin/dashboard?from=2026-12-20&to=2026-12-21';
  let result = await f.get(path, 'ADMIN', adminId);
  assert.equal(result.status, 200); assert.equal(result.body.data.partial, false); assert.equal(result.body.data.metrics.payment_gross_idr, 0);
  f.overrides.paymentMetrics = () => { throw upstreamError('UPSTREAM_TIMEOUT', 504); };
  result = await f.get(path, 'ADMIN', adminId); assert.equal(result.body.data.partial, true);
  for (const k of ['payment_gross_idr', 'payment_success_time_unknown', 'payment_cases_new', 'payment_cases_open']) { assert.equal(result.body.data.metrics[k], null); }
  f.overrides.bookingMetrics = () => envelope({ broken: true });
  result = await f.get(path, 'ADMIN', adminId); assert.equal(result.body.data.metrics.booking_status_breakdown, null);
  f.overrides.transportMetrics = f.overrides.paymentMetrics; f.overrides.ticketMetrics = f.overrides.paymentMetrics;
  assert.equal((await f.get(path, 'ADMIN', adminId)).status, 504);
  f.overrides.ticketMetrics = () => { throw upstreamError('FORBIDDEN', 403); };
  assert.equal((await f.get(path, 'ADMIN', adminId)).status, 403);
  f.calls.length = 0; f.overrides.identity = f.overrides.paymentMetrics;
  assert.equal((await f.get(path, 'ADMIN', adminId)).status, 504); assert.deepEqual(f.calls, ['identity']);
});

test('AGG-T42/43/44/45/46/48: manifest checks active assigned operator before Ticket', async (t) => {
  const f = await fixture(t);
  const path = `/operator/schedules/${scheduleId}/manifest`;
  const result = await f.get(path, 'OPERATOR', operatorId);
  assert.equal(result.status, 200); assert.equal(result.body.meta.coverage, 'ISSUED_TICKETS');
  assert.deepEqual(f.calls, ['identity', 'assignment', 'manifest']); f.calls.length = 0;
  assert.equal((await f.get(path, 'ADMIN', adminId)).status, 403); assert.equal(f.calls.length, 0);
  f.overrides.assignment = () => envelope({ schedule_id: scheduleId, operator_id: operatorId, assigned: false, checked_at: now });
  assert.equal((await f.get(path, 'OPERATOR', operatorId)).status, 403); assert.ok(!f.calls.includes('manifest'));
  assert.equal((await f.get('/bookings', null)).status, 401);
});

test('AGG-T55: aggregation rejects DB credentials and non-loopback upstream configuration', () => {
  for (const env of [{ DB_PASSWORD: 'test-only' }, { TRANSPORT_SERVICE_URL: 'https://example.com' }, { USER_SERVICE_URL: 'http://127.0.0.1/path' }, { AGGREGATION_BUDGET_MS: '5001' }]) {
    assert.throws(() => loadConfig({ loadEnvFile: false, env }), { name: 'ConfigError' });
  }
});

test('AGG-T40: confirmed period and created cohort breakdown remain independent', async (t) => {
  const f = await fixture(t);
  f.overrides.bookingMetrics = (input) => envelope({ start_utc: input.query.start_utc, end_utc: input.query.end_utc,
    ...Object.fromEntries(BOOKING_STATUSES.map((s) => [`${s.toLowerCase()}_bookings`, 0])),
    total_bookings: 5, confirmed_bookings: 5, booking_confirmed: 2 });
  const result = await f.get('/admin/dashboard?from=2026-12-20&to=2026-12-21', 'ADMIN', adminId);
  assert.equal(result.status, 200);
  assert.equal(result.body.data.metrics.booking_created, 5);
  assert.equal(result.body.data.metrics.booking_confirmed, 2);
  assert.equal(result.body.data.metrics.booking_status_breakdown.CONFIRMED, 5);
});
