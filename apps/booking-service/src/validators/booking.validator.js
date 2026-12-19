const { AppError, UUID_V4_REGEX, MAX_SAFE_IDR } = require('@travel-booking/shared-utils');
const { parseIsoTimestampToMysqlUtc, mysqlUtcToEpochMicros } = require('../utils/time');

const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9_-]{16,128}$/;
const SEAT_LABEL_REGEX = /^[A-Z0-9_-]{1,16}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[+0-9][0-9\s()-]{5,31}$/;
const ALLOWED_BOOKING_STATUSES = new Set([
  'CREATING',
  'PENDING_PAYMENT',
  'CONFIRMING',
  'CLOSING',
  'CONFIRMED',
  'EXPIRED',
  'CANCELLED',
  'FAILED',
  'PAYMENT_EXCEPTION'
]);

function validationError(field, reason, message = 'Input tidak valid.') {
  return new AppError({
    code: 'VALIDATION_FAILED',
    message,
    statusCode: 422,
    retryable: false,
    details: [{ field, reason }]
  });
}

function assertAllowedKeys(obj, allowedKeys) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new AppError({
      code: 'INVALID_REQUEST',
      message: 'Body harus berupa objek JSON.',
      statusCode: 400,
      retryable: false
    });
  }
  const allowed = new Set(allowedKeys);
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      throw validationError(key, 'UNKNOWN_FIELD', `Field ${key} tidak diizinkan.`);
    }
  }
}

function assertAllowedQueryKeys(query, allowedKeys) {
  const allowed = new Set(allowedKeys);
  for (const key of Object.keys(query || {})) {
    if (!allowed.has(key)) {
      throw new AppError({
        code: 'INVALID_QUERY',
        message: `Query parameter ${key} tidak diizinkan.`,
        statusCode: 400,
        retryable: false
      });
    }
  }
}

function validateUuidParam(raw, paramName = 'id') {
  if (typeof raw !== 'string' || !UUID_V4_REGEX.test(raw)) {
    throw new AppError({
      code: 'INVALID_ID',
      message: `Parameter ${paramName} harus berupa UUID v4 kanonik.`,
      statusCode: 400,
      retryable: false
    });
  }
  return raw;
}

function validateUuidField(raw, fieldName) {
  if (typeof raw !== 'string' || !UUID_V4_REGEX.test(raw)) {
    throw validationError(fieldName, 'INVALID_UUID');
  }
  return raw;
}

function validateIdempotencyKey(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw new AppError({
      code: 'IDEMPOTENCY_KEY_REQUIRED',
      message: 'Header Idempotency-Key wajib disertakan.',
      statusCode: 400,
      retryable: false
    });
  }
  const key = raw.trim();
  if (!IDEMPOTENCY_KEY_REGEX.test(key)) {
    throw new AppError({
      code: 'INVALID_REQUEST',
      message: 'Format Idempotency-Key tidak valid.',
      statusCode: 400,
      retryable: false
    });
  }
  return key;
}

function validateCreateBooking(body, rawIdempotencyKey, { maxSeats = 4 } = {}) {
  const idempotencyKey = validateIdempotencyKey(rawIdempotencyKey);
  assertAllowedKeys(body, ['schedule_id', 'expected_unit_price', 'items', 'contact']);

  const scheduleId = validateUuidField(body.schedule_id, 'schedule_id');

  let expectedUnitPrice = null;
  if (body.expected_unit_price !== undefined && body.expected_unit_price !== null) {
    if (!Number.isSafeInteger(body.expected_unit_price) || body.expected_unit_price <= 0 || body.expected_unit_price > MAX_SAFE_IDR) {
      throw validationError('expected_unit_price', 'INVALID_UNIT_PRICE');
    }
    expectedUnitPrice = body.expected_unit_price;
  }

  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > maxSeats) {
    throw validationError('items', 'INVALID_SEAT_COUNT', `Jumlah kursi harus 1–${maxSeats}.`);
  }

  const seenSeatIds = new Set();
  const seenLabels = new Set();
  const items = [];

  for (let i = 0; i < body.items.length; i += 1) {
    const item = body.items[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw validationError(`items[${i}]`, 'INVALID_ITEM');
    }
    assertAllowedKeys(item, ['schedule_seat_id', 'seat_label', 'passenger_name']);
    const seatId = validateUuidField(item.schedule_seat_id, `items[${i}].schedule_seat_id`);
    if (typeof item.seat_label !== 'string') {
      throw validationError(`items[${i}].seat_label`, 'INVALID_SEAT_LABEL');
    }
    const label = item.seat_label.trim().toUpperCase();
    if (!SEAT_LABEL_REGEX.test(label)) {
      throw validationError(`items[${i}].seat_label`, 'INVALID_SEAT_LABEL');
    }
    if (seenSeatIds.has(seatId)) {
      throw validationError(`items[${i}].schedule_seat_id`, 'DUPLICATE_SEAT_ID');
    }
    if (seenLabels.has(label)) {
      throw validationError(`items[${i}].seat_label`, 'DUPLICATE_SEAT_LABEL');
    }
    seenSeatIds.add(seatId);
    seenLabels.add(label);

    if (typeof item.passenger_name !== 'string') {
      throw validationError(`items[${i}].passenger_name`, 'INVALID_PASSENGER_NAME');
    }
    const passengerName = item.passenger_name.trim();
    if (passengerName.length === 0 || passengerName.length > 120) {
      throw validationError(`items[${i}].passenger_name`, 'INVALID_PASSENGER_NAME');
    }

    items.push({
      schedule_seat_id: seatId,
      seat_label: label,
      passenger_name: passengerName
    });
  }

  // Canonicalize by seat ID while preserving passenger_name pairing.
  items.sort((a, b) => a.schedule_seat_id.localeCompare(b.schedule_seat_id));

  if (!body.contact || typeof body.contact !== 'object' || Array.isArray(body.contact)) {
    throw validationError('contact', 'INVALID_CONTACT');
  }
  assertAllowedKeys(body.contact, ['name', 'email', 'phone']);
  if (typeof body.contact.name !== 'string' || body.contact.name.trim().length === 0 || body.contact.name.trim().length > 120) {
    throw validationError('contact.name', 'INVALID_CONTACT_NAME');
  }
  if (typeof body.contact.email !== 'string') {
    throw validationError('contact.email', 'INVALID_CONTACT_EMAIL');
  }
  const email = body.contact.email.trim().toLowerCase();
  if (email.length === 0 || email.length > 254 || !EMAIL_REGEX.test(email)) {
    throw validationError('contact.email', 'INVALID_CONTACT_EMAIL');
  }
  if (typeof body.contact.phone !== 'string') {
    throw validationError('contact.phone', 'INVALID_CONTACT_PHONE');
  }
  const phone = body.contact.phone.trim();
  if (phone.length === 0 || phone.length > 32 || !PHONE_REGEX.test(phone)) {
    throw validationError('contact.phone', 'INVALID_CONTACT_PHONE');
  }

  return {
    idempotencyKey,
    scheduleId,
    expectedUnitPrice,
    items,
    contact: {
      name: body.contact.name.trim(),
      email,
      phone
    }
  };
}

function validateEmptyBody(body) {
  assertAllowedKeys(body, []);
}

function validatePaymentDelivery(body) {
  assertAllowedKeys(body, ['schema_version', 'event_id', 'fact', 'payment_case_id', 'reason_code']);
  if (body.schema_version !== 1) {
    throw validationError('schema_version', 'UNSUPPORTED_SCHEMA_VERSION');
  }
  const eventId = validateUuidField(body.event_id, 'event_id');
  const fact = body.fact;
  if (!fact || typeof fact !== 'object' || Array.isArray(fact)) {
    throw validationError('fact', 'INVALID_PAYMENT_FACT');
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
    throw validationError('fact.schema_version', 'UNSUPPORTED_SCHEMA_VERSION');
  }
  const paymentId = validateUuidField(fact.payment_id, 'fact.payment_id');
  const bookingId = validateUuidField(fact.booking_id, 'fact.booking_id');
  const reservationId = validateUuidField(fact.reservation_id, 'fact.reservation_id');
  if (typeof fact.provider_order_id !== 'string' || fact.provider_order_id.trim().length === 0 || fact.provider_order_id.length > 100) {
    throw validationError('fact.provider_order_id', 'INVALID_PROVIDER_ORDER_ID');
  }
  if (!Number.isSafeInteger(fact.amount) || fact.amount <= 0 || fact.amount > MAX_SAFE_IDR) {
    throw validationError('fact.amount', 'INVALID_AMOUNT');
  }
  if (typeof fact.currency !== 'string' || fact.currency.trim().length !== 3) {
    throw validationError('fact.currency', 'INVALID_CURRENCY');
  }
  if (typeof fact.status !== 'string' || fact.status.trim().length === 0) {
    throw validationError('fact.status', 'INVALID_STATUS');
  }
  if (!Number.isInteger(fact.fact_version) || fact.fact_version < 1) {
    throw validationError('fact.fact_version', 'INVALID_FACT_VERSION');
  }
  const observationId = validateUuidField(fact.observation_id, 'fact.observation_id');
  const verifiedAt = fact.verified_at === null || fact.verified_at === undefined
    ? null
    : parseIsoTimestampToMysqlUtc(fact.verified_at, 'fact.verified_at');
  const paidAt = fact.paid_at === null || fact.paid_at === undefined
    ? null
    : parseIsoTimestampToMysqlUtc(fact.paid_at, 'fact.paid_at');

  const paymentCaseId = body.payment_case_id === null || body.payment_case_id === undefined
    ? null
    : validateUuidField(body.payment_case_id, 'payment_case_id');
  const reasonCode = body.reason_code === null || body.reason_code === undefined
    ? null
    : String(body.reason_code).trim().slice(0, 64);

  return {
    schemaVersion: 1,
    eventId,
    paymentCaseId,
    reasonCode,
    fact: {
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
    }
  };
}

function validateHistoryQuery(query = {}) {
  assertAllowedQueryKeys(query, ['page', 'limit', 'status', 'schedule_id', 'from', 'to']);
  const parseIntParam = (raw, def, min, max, field) => {
    if (raw === undefined) {
      return def;
    }
    const str = String(raw).trim();
    if (!/^\d+$/.test(str)) {
      throw new AppError({ code: 'INVALID_QUERY', message: `${field} harus bilangan bulat.`, statusCode: 400, retryable: false });
    }
    const n = Number(str);
    if (!Number.isSafeInteger(n) || n < min || n > max) {
      throw new AppError({ code: 'INVALID_QUERY', message: `${field} harus antara ${min} dan ${max}.`, statusCode: 400, retryable: false });
    }
    return n;
  };

  const page = parseIntParam(query.page, 1, 1, 10000, 'page');
  const limit = parseIntParam(query.limit, 20, 1, 100, 'limit');

  let status = null;
  if (query.status !== undefined) {
    const val = String(query.status).trim();
    if (!ALLOWED_BOOKING_STATUSES.has(val)) {
      throw new AppError({ code: 'INVALID_QUERY', message: 'status booking tidak valid.', statusCode: 400, retryable: false });
    }
    status = val;
  }

  const scheduleId = query.schedule_id !== undefined ? validateUuidParam(String(query.schedule_id).trim(), 'schedule_id') : null;
  let fromUtc = null;
  let toUtc = null;
  if (query.from !== undefined) {
    try {
      fromUtc = parseIsoTimestampToMysqlUtc(String(query.from).trim(), 'from');
    } catch (_err) {
      throw new AppError({ code: 'INVALID_QUERY', message: 'from tidak valid.', statusCode: 400, retryable: false });
    }
  }
  if (query.to !== undefined) {
    try {
      toUtc = parseIsoTimestampToMysqlUtc(String(query.to).trim(), 'to');
    } catch (_err) {
      throw new AppError({ code: 'INVALID_QUERY', message: 'to tidak valid.', statusCode: 400, retryable: false });
    }
  }

  return { page, limit, offset: (page - 1) * limit, status, scheduleId, fromUtc, toUtc };
}

function validateMetricsQuery(query = {}) {
  assertAllowedQueryKeys(query, ['start_utc', 'end_utc']);
  if (!query.start_utc || !query.end_utc) {
    throw new AppError({ code: 'INVALID_QUERY', message: 'start_utc dan end_utc wajib diisi.', statusCode: 400, retryable: false });
  }
  let startUtc;
  let endUtc;
  try {
    startUtc = parseIsoTimestampToMysqlUtc(String(query.start_utc).trim(), 'start_utc');
    endUtc = parseIsoTimestampToMysqlUtc(String(query.end_utc).trim(), 'end_utc');
  } catch (_err) {
    throw new AppError({ code: 'INVALID_QUERY', message: 'Format start_utc atau end_utc tidak valid.', statusCode: 400, retryable: false });
  }
  if (mysqlUtcToEpochMicros(endUtc) <= mysqlUtcToEpochMicros(startUtc)) {
    throw new AppError({ code: 'INVALID_QUERY', message: 'end_utc harus lebih besar dari start_utc.', statusCode: 400, retryable: false });
  }
  return { startUtc, endUtc };
}

module.exports = {
  validateUuidParam,
  validateIdempotencyKey,
  validateCreateBooking,
  validateEmptyBody,
  validatePaymentDelivery,
  validateHistoryQuery,
  validateMetricsQuery
};
