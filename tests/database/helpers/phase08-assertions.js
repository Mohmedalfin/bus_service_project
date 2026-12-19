const assert = require('node:assert/strict');
const crypto = require('node:crypto');

async function verifyAggregation(fixture) {
  const { gatewayUrl, rawHttpRequest, adminToken, customerToken, otherCustToken, operatorToken,
    unassignedOpToken, bookingId, scheduleId, departureAt, bookingDbConn, transportDbConn,
    paymentDbConn, ticketDbConn, transportUrl, signedInternalRequest, aggPair } = fixture;
  const get = (path, token) => rawHttpRequest(gatewayUrl, { path: `/api/v1${path}`, headers: token ? { authorization: `Bearer ${token}` } : {} });
  const audit = async () => {
    const [[booking]] = await bookingDbConn.execute('SELECT status, issuance_status, state_version, updated_at FROM bookings WHERE id = ?', [bookingId]);
    const [seats] = await transportDbConn.execute('SELECT id, status, booking_id FROM schedule_seats WHERE schedule_id = ? ORDER BY id', [scheduleId]);
    const [payments] = await paymentDbConn.execute('SELECT id, status, fact_version, updated_at FROM payment_attempts WHERE booking_id = ?', [bookingId]);
    const [tickets] = await ticketDbConn.execute('SELECT id, status, used_at FROM tickets WHERE booking_id = ? ORDER BY id', [bookingId]);
    return { booking, seats, payments, tickets };
  };
  const before = await audit();
  const day = new Date(Date.parse(departureAt) + 7 * 3600000).toISOString().slice(0, 10);
  const search = await get(`/trips?origin_city=Jakarta&destination_city=Bandung&date=${day}`);
  assert.equal(search.status, 200, search.text);
  assert.ok(search.json.data.some((trip) => trip.schedule_id === scheduleId));
  assert.equal(search.json.meta.page, 1);
  const detail = await get(`/trips/${scheduleId}`);
  assert.equal(detail.status, 200, detail.text);
  assert.equal(detail.json.data.available_seats, 2);
  const seatMap = await get(`/trips/${scheduleId}/seats`);
  assert.equal(seatMap.status, 200, seatMap.text);
  assert.equal(seatMap.json.data.seats.filter((seat) => seat.availability === 'UNAVAILABLE').length, 2);
  for (const seat of seatMap.json.data.seats) { assert.deepEqual(Object.keys(seat).sort(), ['availability', 'schedule_seat_id', 'seat_label', 'sort_order']); }

  const history = await get('/bookings?limit=100', customerToken);
  assert.equal(history.status, 200, history.text);
  const historic = history.json.data.find((booking) => booking.id === bookingId);
  assert.equal(historic.origin_city, 'Jakarta'); assert.equal(historic.contact, undefined); assert.equal(historic.customer_id, undefined);
  const customerDetail = await get(`/bookings/${bookingId}`, customerToken);
  assert.equal(customerDetail.status, 200, customerDetail.text);
  assert.equal(customerDetail.json.data.payment.status, 'SUCCESS');
  assert.equal(customerDetail.json.data.tickets.length, 2);
  assert.equal(customerDetail.json.data.booking.issuance_status, 'ISSUED');
  assert.equal(customerDetail.json.data.payment.checkout, undefined);
  assert.equal(customerDetail.json.data.tickets[0].qr_code, undefined);
  assert.equal((await get(`/bookings/${bookingId}`, otherCustToken)).status, 404);
  const adminDetail = await get(`/bookings/${bookingId}`, adminToken);
  assert.equal(adminDetail.status, 200, adminDetail.text);
  assert.equal(adminDetail.json.data.tickets.length, 2);
  assert.equal(adminDetail.json.data.booking.contact, undefined);
  const adminList = await get(`/admin/bookings?schedule_id=${scheduleId}`, adminToken);
  assert.equal(adminList.status, 200, adminList.text);
  assert.equal(adminList.json.data.length, 1); assert.ok(adminList.json.data[0].customer_id);

  const from = new Date(Date.now() - 86400000 + 7 * 3600000).toISOString().slice(0, 10);
  const to = new Date(Date.now() + 2 * 86400000 + 7 * 3600000).toISOString().slice(0, 10);
  const dashboard = await get(`/admin/dashboard?from=${from}&to=${to}`, adminToken);
  assert.equal(dashboard.status, 200, dashboard.text);
  assert.equal(dashboard.json.data.partial, false);
  assert.ok(dashboard.json.data.metrics.booking_confirmed >= 1);
  assert.ok(dashboard.json.data.metrics.tickets_issued >= 2);
  assert.ok(dashboard.json.data.metrics.payment_gross_idr >= 300000);
  const manifest = await get(`/operator/schedules/${scheduleId}/manifest`, operatorToken);
  assert.equal(manifest.status, 200, manifest.text);
  assert.equal(manifest.json.data.length, 2); assert.equal(manifest.json.meta.coverage, 'ISSUED_TICKETS');
  assert.ok(manifest.json.data.some((item) => item.status === 'USED'));
  assert.equal((await get(`/operator/schedules/${scheduleId}/manifest`, unassignedOpToken)).status, 403);
  assert.equal((await get(`/operator/schedules/${scheduleId}/manifest`, adminToken)).status, 403);
  assert.equal((await get(`/bookings/${bookingId}/status`, customerToken)).status, 200);
  assert.equal((await get(`/bookings/${bookingId}/payment`, customerToken)).status, 200);
  assert.equal((await get(`/bookings/${bookingId}/tickets`, customerToken)).status, 200);
  const invalidPost = await rawHttpRequest(gatewayUrl, { method: 'POST', path: '/api/v1/bookings', headers: { authorization: `Bearer ${customerToken}`, 'idempotency-key': crypto.randomUUID() }, body: {} });
  assert.equal(invalidPost.status, 422);

  const deniedMutation = await signedInternalRequest(transportUrl, {
    caller: 'aggregation-service', callerKey: aggPair.privateKey, callerKid: 'ag-k1', audience: 'transport-service',
    scope: 'INT-07', method: 'POST', path: '/internal/v1/reservations/hold', body: {}
  });
  assert.ok([401, 403].includes(deniedMutation.status));
  assert.deepEqual(await audit(), before, 'aggregation GETs must not mutate owner business data');
  process.stdout.write('AGGREGATION_ASSERTIONS_PASS: eight routes, owner security and read-only audit\n');
}
module.exports = { verifyAggregation };
