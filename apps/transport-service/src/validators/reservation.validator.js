const { AppError, MAX_SAFE_IDR } = require('@travel-booking/shared-utils');
const {
  validationError,
  assertAllowedKeys,
  assertAllowedQueryKeys,
  validateUuidField,
  validateUuidParam
} = require('./common.validator');
const { parseIsoTimestampToMysqlUtc } = require('../utils/time');

const SEAT_LABEL_REGEX = /^[A-Z0-9_-]{1,16}$/;
const ALLOWED_CLOSE_REASONS = new Set(['EXPIRY', 'CUSTOMER_CANCEL', 'PAYMENT_FAILED', 'CREATE_FAILURE']);
const ALLOWED_CLOSE_OUTCOMES = new Set(['PENDING_RECONCILIATION', 'SAFE_TO_RELEASE', 'PAYMENT_SUCCESS']);
const ALLOWED_EXCEPTION_REASONS = new Set([
  'LATE_PAYMENT',
  'PAYMENT_TIME_UNVERIFIED',
  'TRIP_DEPARTED',
  'SEAT_OWNERSHIP_LOST'
]);

function validateHoldCommand(body, { maxSeats = 4 } = {}) {
  assertAllowedKeys(body, [
    'schema_version',
    'operation_id',
    'booking_id',
    'reservation_id',
    'schedule_id',
    'items',
    'expected_unit_price'
  ]);

  if (body.schema_version !== 1) {
    throw validationError('schema_version', 'UNSUPPORTED_SCHEMA_VERSION');
  }
  const operationId = validateUuidField(body.operation_id, 'operation_id');
  const bookingId = validateUuidField(body.booking_id, 'booking_id');
  const reservationId = validateUuidField(body.reservation_id, 'reservation_id');
  const scheduleId = validateUuidField(body.schedule_id, 'schedule_id');

  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > maxSeats) {
    throw validationError('items', 'INVALID_SEAT_COUNT', `Jumlah kursi per booking harus 1–${maxSeats}.`);
  }

  const seenIds = new Set();
  const seenLabels = new Set();
  const items = [];

  for (let i = 0; i < body.items.length; i += 1) {
    const item = body.items[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw validationError(`items[${i}]`, 'INVALID_ITEM');
    }
    assertAllowedKeys(item, ['schedule_seat_id', 'seat_label']);
    const seatId = validateUuidField(item.schedule_seat_id, `items[${i}].schedule_seat_id`);
    if (typeof item.seat_label !== 'string') {
      throw validationError(`items[${i}].seat_label`, 'INVALID_SEAT_LABEL');
    }
    const label = item.seat_label.trim().toUpperCase();
    if (!SEAT_LABEL_REGEX.test(label)) {
      throw validationError(`items[${i}].seat_label`, 'INVALID_SEAT_LABEL');
    }
    if (seenIds.has(seatId)) {
      throw validationError(`items[${i}].schedule_seat_id`, 'DUPLICATE_SEAT_ID');
    }
    if (seenLabels.has(label)) {
      throw validationError(`items[${i}].seat_label`, 'DUPLICATE_SEAT_LABEL');
    }
    seenIds.add(seatId);
    seenLabels.add(label);
    items.push({ schedule_seat_id: seatId, seat_label: label });
  }

  let expectedUnitPrice = null;
  if (body.expected_unit_price !== undefined && body.expected_unit_price !== null) {
    if (!Number.isSafeInteger(body.expected_unit_price) || body.expected_unit_price <= 0 || body.expected_unit_price > MAX_SAFE_IDR) {
      throw validationError('expected_unit_price', 'INVALID_UNIT_PRICE');
    }
    expectedUnitPrice = body.expected_unit_price;
  }

  // Canonicalize item ordering for deterministic locking & fingerprinting.
  items.sort((a, b) => a.schedule_seat_id.localeCompare(b.schedule_seat_id));

  return {
    schemaVersion: 1,
    operationId,
    bookingId,
    reservationId,
    scheduleId,
    items,
    expectedUnitPrice
  };
}

function validatePaymentFact(fact, prefix = 'payment_fact') {
  if (!fact || typeof fact !== 'object' || Array.isArray(fact)) {
    throw validationError(prefix, 'INVALID_PAYMENT_FACT');
  }
  assertAllowedKeys(fact, [
    'schema_version',
    'payment_id',
    'booking_id',
    'reservation_id',
    'provider_order_id',
    'amount',
    'currency',
    'status',
    'fact_version',
    'observation_id',
    'verified_at',
    'paid_at',
    'provider_status'
  ]);
  if (fact.schema_version !== 1) {
    throw validationError(`${prefix}.schema_version`, 'UNSUPPORTED_SCHEMA_VERSION');
  }
  const paymentId = validateUuidField(fact.payment_id, `${prefix}.payment_id`);
  const bookingId = validateUuidField(fact.booking_id, `${prefix}.booking_id`);
  const reservationId = validateUuidField(fact.reservation_id, `${prefix}.reservation_id`);
  if (typeof fact.provider_order_id !== 'string' || fact.provider_order_id.trim().length === 0 || fact.provider_order_id.length > 100) {
    throw validationError(`${prefix}.provider_order_id`, 'INVALID_PROVIDER_ORDER_ID');
  }
  if (!Number.isSafeInteger(fact.amount) || fact.amount <= 0 || fact.amount > MAX_SAFE_IDR) {
    throw validationError(`${prefix}.amount`, 'INVALID_AMOUNT');
  }
  if (typeof fact.currency !== 'string' || fact.currency.trim().length !== 3) {
    throw validationError(`${prefix}.currency`, 'INVALID_CURRENCY');
  }
  if (typeof fact.status !== 'string' || fact.status.trim().length === 0) {
    throw validationError(`${prefix}.status`, 'INVALID_STATUS');
  }
  if (!Number.isInteger(fact.fact_version) || fact.fact_version < 1) {
    throw validationError(`${prefix}.fact_version`, 'INVALID_FACT_VERSION');
  }
  const observationId = validateUuidField(fact.observation_id, `${prefix}.observation_id`);

  const verifiedAt = fact.verified_at === null || fact.verified_at === undefined
    ? null
    : parseIsoTimestampToMysqlUtc(fact.verified_at, `${prefix}.verified_at`);
  const paidAt = fact.paid_at === null || fact.paid_at === undefined
    ? null
    : parseIsoTimestampToMysqlUtc(fact.paid_at, `${prefix}.paid_at`);

  return {
    schema_version: 1,
    payment_id: paymentId,
    booking_id: bookingId,
    reservation_id: reservationId,
    provider_order_id: fact.provider_order_id.trim(),
    amount: fact.amount,
    currency: fact.currency.trim().toUpperCase(),
    status: fact.status.trim().toUpperCase(),
    fact_version: fact.fact_version,
    observation_id: observationId,
    verified_at: verifiedAt,
    paid_at: paidAt,
    provider_status: fact.provider_status === undefined ? null : fact.provider_status
  };
}

function validateFinalizeCommand(body, reservationIdParam) {
  const reservationId = validateUuidParam(reservationIdParam, 'reservation_id');
  assertAllowedKeys(body, ['schema_version', 'operation_id', 'booking_id', 'schedule_id', 'payment_fact']);
  if (body.schema_version !== 1) {
    throw validationError('schema_version', 'UNSUPPORTED_SCHEMA_VERSION');
  }
  const operationId = validateUuidField(body.operation_id, 'operation_id');
  const bookingId = validateUuidField(body.booking_id, 'booking_id');
  const scheduleId = validateUuidField(body.schedule_id, 'schedule_id');
  const paymentFact = validatePaymentFact(body.payment_fact, 'payment_fact');

  return {
    schemaVersion: 1,
    operationId,
    bookingId,
    reservationId,
    scheduleId,
    paymentFact
  };
}

function validateReleaseCommand(body, reservationIdParam) {
  const reservationId = validateUuidParam(reservationIdParam, 'reservation_id');
  assertAllowedKeys(body, ['schema_version', 'operation_id', 'booking_id', 'schedule_id', 'close_evidence', 'exception_reason']);
  if (body.schema_version !== 1) {
    throw validationError('schema_version', 'UNSUPPORTED_SCHEMA_VERSION');
  }
  const operationId = validateUuidField(body.operation_id, 'operation_id');
  const bookingId = validateUuidField(body.booking_id, 'booking_id');
  const scheduleId = validateUuidField(body.schedule_id, 'schedule_id');

  const ev = body.close_evidence;
  if (!ev || typeof ev !== 'object' || Array.isArray(ev)) {
    throw validationError('close_evidence', 'INVALID_CLOSE_EVIDENCE');
  }
  assertAllowedKeys(ev, [
    'schema_version',
    'operation_id',
    'booking_id',
    'fence_status',
    'reason',
    'outcome',
    'closed_at',
    'outcome_at',
    'payment_fact',
    'evidence_ref'
  ]);
  if (ev.schema_version !== 1) {
    throw validationError('close_evidence.schema_version', 'UNSUPPORTED_SCHEMA_VERSION');
  }
  const closeOpId = validateUuidField(ev.operation_id, 'close_evidence.operation_id');
  const closeBookingId = validateUuidField(ev.booking_id, 'close_evidence.booking_id');
  if (typeof ev.fence_status !== 'string' || ev.fence_status.trim().length === 0) {
    throw validationError('close_evidence.fence_status', 'INVALID_FENCE_STATUS');
  }
  if (!ALLOWED_CLOSE_REASONS.has(ev.reason)) {
    throw validationError('close_evidence.reason', 'INVALID_CLOSE_REASON');
  }
  if (!ALLOWED_CLOSE_OUTCOMES.has(ev.outcome)) {
    throw validationError('close_evidence.outcome', 'INVALID_CLOSE_OUTCOME');
  }
  const closedAt = parseIsoTimestampToMysqlUtc(ev.closed_at, 'close_evidence.closed_at');
  const outcomeAt = parseIsoTimestampToMysqlUtc(ev.outcome_at, 'close_evidence.outcome_at');
  const paymentFact = ev.payment_fact === null || ev.payment_fact === undefined
    ? null
    : validatePaymentFact(ev.payment_fact, 'close_evidence.payment_fact');

  let exceptionReason = null;
  if (body.exception_reason !== undefined && body.exception_reason !== null) {
    if (typeof body.exception_reason !== 'string' || !ALLOWED_EXCEPTION_REASONS.has(body.exception_reason)) {
      throw validationError('exception_reason', 'INVALID_EXCEPTION_REASON');
    }
    exceptionReason = body.exception_reason;
  }

  return {
    schemaVersion: 1,
    operationId,
    bookingId,
    reservationId,
    scheduleId,
    closeEvidence: {
      schema_version: 1,
      operation_id: closeOpId,
      booking_id: closeBookingId,
      fence_status: ev.fence_status.trim().toUpperCase(),
      reason: ev.reason,
      outcome: ev.outcome,
      closed_at: closedAt,
      outcome_at: outcomeAt,
      payment_fact: paymentFact,
      evidence_ref: ev.evidence_ref === undefined ? null : ev.evidence_ref
    },
    exceptionReason
  };
}

function validateBookingBindingQuery(query = {}) {
  assertAllowedQueryKeys(query, ['booking_id']);
  if (!query.booking_id) {
    throw new AppError({
      code: 'INVALID_QUERY',
      message: 'Query parameter booking_id wajib diisi.',
      statusCode: 400,
      retryable: false
    });
  }
  return {
    bookingId: validateUuidParam(String(query.booking_id).trim(), 'booking_id')
  };
}

module.exports = {
  ALLOWED_EXCEPTION_REASONS,
  validateHoldCommand,
  validateFinalizeCommand,
  validateReleaseCommand,
  validateBookingBindingQuery
};
