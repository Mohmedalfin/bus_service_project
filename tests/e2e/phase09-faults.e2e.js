'use strict';
// E2E-06 / INTG-06 fault subset with real processes: dependency outages and restarts at owner boundaries.
// Invariants checked: fail closed (never fabricate success), no partial or duplicate holds, seats are never
// released without Payment fence evidence, stateless tokens survive Auth restarts, replay converges to one booking.
const { before, after, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { startStack } = require('../helpers/stack');
const { api, seedStaff, registerCustomer, login } = require('../helpers/fixtures');

const ns = crypto.randomBytes(3).toString('hex');
const key = () => crypto.randomUUID();
let stack; let admin; let c1; let c2; let sched; let seats;

const hold = (seatList) => ({
  schedule_id: sched.id,
  expected_unit_price: 150000,
  items: seatList.map((s) => ({ schedule_seat_id: s.schedule_seat_id, seat_label: s.seat_label, passenger_name: 'Penumpang Fault' })),
  contact: { name: 'Fault', email: 'fault@example.test', phone: '+6281200000000' }
});
const seatMap = async () => (await api('GET', `/api/v1/trips/${sched.id}/seats`)).json.data.seats;
const available = async () => (await seatMap()).filter((s) => s.availability === 'AVAILABLE');
const history = async (c) => (await api('GET', '/api/v1/bookings?page=1&limit=50', { token: c.token })).json.data;

describe('Phase 09 fault matrix (real processes)', () => {
  before(async () => {
    stack = await startStack();
    admin = await login((await seedStaff(ns, 'ADMIN', 'fa')).email);
    c1 = await registerCustomer(ns, 'f1');
    c2 = await registerCustomer(ns, 'f2');
    const t = admin.token;
    const fleet = await api('POST', '/api/v1/admin/fleets', { token: t, key: key(), body: { fleet_code: `FF${ns}`, name: 'Fault', vehicle_type: 'BUS', capacity: 8, seats: ['1A', '1B', '2A', '2B', '3A', '3B', '4A', '4B'].map((l, i) => ({ seat_label: l, sort_order: i + 1 })) } });
    const route = await api('POST', '/api/v1/admin/routes', { token: t, key: key(), body: { route_code: `FR${ns}`, origin_city: `FA${ns}`, destination_city: `FB${ns}`, boarding_point: 'A', dropping_point: 'B' } });
    const dep = new Date(Date.now() + 4 * 86400e3); dep.setUTCHours(9, 0, 0, 0);
    const z = (d) => d.toISOString().replace('.000Z', 'Z');
    const sc = await api('POST', '/api/v1/admin/schedules', { token: t, key: key(), body: { route_id: route.json.data.id, fleet_id: fleet.json.data.id, departure_at: z(dep), arrival_at: z(new Date(dep.getTime() + 3 * 3600e3)), unit_price: 150000 } });
    sched = { id: sc.json.data.schedule_id };
    assert.equal((await api('POST', `/api/v1/admin/schedules/${sched.id}/publish`, { token: t, key: key(), body: {} })).status, 200);
    seats = await available();
    assert.equal(seats.length, 8);
  });
  after(async () => { if (stack) {await stack.stopAll();} });

  it('Auth outage: existing access tokens keep working (stateless verification), new logins fail closed; recovers', async () => {
    await stack.stop('auth-service');
    assert.equal((await api('GET', '/api/v1/bookings?page=1&limit=5', { token: c1.token })).status, 200);
    const l = await api('POST', '/api/v1/auth/login', { body: { email: c1.email, password: 'x' } });
    assert.ok(l.status >= 500, `login during outage → ${l.status}`);
    assert.equal(await stack.restart('auth-service'), 200);
    assert.equal((await api('GET', '/api/v1/bookings?page=1&limit=5', { token: c1.token })).status, 200);
  });

  it('User outage: identity-dependent routes fail closed (never 200 with data)', async () => {
    await stack.stop('user-service');
    const r = await api('GET', '/api/v1/bookings?page=1&limit=5', { token: c1.token });
    assert.ok(r.status >= 500 || r.status === 401, `status ${r.status}`);
    assert.equal(r.json.data, undefined);
    const hold1 = await api('POST', '/api/v1/bookings', { token: c1.token, key: key(), body: hold([seats[7]]) });
    assert.ok(hold1.status >= 500 || hold1.status === 401, `create during User outage → ${hold1.status}`);
    assert.equal(await stack.restart('user-service'), 200);
    assert.equal((await seatMap()).find((s) => s.schedule_seat_id === seats[7].schedule_seat_id).availability, 'AVAILABLE', 'no hold may leak from a failed create');
  });

  it('Transport outage during booking create: no partial state; replay with the same key converges to exactly one booking', async () => {
    const k = key();
    const body = hold([seats[0], seats[1]]);
    await stack.stop('transport-service');
    const during = await api('POST', '/api/v1/bookings', { token: c1.token, key: k, body });
    assert.ok(during.status >= 500 || during.status === 202 || during.status === 409, `create during outage → ${during.status}`);
    assert.notEqual(during.status, 201, 'must not report a committed hold while Transport is down');
    assert.equal(await stack.restart('transport-service'), 200);
    let final;
    for (let i = 0; i < 20; i += 1) {
      final = await api('POST', '/api/v1/bookings', { token: c1.token, key: k, body });
      if ([200, 201].includes(final.status) && final.json.data.status === 'PENDING_PAYMENT') {break;}
      await new Promise((r) => setTimeout(r, 1000));
    }
    assert.ok([200, 201].includes(final.status), `replay → ${final.status}`);
    assert.equal(final.json.data.status, 'PENDING_PAYMENT');
    const mine = (await history(c1)).filter((b) => b.id === final.json.data.id);
    assert.equal(mine.length, 1);
    const held = (await seatMap()).filter((s) => s.availability !== 'AVAILABLE');
    assert.equal(held.length, 2, 'exactly the two requested seats are held');
  });

  it('Payment outage: booking stays PENDING_PAYMENT and the hold is kept (no unsafe release)', async () => {
    const free = await available();
    const b = await api('POST', '/api/v1/bookings', { token: c2.token, key: key(), body: hold([free[0]]) });
    assert.equal(b.status, 201);
    await stack.stop('payment-service');
    const pay = await api('POST', `/api/v1/bookings/${b.json.data.id}/payment`, { token: c2.token, key: key(), body: {} });
    assert.ok(pay.status >= 400, `payment init during outage → ${pay.status}`);
    assert.ok(![200, 201].includes(pay.status));
    const st = await api('GET', `/api/v1/bookings/${b.json.data.id}/status`, { token: c2.token });
    assert.equal(st.status, 200);
    assert.equal(st.json.data.status, 'PENDING_PAYMENT');
    assert.notEqual((await seatMap()).find((s) => s.schedule_seat_id === free[0].schedule_seat_id).availability, 'AVAILABLE');
    assert.equal(await stack.restart('payment-service'), 200);
  });

  it('Aggregation outage does not affect Booking-owned reads/writes; Ticket/Validation outage does not affect booking creation', async () => {
    const mine = (await history(c1))[0];
    await stack.stop('aggregation-service');
    const sm = await api('GET', `/api/v1/trips/${sched.id}/seats`);
    assert.ok(sm.status >= 500, `Aggregation-owned seat map during outage → ${sm.status}`);
    assert.equal(sm.json.data, undefined, 'no fabricated data');
    const own = await api('GET', `/api/v1/bookings/${mine.id}/status`, { token: c1.token });
    assert.equal(own.status, 200, 'Booking-owned status endpoint stays available');
    assert.equal(await stack.restart('aggregation-service'), 200);
    await stack.stop('ticket-validation-service');
    await stack.stop('ticket-service');
    const free = await available();
    const b = await api('POST', '/api/v1/bookings', { token: c1.token, key: key(), body: hold([free[0]]) });
    assert.equal(b.status, 201, 'booking creation must not depend on Ticket services');
    assert.equal(await stack.restart('ticket-service'), 200);
    assert.equal(await stack.restart('ticket-validation-service'), 200);
  });

  it('Seat invariant after all faults: no seat is held by more than one booking and held count equals booked seats', async () => {
    const m1 = (await history(c1)).filter((b) => b.status !== 'CANCELLED');
    const m2 = (await history(c2)).filter((b) => b.status !== 'CANCELLED');
    const expectedSeats = [...m1, ...m2].reduce((n, b) => n + b.seat_count, 0);
    const held = (await seatMap()).filter((s) => s.availability !== 'AVAILABLE').length;
    assert.equal(held, expectedSeats);
  });
});
