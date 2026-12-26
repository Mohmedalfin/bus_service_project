'use strict';
// Behaviour decision 1: cancel before any payment is fail-closed first (202 CLOSING) but must CONVERGE:
// the recovery workers must finish the close, set CANCELLED and release the seat. A booking stuck in CLOSING is a defect.
const { before, after, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { startStack } = require('../helpers/stack');
const { api, seedStaff, registerCustomer, login } = require('../helpers/fixtures');

const ns = crypto.randomBytes(3).toString('hex');
const key = () => crypto.randomUUID();
let stack; let admin; let c1; let c2; let sched; let seat;

describe('Cancel convergence (no payment ever initiated)', () => {
  before(async () => {
    stack = await startStack();
    admin = await login((await seedStaff(ns, 'ADMIN', 'ca')).email);
    c1 = await registerCustomer(ns, 'k1');
    c2 = await registerCustomer(ns, 'k2');
    const t = admin.token;
    const fleet = await api('POST', '/api/v1/admin/fleets', { token: t, key: key(), body: { fleet_code: `CF${ns}`, name: 'Cancel', vehicle_type: 'BUS', capacity: 2, seats: [{ seat_label: '1A', sort_order: 1 }, { seat_label: '1B', sort_order: 2 }] } });
    const route = await api('POST', '/api/v1/admin/routes', { token: t, key: key(), body: { route_code: `CR${ns}`, origin_city: `CA${ns}`, destination_city: `CB${ns}`, boarding_point: 'A', dropping_point: 'B' } });
    const dep = new Date(Date.now() + 4 * 86400e3); dep.setUTCHours(9, 0, 0, 0);
    const z = (d) => d.toISOString().replace('.000Z', 'Z');
    const sc = await api('POST', '/api/v1/admin/schedules', { token: t, key: key(), body: { route_id: route.json.data.id, fleet_id: fleet.json.data.id, departure_at: z(dep), arrival_at: z(new Date(dep.getTime() + 3 * 3600e3)), unit_price: 150000 } });
    sched = sc.json.data.schedule_id;
    assert.equal((await api('POST', `/api/v1/admin/schedules/${sched}/publish`, { token: t, key: key(), body: {} })).status, 200);
    seat = (await api('GET', `/api/v1/trips/${sched}/seats`)).json.data.seats[0];
  });
  after(async () => { if (stack) {await stack.stopAll();} });

  it('202 CLOSING, then converges to CANCELLED and the seat becomes bookable again by another customer', async () => {
    const body = { schedule_id: sched, expected_unit_price: 150000, items: [{ schedule_seat_id: seat.schedule_seat_id, seat_label: seat.seat_label, passenger_name: 'Penumpang Cancel' }], contact: { name: 'C', email: 'c@example.test', phone: '+6281200000000' } };
    const b = await api('POST', '/api/v1/bookings', { token: c1.token, key: key(), body });
    assert.equal(b.status, 201);
    const cancel = await api('POST', `/api/v1/bookings/${b.json.data.id}/cancel`, { token: c1.token, key: key(), body: {} });
    assert.equal(cancel.status, 202);
    assert.equal(cancel.json.data.status, 'CLOSING');
    const started = Date.now();
    let status = 'CLOSING';
    while (Date.now() - started < 90000) {
      status = (await api('GET', `/api/v1/bookings/${b.json.data.id}/status`, { token: c1.token })).json.data.status;
      if (status !== 'CLOSING') {break;}
      await new Promise((r) => setTimeout(r, 2000));
    }
    const seconds = Math.round((Date.now() - started) / 1000);
    process.stdout.write(`# cancel convergence: ${status} after ~${seconds}s\n`);
    assert.equal(status, 'CANCELLED', `booking still ${status} after ${seconds}s`);
    const after2 = (await api('GET', `/api/v1/trips/${sched}/seats`)).json.data.seats.find((s) => s.schedule_seat_id === seat.schedule_seat_id);
    assert.equal(after2.availability, 'AVAILABLE');
    const rebook = await api('POST', '/api/v1/bookings', { token: c2.token, key: key(), body });
    assert.equal(rebook.status, 201, 'released seat must be bookable by another customer');
  });
});
