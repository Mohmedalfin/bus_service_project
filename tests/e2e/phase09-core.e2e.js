'use strict';
// Phase 09 black-box E2E over the real Gateway and eight real owner processes + MySQL.
// Covers E2E-02/03/07/08/10 and the non-payment part of E2E-01. Real Midtrans Sandbox
// (E2E-01 payment, E2E-04/05 real notification) is NOT covered here: no provider credentials.
// Run: npm run test:e2e   (needs MySQL provisioned/seeded, `npm run keys:dev`, free ports 3000-3008)
const { before, after, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { startStack, REGISTRY } = require('../helpers/stack');
const { api, seedStaff, registerCustomer, login } = require('../helpers/fixtures');

const ns = crypto.randomBytes(3).toString('hex');
const key = () => crypto.randomUUID();
let stack; let admin; let c1; let c2; let c3; let sched;

const holdBody = (scheduleId, seats, unitPrice = 150000) => ({
  schedule_id: scheduleId,
  expected_unit_price: unitPrice,
  items: seats.map((s) => ({ schedule_seat_id: s.schedule_seat_id, seat_label: s.seat_label, passenger_name: 'Penumpang E2E' })),
  contact: { name: 'E2E Contact', email: 'e2e@example.test', phone: '+6281200000000' }
});

async function createSchedule(adminToken, label, { daysAhead = 3, hourUtc = 12, seatLabels = ['1A', '1B', '2A', '2B', '3A', '3B', '4A', '4B'] } = {}) {
  const fleet = await api('POST', '/api/v1/admin/fleets', { token: adminToken, key: key(), body: { fleet_code: `F${label}${ns}`.slice(0, 20), name: `E2E ${label}`, vehicle_type: 'BUS', capacity: seatLabels.length, seats: seatLabels.map((l, i) => ({ seat_label: l, sort_order: i + 1 })) } });
  assert.equal(fleet.status, 201);
  const route = await api('POST', '/api/v1/admin/routes', { token: adminToken, key: key(), body: { route_code: `R${label}${ns}`.slice(0, 20), origin_city: `Kota${ns}`, destination_city: `Tujuan${ns}`, boarding_point: 'Terminal A', dropping_point: 'Terminal B' } });
  assert.equal(route.status, 201);
  const dep = new Date(Date.now() + daysAhead * 86400e3);
  dep.setUTCHours(hourUtc, 0, 0, 0);
  const iso = (d) => d.toISOString().replace('.000Z', 'Z');
  const sc = await api('POST', '/api/v1/admin/schedules', { token: adminToken, key: key(), body: { route_id: route.json.data.id, fleet_id: fleet.json.data.id, departure_at: iso(dep), arrival_at: iso(new Date(dep.getTime() + 3 * 3600e3)), unit_price: 150000 } });
  assert.equal(sc.status, 201);
  const id = sc.json.data.schedule_id;
  const pub = await api('POST', `/api/v1/admin/schedules/${id}/publish`, { token: adminToken, key: key(), body: {} });
  assert.equal(pub.status, 200);
  return { id, date: dep.toISOString().slice(0, 10), origin: `Kota${ns}`, destination: `Tujuan${ns}` };
}

const seatsOf = async (id) => (await api('GET', `/api/v1/trips/${id}/seats`)).json.data.seats;

describe('Phase 09 E2E (real processes, real MySQL, no provider)', () => {
  before(async () => {
    stack = await startStack();
    const a = await seedStaff(ns, 'ADMIN', 'admin');
    admin = await login(a.email);
    c1 = await registerCustomer(ns, 'c1');
    c2 = await registerCustomer(ns, 'c2');
    c3 = await registerCustomer(ns, 'c3');
    sched = await createSchedule(admin.token, 'main');
  });
  after(async () => { if (stack) {await stack.stopAll();} });

  it('INTG-AC01: nine processes on registry ports are ready (200)', () => {
    assert.equal(Object.keys(stack.status).length, 9);
    for (const [name, port] of REGISTRY.map((r) => [r[0], r[1]])) {assert.deepEqual(stack.status[name], { port, ready: 200 }, name);}
  });

  it('E2E-01 (pre-payment part): admin publish → guest search → seat map', async () => {
    const q = `origin_city=${sched.origin}&destination_city=${sched.destination}&date=${sched.date}&page=1&limit=20`;
    const found = await api('GET', `/api/v1/trips?${q}`);
    assert.equal(found.status, 200);
    assert.equal(found.json.data.length, 1);
    assert.equal(found.json.data[0].schedule_id, sched.id);
    const seats = await seatsOf(sched.id);
    assert.equal(seats.length, 8);
    assert.ok(seats.every((s) => s.availability === 'AVAILABLE'));
    // half-open day range: the next UTC day must not contain this schedule
    const next = new Date(`${sched.date}T00:00:00Z`); next.setUTCDate(next.getUTCDate() + 1);
    const other = await api('GET', `/api/v1/trips?origin_city=${sched.origin}&destination_city=${sched.destination}&date=${next.toISOString().slice(0, 10)}&page=1&limit=20`);
    assert.equal(other.status, 200);
    assert.equal(other.json.data.length, 0);
  });

  it('E2E-02: parallel holds on the same seat → exactly one wins, loser gets 409 SEAT_UNAVAILABLE (3 rounds)', async () => {
    const seats = await seatsOf(sched.id);
    for (const seat of seats.slice(0, 3)) {
      const results = await Promise.all([c1, c2, c3].map((c) => api('POST', '/api/v1/bookings', { token: c.token, key: key(), body: holdBody(sched.id, [seat]) })));
      const won = results.filter((r) => r.status === 201);
      const lost = results.filter((r) => r.status === 409);
      assert.equal(won.length, 1, `seat ${seat.seat_label}: winners=${results.map((r) => r.status)}`);
      assert.equal(lost.length, 2);
      for (const l of lost) {assert.equal(l.json.error.code, 'SEAT_UNAVAILABLE');}
      assert.equal(won[0].json.data.status, 'PENDING_PAYMENT');
    }
    const after = await seatsOf(sched.id);
    assert.equal(after.filter((s) => s.availability !== 'AVAILABLE').length, 3);
  });

  it('E2E-02: multi-seat hold is all-or-nothing (no partial hold when one seat is taken)', async () => {
    const seats = await seatsOf(sched.id);
    const taken = seats.find((s) => s.availability !== 'AVAILABLE');
    const free = seats.find((s) => s.availability === 'AVAILABLE');
    const r = await api('POST', '/api/v1/bookings', { token: c3.token, key: key(), body: holdBody(sched.id, [free, taken]) });
    assert.equal(r.status, 409);
    const after = await seatsOf(sched.id);
    assert.equal(after.find((s) => s.schedule_seat_id === free.schedule_seat_id).availability, 'AVAILABLE');
  });

  it('E2E-03/10: idempotent replay returns same booking; key reuse with different payload conflicts; exact IDR math and 900s hold', async () => {
    const seats = (await seatsOf(sched.id)).filter((s) => s.availability === 'AVAILABLE');
    const k = key();
    const body = holdBody(sched.id, seats.slice(0, 2));
    const first = await api('POST', '/api/v1/bookings', { token: c1.token, key: k, body });
    assert.equal(first.status, 201);
    const replay = await api('POST', '/api/v1/bookings', { token: c1.token, key: k, body });
    assert.equal(replay.status, 200);
    assert.equal(replay.json.data.id, first.json.data.id);
    assert.equal(replay.json.data.expires_at, first.json.data.expires_at);
    const conflict = await api('POST', '/api/v1/bookings', { token: c1.token, key: k, body: holdBody(sched.id, seats.slice(2, 3)) });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.json.error.code, 'IDEMPOTENCY_CONFLICT');
    const b = first.json.data;
    assert.equal(b.seat_count, 2);
    assert.equal(b.total_amount, 2 * 150000);
    assert.equal(b.currency, 'IDR');
    assert.ok(Number.isInteger(b.total_amount));
    assert.equal(Date.parse(b.expires_at) - Date.parse(b.held_at), 900 * 1000);
    const hist = await api('GET', '/api/v1/bookings?page=1&limit=50', { token: c1.token });
    assert.equal(hist.json.data.filter((x) => x.id === b.id).length, 1, 'booking created exactly once');
  });

  it('E2E-10: client-supplied price is never trusted (stale price → 409 PRICE_CHANGED, nothing held)', async () => {
    const seat = (await seatsOf(sched.id)).find((s) => s.availability === 'AVAILABLE');
    const r = await api('POST', '/api/v1/bookings', { token: c2.token, key: key(), body: holdBody(sched.id, [seat], 1) });
    assert.equal(r.status, 409);
    assert.equal(r.json.error.code, 'PRICE_CHANGED');
    assert.equal((await seatsOf(sched.id)).find((s) => s.schedule_seat_id === seat.schedule_seat_id).availability, 'AVAILABLE');
  });

  it('E2E-07: authentication, role and ownership are enforced; internal routes are not reachable', async () => {
    assert.equal((await api('GET', '/api/v1/bookings')).status, 401);
    assert.equal((await api('GET', '/api/v1/admin/fleets', { token: c1.token })).status, 403);
    // spoofed internal/identity headers from a client must not grant anything
    const spoof = await api('GET', '/api/v1/admin/fleets', { headers: { 'x-user-role': 'ADMIN', 'x-service-authorization': 'Bearer x', 'x-actor-assertion': 'x' } });
    assert.equal(spoof.status, 401);
    // forged tokens
    const [h, p] = admin.token.split('.');
    const none = `${Buffer.from('{"alg":"none","typ":"at+jwt"}').toString('base64url')}.${p}.`;
    assert.equal((await api('GET', '/api/v1/admin/fleets', { token: none })).status, 401);
    assert.equal((await api('GET', '/api/v1/admin/fleets', { token: `${h}.${p}.AAAA` })).status, 401);
    for (const path of ['/internal/v1/identities/x', '/internal/v1/reservations/hold', '/api/v1/../internal/v1/metrics', '/api/v1/%2e%2e/internal/v1/metrics']) {
      const r = await api('GET', path);
      assert.ok([400, 404].includes(r.status), `${path} → ${r.status}`);
    }
    // ownership: another customer cannot read booking (404, no existence leak) and history is scoped
    const mine = (await api('GET', '/api/v1/bookings?page=1&limit=50', { token: c1.token })).json.data;
    assert.ok(mine.length >= 1);
    const id = mine[0].id;
    assert.equal((await api('GET', `/api/v1/bookings/${id}/status`, { token: c2.token })).status, 404);
    assert.equal((await api('GET', `/api/v1/bookings/${id}`, { token: c2.token })).status, 404);
    const theirs = (await api('GET', '/api/v1/bookings?page=1&limit=50', { token: c2.token })).json.data;
    assert.ok(!theirs.some((b) => b.id === id));
    // forged webhook is rejected and acknowledged as failure, not success
    const hook = await api('POST', '/api/v1/webhooks/midtrans', { body: { order_id: 'x', status_code: '200', gross_amount: '1.00', transaction_status: 'settlement', signature_key: 'bad' } });
    assert.equal(hook.status, 401);
    assert.equal(hook.json.error.code, 'INVALID_WEBHOOK_SIGNATURE');
  });

  it('cancel without a provider fence fails closed: 202 CLOSING and the seat is NOT released', async () => {
    const seat = (await seatsOf(sched.id)).find((s) => s.availability === 'AVAILABLE');
    const b = await api('POST', '/api/v1/bookings', { token: c3.token, key: key(), body: holdBody(sched.id, [seat]) });
    assert.equal(b.status, 201);
    const cancel = await api('POST', `/api/v1/bookings/${b.json.data.id}/cancel`, { token: c3.token, key: key(), body: {} });
    assert.equal(cancel.status, 202);
    assert.equal(cancel.json.data.status, 'CLOSING');
    const s = (await seatsOf(sched.id)).find((x) => x.schedule_seat_id === seat.schedule_seat_id);
    assert.notEqual(s.availability, 'AVAILABLE');
  });

  it('E2E-08: Transport outage → search returns an error envelope (no fabricated results); recovers after restart', async () => {
    await stack.stop('transport-service');
    const q = `origin_city=${sched.origin}&destination_city=${sched.destination}&date=${sched.date}&page=1&limit=20`;
    const down = await api('GET', `/api/v1/trips?${q}`);
    assert.ok(down.status >= 500 && down.status < 600, `status ${down.status}`);
    assert.ok(down.json.error && typeof down.json.error.code === 'string');
    assert.equal(down.json.data, undefined, 'no data may be fabricated');
    assert.ok(!JSON.stringify(down.json).match(/ECONNREFUSED|stack|mysql/i), 'no internal detail leaked');
    assert.equal((await api('GET', '/health/live', { raw: true })).status, 200);
    assert.equal(await stack.restart('transport-service'), 200);
    const up = await api('GET', `/api/v1/trips?${q}`);
    assert.equal(up.status, 200);
    assert.equal(up.json.data.length, 1);
  });

  it('E2E-06 (restart subset): booking state is durable and idempotent replay survives a Booking restart', async () => {
    const seat = (await seatsOf(sched.id)).find((x) => x.availability === 'AVAILABLE');
    const k = key();
    const body = holdBody(sched.id, [seat]);
    const first = await api('POST', '/api/v1/bookings', { token: c2.token, key: k, body });
    assert.equal(first.status, 201);
    await stack.stop('booking-service');
    const gone = await api('GET', `/api/v1/bookings/${first.json.data.id}/status`, { token: c2.token });
    assert.ok(gone.status >= 500, `status during outage ${gone.status}`);
    assert.equal(await stack.restart('booking-service'), 200);
    const status = await api('GET', `/api/v1/bookings/${first.json.data.id}/status`, { token: c2.token });
    assert.equal(status.status, 200);
    assert.equal(status.json.data.status, 'PENDING_PAYMENT');
    const replay = await api('POST', '/api/v1/bookings', { token: c2.token, key: k, body });
    assert.equal(replay.status, 200);
    assert.equal(replay.json.data.id, first.json.data.id);
  });
});
