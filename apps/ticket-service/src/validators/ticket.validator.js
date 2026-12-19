const { AppError, UUID_V4_REGEX } = require('@travel-booking/shared-utils');
const { decodeCanonicalQr } = require('../security/qr-codec');
const { parseIsoTimestampToMysqlUtc, mysqlUtcToEpochMicros } = require('../utils/time');

function requirePlainObject(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: 'Body permintaan harus berupa objek JSON.',
      statusCode: 422,
      retryable: false
    });
  }
}

function rejectUnknownFields(obj, allowed) {
  const unknown = Object.keys(obj).filter((key) => !allowed.has(key));
  if (unknown.length > 0) {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: `Field tidak dikenal: ${unknown.join(', ')}.`,
      statusCode: 422,
      retryable: false
    });
  }
}

function assertUuidV4(value, fieldName, statusCode = 400, code = 'INVALID_ID') {
  if (typeof value !== 'string' || !UUID_V4_REGEX.test(value)) {
    throw new AppError({
      code,
      message: `${fieldName} harus berupa UUID v4 yang valid.`,
      statusCode,
      retryable: false
    });
  }
  return value;
}

function validateIssueCommand(body) {
  requirePlainObject(body);
  rejectUnknownFields(body, new Set(['schema_version', 'operation_id', 'booking_id']));
  if (body.schema_version !== 1) {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: 'schema_version harus bernilai 1.',
      statusCode: 422,
      retryable: false
    });
  }
  const operationId = assertUuidV4(body.operation_id, 'operation_id', 422, 'VALIDATION_FAILED');
  const bookingId = assertUuidV4(body.booking_id, 'booking_id', 422, 'VALIDATION_FAILED');
  return { schemaVersion: 1, operationId, bookingId };
}

function validateBookingIdQuery(query) {
  const bookingId = query && query.booking_id;
  if (Array.isArray(bookingId)) {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: 'Query booking_id tidak boleh duplikat.',
      statusCode: 422,
      retryable: false
    });
  }
  return assertUuidV4(bookingId, 'booking_id', 400, 'INVALID_ID');
}

function validateScanInput(body) {
  requirePlainObject(body);
  rejectUnknownFields(body, new Set(['schedule_id', 'qr_code']));
  const scheduleId = assertUuidV4(body.schedule_id, 'schedule_id', 422, 'VALIDATION_FAILED');
  if (typeof body.qr_code !== 'string' || body.qr_code.length === 0 || body.qr_code.length > 128) {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: 'qr_code wajib berupa string non-kosong.',
      statusCode: 422,
      retryable: false
    });
  }
  return { scheduleId, qrCode: body.qr_code };
}

function validateCheckinCommand(body) {
  requirePlainObject(body);
  rejectUnknownFields(body, new Set(['schema_version', 'operation_id', 'schedule_id', 'qr_code']));
  if (body.schema_version !== 1) {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: 'schema_version harus bernilai 1.',
      statusCode: 422,
      retryable: false
    });
  }
  const operationId = assertUuidV4(body.operation_id, 'operation_id', 422, 'VALIDATION_FAILED');
  const scheduleId = assertUuidV4(body.schedule_id, 'schedule_id', 422, 'VALIDATION_FAILED');
  const qrBuffer = decodeCanonicalQr(body.qr_code);
  if (!qrBuffer) {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: 'Format qr_code tidak valid.',
      statusCode: 422,
      retryable: false
    });
  }
  return { schemaVersion: 1, operationId, scheduleId, qrBuffer };
}

function validateManifestQuery(query) {
  const rawPage = query && query.page !== undefined ? query.page : '1';
  const rawLimit = query && query.limit !== undefined ? query.limit : '50';
  if (Array.isArray(rawPage) || Array.isArray(rawLimit)) {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: 'Parameter paginasi tidak boleh duplikat.',
      statusCode: 422,
      retryable: false
    });
  }
  const page = Number(rawPage);
  const limit = Number(rawLimit);
  if (!Number.isInteger(page) || page < 1 || page > 1000) {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: 'page harus berupa bilangan bulat 1..1000.',
      statusCode: 422,
      retryable: false
    });
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: 'limit harus berupa bilangan bulat 1..100.',
      statusCode: 422,
      retryable: false
    });
  }
  return { page, limit, offset: (page - 1) * limit };
}

function validateMetricsQuery(query) {
  const rawStart = query && query.start_utc;
  const rawEnd = query && query.end_utc;
  if (Array.isArray(rawStart) || Array.isArray(rawEnd)) {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: 'Parameter rentang waktu tidak boleh duplikat.',
      statusCode: 422,
      retryable: false
    });
  }
  const startUtc = parseIsoTimestampToMysqlUtc(rawStart, 'start_utc');
  const endUtc = parseIsoTimestampToMysqlUtc(rawEnd, 'end_utc');
  if (mysqlUtcToEpochMicros(endUtc) <= mysqlUtcToEpochMicros(startUtc)) {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: 'end_utc harus lebih besar dari start_utc.',
      statusCode: 422,
      retryable: false
    });
  }
  return { startUtc, endUtc };
}

module.exports = {
  assertUuidV4,
  validateIssueCommand,
  validateBookingIdQuery,
  validateScanInput,
  validateCheckinCommand,
  validateManifestQuery,
  validateMetricsQuery
};
