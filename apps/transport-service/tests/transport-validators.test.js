const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { loadConfig } = require('../src/config/env');
const { wibDateToUtcRange, parseIsoTimestampToMysqlUtc } = require('../src/utils/time');
const { validateFleetCreate } = require('../src/validators/fleet.validator');
const { validateRouteCreate } = require('../src/validators/route.validator');
const { validateScheduleCreate } = require('../src/validators/schedule.validator');
const { validateHoldCommand } = require('../src/validators/reservation.validator');
const { computeOperationFingerprint } = require('../src/services/reservation.service');

test('TR-T03: fleet validator rejects capacity mismatch, duplicate label, and duplicate sort_order', () => {
  assert.throws(() => validateFleetCreate({
    fleet_code: 'BUS-01',
    name: 'Bus Test',
    vehicle_type: 'BUS',
    capacity: 2,
    seats: [{ seat_label: '1A', sort_order: 1 }]
  }), { code: 'VALIDATION_FAILED', statusCode: 422 });

  assert.throws(() => validateFleetCreate({
    fleet_code: 'BUS-01',
    name: 'Bus Test',
    vehicle_type: 'BUS',
    capacity: 2,
    seats: [
      { seat_label: '1a', sort_order: 1 },
      { seat_label: '1A', sort_order: 2 }
    ]
  }), { code: 'VALIDATION_FAILED', statusCode: 422 });

  assert.throws(() => validateFleetCreate({
    fleet_code: 'BUS-01',
    name: 'Bus Test',
    vehicle_type: 'BUS',
    capacity: 2,
    seats: [
      { seat_label: '1A', sort_order: 1 },
      { seat_label: '1B', sort_order: 1 }
    ]
  }), { code: 'VALIDATION_FAILED', statusCode: 422 });
});

test('TR-T08: route validator rejects identical normalized origin and destination', () => {
  assert.throws(() => validateRouteCreate({
    route_code: 'RT-01',
    origin_city: '  Jakarta ',
    destination_city: 'jakarta',
    boarding_point: 'Terminal A',
    dropping_point: 'Terminal B'
  }), { code: 'VALIDATION_FAILED', statusCode: 422 });
});

test('TR-T12 & TR-T29: schedule timestamp/price validation and WIB-to-UTC half-open range', () => {
  assert.throws(() => validateScheduleCreate({
    route_id: crypto.randomUUID(),
    fleet_id: crypto.randomUUID(),
    departure_at: '2027-01-10T05:00:00Z',
    arrival_at: '2027-01-10T05:00:00Z',
    unit_price: 100000
  }), { code: 'VALIDATION_FAILED', statusCode: 422 });

  assert.throws(() => validateScheduleCreate({
    route_id: crypto.randomUUID(),
    fleet_id: crypto.randomUUID(),
    departure_at: '2027-01-10T05:00:00Z',
    arrival_at: '2027-01-10T08:00:00Z',
    unit_price: 100.5
  }), { code: 'VALIDATION_FAILED', statusCode: 422 });

  // WIB 2027-01-15 00:00:00+07:00 == 2027-01-14 17:00:00.000000 UTC
  const range = wibDateToUtcRange('2027-01-15');
  assert.equal(range.startUtc, '2027-01-14 17:00:00.000000');
  assert.equal(range.endUtc, '2027-01-15 17:00:00.000000');

  // Offset conversion +07:00 -> UTC
  assert.equal(parseIsoTimestampToMysqlUtc('2027-01-15T01:30:00+07:00'), '2027-01-14 18:30:00.000000');
});

test('TR-T34 & TR-T40: hold command canonicalizes reordered seat pairs to identical fingerprint', () => {
  const opId = crypto.randomUUID();
  const bookingId = crypto.randomUUID();
  const resId = crypto.randomUUID();
  const schedId = crypto.randomUUID();
  const seatA = crypto.randomUUID();
  const seatB = crypto.randomUUID();

  const cmd1 = validateHoldCommand({
    schema_version: 1,
    operation_id: opId,
    booking_id: bookingId,
    reservation_id: resId,
    schedule_id: schedId,
    items: [
      { schedule_seat_id: seatA, seat_label: '1A' },
      { schedule_seat_id: seatB, seat_label: '1B' }
    ],
    expected_unit_price: 150000
  });
  const cmd2 = validateHoldCommand({
    schema_version: 1,
    operation_id: opId,
    booking_id: bookingId,
    reservation_id: resId,
    schedule_id: schedId,
    items: [
      { schedule_seat_id: seatB, seat_label: '1b' },
      { schedule_seat_id: seatA, seat_label: '1a' }
    ],
    expected_unit_price: 150000
  });

  const fp1 = computeOperationFingerprint({
    caller: 'booking-service',
    operationType: 'HOLD',
    operationId: cmd1.operationId,
    bookingId: cmd1.bookingId,
    reservationId: cmd1.reservationId,
    scheduleId: cmd1.scheduleId,
    schemaVersion: 1,
    semanticPayload: { items: cmd1.items, expected_unit_price: cmd1.expectedUnitPrice }
  });
  const fp2 = computeOperationFingerprint({
    caller: 'booking-service',
    operationType: 'HOLD',
    operationId: cmd2.operationId,
    bookingId: cmd2.bookingId,
    reservationId: cmd2.reservationId,
    scheduleId: cmd2.scheduleId,
    schemaVersion: 1,
    semanticPayload: { items: cmd2.items, expected_unit_price: cmd2.expectedUnitPrice }
  });
  assert.equal(fp1.equals(fp2), true);

  // Exceeding maxSeats=4 rejected
  assert.throws(() => validateHoldCommand({
    schema_version: 1,
    operation_id: opId,
    booking_id: bookingId,
    reservation_id: resId,
    schedule_id: schedId,
    items: [1, 2, 3, 4, 5].map((i) => ({ schedule_seat_id: crypto.randomUUID(), seat_label: `1${i}` }))
  }, { maxSeats: 4 }), { code: 'VALIDATION_FAILED', statusCode: 422 });
});

test('Config fails fast when HOLD_TTL_SECONDS exceeds BOOKING_CUTOFF_SECONDS', () => {
  assert.throws(() => loadConfig({
    loadEnvFile: false,
    env: {
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: '3003',
      HOLD_TTL_SECONDS: '1200',
      BOOKING_CUTOFF_SECONDS: '900'
    }
  }), { name: 'ConfigError' });
});
