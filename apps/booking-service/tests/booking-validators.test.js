const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { validateCreateBooking } = require('../src/validators/booking.validator');
const { computeBookingFingerprint } = require('../src/services/booking.service');
const { canTransition } = require('../src/services/booking-state.service');

test('BK-T03/T04/T07/T08: create booking validator enforces seat bounds, uniqueness, strict fields, and contact', () => {
  const schedId = crypto.randomUUID();
  const seat1 = crypto.randomUUID();
  const validContact = { name: 'Customer Test', email: 'cust@example.test', phone: '+6281234567890' };
  const key = 'bk-valid-key-000001';

  // Empty items rejected
  assert.throws(() => validateCreateBooking({
    schedule_id: schedId,
    items: [],
    contact: validContact
  }, key), { code: 'VALIDATION_FAILED', statusCode: 422 });

  // Duplicate seat ID rejected
  assert.throws(() => validateCreateBooking({
    schedule_id: schedId,
    items: [
      { schedule_seat_id: seat1, seat_label: '1A', passenger_name: 'A' },
      { schedule_seat_id: seat1, seat_label: '1B', passenger_name: 'B' }
    ],
    contact: validContact
  }, key), { code: 'VALIDATION_FAILED', statusCode: 422 });

  // Client-supplied total_amount / status rejected
  assert.throws(() => validateCreateBooking({
    schedule_id: schedId,
    total_amount: 1000,
    items: [{ schedule_seat_id: seat1, seat_label: '1A', passenger_name: 'A' }],
    contact: validContact
  }, key), { code: 'VALIDATION_FAILED', statusCode: 422 });

  // Invalid contact email rejected
  assert.throws(() => validateCreateBooking({
    schedule_id: schedId,
    items: [{ schedule_seat_id: seat1, seat_label: '1A', passenger_name: 'A' }],
    contact: { name: 'A', email: 'bad-email', phone: '+628123456789' }
  }, key), { code: 'VALIDATION_FAILED', statusCode: 422 });
});

test('BK-T09/T10: canonical booking fingerprint matches reordered seat pairs and rejects changed passenger pairing', () => {
  const customerId = crypto.randomUUID();
  const scheduleId = crypto.randomUUID();
  const seatA = crypto.randomUUID();
  const seatB = crypto.randomUUID();
  const contact = { name: 'Demo', email: 'demo@example.test', phone: '+628123456789' };
  const key = 'bk-reorder-key-0001';

  const v1 = validateCreateBooking({
    schedule_id: scheduleId,
    expected_unit_price: 150000,
    items: [
      { schedule_seat_id: seatA, seat_label: '1A', passenger_name: 'Penumpang A' },
      { schedule_seat_id: seatB, seat_label: '1B', passenger_name: 'Penumpang B' }
    ],
    contact
  }, key);
  const v2 = validateCreateBooking({
    schedule_id: scheduleId,
    expected_unit_price: 150000,
    items: [
      { schedule_seat_id: seatB, seat_label: '1b', passenger_name: 'Penumpang B' },
      { schedule_seat_id: seatA, seat_label: '1a', passenger_name: 'Penumpang A' }
    ],
    contact
  }, key);
  const vSwapped = validateCreateBooking({
    schedule_id: scheduleId,
    expected_unit_price: 150000,
    items: [
      { schedule_seat_id: seatA, seat_label: '1A', passenger_name: 'Penumpang B' },
      { schedule_seat_id: seatB, seat_label: '1B', passenger_name: 'Penumpang A' }
    ],
    contact
  }, key);

  const fp1 = computeBookingFingerprint({ customerId, ...v1 });
  const fp2 = computeBookingFingerprint({ customerId, ...v2 });
  const fpSwapped = computeBookingFingerprint({ customerId, ...vSwapped });

  assert.equal(fp1.equals(fp2), true);
  assert.equal(fp1.equals(fpSwapped), false);
});

test('Booking state machine enforces canonical transitions and blocks CONFIRMED regression', () => {
  assert.equal(canTransition('CREATING', 'PENDING_PAYMENT'), true);
  assert.equal(canTransition('PENDING_PAYMENT', 'CLOSING'), true);
  assert.equal(canTransition('CONFIRMING', 'CONFIRMED'), true);
  assert.equal(canTransition('CONFIRMED', 'CANCELLED'), false);
  assert.equal(canTransition('CONFIRMED', 'PENDING_PAYMENT'), false);
  assert.equal(canTransition('PAYMENT_EXCEPTION', 'CONFIRMED'), false);
});
