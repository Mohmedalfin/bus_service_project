const { AppError, UUID_V4_REGEX } = require('@travel-booking/shared-utils');
const { parseIsoTimestampToMysqlUtc, mysqlUtcToEpochMicros } = require('../utils/time');

const ALLOWED_PAYMENT_STATUSES = new Set(['INITIATING', 'PENDING', 'UNKNOWN', 'SUCCESS', 'FAILED', 'EXPIRED', 'CANCELLED']);
const ALLOWED_CASE_STATUSES = new Set(['OPEN', 'NEEDS_REVIEW', 'RESOLVED']);
const ALLOWED_CLOSE_REASONS = new Set(['EXPIRY', 'CUSTOMER_CANCEL', 'PAYMENT_FAILED', 'CREATE_FAILURE']);
const ALLOWED_RECON_REASONS = new Set([
  'LATE_PAYMENT',
  'PAYMENT_TIME_UNVERIFIED',
  'TRIP_DEPARTED',
  'SEAT_OWNERSHIP_LOST',
  'POST_CONFIRMATION_ANOMALY',
  'AMOUNT_MISMATCH',
  'ORDER_MISMATCH'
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
    throw new AppError({ code: 'INVALID_REQUEST', message: 'Body harus berupa objek JSON.', statusCode: 400, retryable: false });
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
      throw new AppError({ code: 'INVALID_QUERY', message: `Query parameter ${key} tidak diizinkan.`, statusCode: 400, retryable: false });
    }
  }
}

function validateUuidParam(raw, paramName = 'id') {
  if (typeof raw !== 'string' || !UUID_V4_REGEX.test(raw)) {
    throw new AppError({ code: 'INVALID_ID', message: `Parameter ${paramName} harus berupa UUID v4 kanonik.`, statusCode: 400, retryable: false });
  }
  return raw;
}

function validateUuidField(raw, fieldName) {
  if (typeof raw !== 'string' || !UUID_V4_REGEX.test(raw)) {
    throw validationError(fieldName, 'INVALID_UUID');
  }
  return raw;
}

function validateEmptyBody(body) {
  assertAllowedKeys(body, []);
}

function validateMidtransWebhookPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError({ code: 'INVALID_REQUEST', message: 'Payload webhook tidak valid.', statusCode: 400, retryable: false });
  }
  const requiredStrings = ['order_id', 'status_code', 'gross_amount', 'signature_key'];
  for (const field of requiredStrings) {
    if (typeof body[field] !== 'string' || body[field].trim() === '') {
      throw new AppError({ code: 'INVALID_REQUEST', message: `Field webhook ${field} wajib berupa string.`, statusCode: 400, retryable: false });
    }
  }
  if (body.order_id.length > 64 || body.status_code.length > 16 || body.gross_amount.length > 32) {
    throw new AppError({ code: 'INVALID_REQUEST', message: 'Panjang field webhook melebihi batas.', statusCode: 400, retryable: false });
  }
  return {
    order_id: body.order_id,
    status_code: body.status_code,
    gross_amount: body.gross_amount,
    signature_key: body.signature_key
  };
}

function validateCloseCommand(body) {
  assertAllowedKeys(body, ['schema_version', 'operation_id', 'reason']);
  if (body.schema_version !== 1) {
    throw validationError('schema_version', 'UNSUPPORTED_SCHEMA_VERSION');
  }
  const operationId = validateUuidField(body.operation_id, 'operation_id');
  if (!ALLOWED_CLOSE_REASONS.has(body.reason)) {
    throw validationError('reason', 'INVALID_CLOSE_REASON');
  }
  return { schemaVersion: 1, operationId, reason: body.reason };
}

function validateReconciliationCaseCommand(body) {
  assertAllowedKeys(body, ['schema_version', 'operation_id', 'payment_id', 'observation_id', 'reason', 'finalize_operation_id', 'evidence_ref']);
  if (body.schema_version !== 1) {
    throw validationError('schema_version', 'UNSUPPORTED_SCHEMA_VERSION');
  }
  const operationId = validateUuidField(body.operation_id, 'operation_id');
  const paymentId = validateUuidField(body.payment_id, 'payment_id');
  const observationId = validateUuidField(body.observation_id, 'observation_id');
  if (!ALLOWED_RECON_REASONS.has(body.reason)) {
    throw validationError('reason', 'INVALID_CASE_REASON');
  }
  const finalizeOperationId = body.finalize_operation_id === undefined || body.finalize_operation_id === null
    ? null
    : validateUuidField(body.finalize_operation_id, 'finalize_operation_id');
  const evidenceRef = body.evidence_ref === undefined || body.evidence_ref === null
    ? null
    : String(body.evidence_ref).trim().slice(0, 128);

  return {
    schemaVersion: 1,
    operationId,
    paymentId,
    observationId,
    reason: body.reason,
    finalizeOperationId,
    evidenceRef
  };
}

function validateAdminListQuery(query = {}, allowedStatuses) {
  assertAllowedQueryKeys(query, ['page', 'limit', 'status', 'booking_id', 'from', 'to']);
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
    if (!allowedStatuses.has(val)) {
      throw new AppError({ code: 'INVALID_QUERY', message: 'status tidak valid.', statusCode: 400, retryable: false });
    }
    status = val;
  }
  const bookingId = query.booking_id !== undefined ? validateUuidParam(String(query.booking_id).trim(), 'booking_id') : null;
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
  return { page, limit, offset: (page - 1) * limit, status, bookingId, fromUtc, toUtc };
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
  ALLOWED_PAYMENT_STATUSES,
  ALLOWED_CASE_STATUSES,
  assertAllowedQueryKeys,
  validateUuidParam,
  validateEmptyBody,
  validateMidtransWebhookPayload,
  validateCloseCommand,
  validateReconciliationCaseCommand,
  validateAdminListQuery,
  validateMetricsQuery
};
