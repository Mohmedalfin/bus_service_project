const { AppError, MAX_SAFE_IDR } = require('@travel-booking/shared-utils');
const {
  validationError,
  assertAllowedKeys,
  assertAllowedQueryKeys,
  validateUuidField,
  validateUuidParam,
  validatePaginationQuery
} = require('./common.validator');
const { parseIsoTimestampToMysqlUtc, mysqlUtcToEpochMicros } = require('../utils/time');

const ALLOWED_SCHEDULE_STATUSES = new Set(['DRAFT', 'PUBLISHED', 'CANCELLED', 'DEPARTED', 'COMPLETED']);

function validateUnitPrice(raw) {
  if (!Number.isSafeInteger(raw) || raw <= 0 || raw > MAX_SAFE_IDR) {
    throw validationError('unit_price', 'INVALID_UNIT_PRICE', 'Harga satuan harus integer IDR positif.');
  }
  return raw;
}

function validateScheduleCreate(body) {
  assertAllowedKeys(body, ['route_id', 'fleet_id', 'departure_at', 'arrival_at', 'unit_price']);

  const routeId = validateUuidField(body.route_id, 'route_id');
  const fleetId = validateUuidField(body.fleet_id, 'fleet_id');
  const departureAt = parseIsoTimestampToMysqlUtc(body.departure_at, 'departure_at');
  const arrivalAt = parseIsoTimestampToMysqlUtc(body.arrival_at, 'arrival_at');
  const unitPrice = validateUnitPrice(body.unit_price);

  if (mysqlUtcToEpochMicros(arrivalAt) <= mysqlUtcToEpochMicros(departureAt)) {
    throw validationError('arrival_at', 'ARRIVAL_BEFORE_DEPARTURE', 'Waktu tiba harus setelah waktu keberangkatan.');
  }

  return { routeId, fleetId, departureAt, arrivalAt, unitPrice };
}

function validateSchedulePatch(body) {
  assertAllowedKeys(body, ['route_id', 'fleet_id', 'departure_at', 'arrival_at', 'unit_price']);
  if (Object.keys(body).length === 0) {
    throw validationError('body', 'AT_LEAST_ONE_FIELD_REQUIRED');
  }

  const patch = {};
  if (Object.prototype.hasOwnProperty.call(body, 'route_id')) {
    patch.routeId = validateUuidField(body.route_id, 'route_id');
  }
  if (Object.prototype.hasOwnProperty.call(body, 'fleet_id')) {
    patch.fleetId = validateUuidField(body.fleet_id, 'fleet_id');
  }
  if (Object.prototype.hasOwnProperty.call(body, 'departure_at')) {
    patch.departureAt = parseIsoTimestampToMysqlUtc(body.departure_at, 'departure_at');
  }
  if (Object.prototype.hasOwnProperty.call(body, 'arrival_at')) {
    patch.arrivalAt = parseIsoTimestampToMysqlUtc(body.arrival_at, 'arrival_at');
  }
  if (Object.prototype.hasOwnProperty.call(body, 'unit_price')) {
    patch.unitPrice = validateUnitPrice(body.unit_price);
  }
  return patch;
}

function validateEmptyCommandBody(body) {
  assertAllowedKeys(body, []);
}

function parseDepartureRange(query) {
  let fromUtc = null;
  let toUtc = null;
  if (query.from !== undefined) {
    try {
      fromUtc = parseIsoTimestampToMysqlUtc(String(query.from).trim(), 'from');
    } catch (_err) {
      throw new AppError({ code: 'INVALID_QUERY', message: 'Query parameter from tidak valid.', statusCode: 400, retryable: false });
    }
  }
  if (query.to !== undefined) {
    try {
      toUtc = parseIsoTimestampToMysqlUtc(String(query.to).trim(), 'to');
    } catch (_err) {
      throw new AppError({ code: 'INVALID_QUERY', message: 'Query parameter to tidak valid.', statusCode: 400, retryable: false });
    }
  }
  return { fromUtc, toUtc };
}

function validateOwnScheduleListQuery(query = {}) {
  assertAllowedQueryKeys(query, ['page', 'limit', 'from', 'to']);
  return { ...validatePaginationQuery(query), ...parseDepartureRange(query) };
}

function validateScheduleListQuery(query = {}) {
  assertAllowedQueryKeys(query, ['page', 'limit', 'status', 'route_id', 'fleet_id', 'from', 'to']);
  const pagination = validatePaginationQuery(query);

  let status = null;
  if (query.status !== undefined) {
    const val = String(query.status).trim();
    if (!ALLOWED_SCHEDULE_STATUSES.has(val)) {
      throw new AppError({
        code: 'INVALID_QUERY',
        message: 'Query parameter status jadwal tidak valid.',
        statusCode: 400,
        retryable: false
      });
    }
    status = val;
  }

  const routeId = query.route_id !== undefined ? validateUuidParam(String(query.route_id).trim(), 'route_id') : null;
  const fleetId = query.fleet_id !== undefined ? validateUuidParam(String(query.fleet_id).trim(), 'fleet_id') : null;

  return { ...pagination, status, routeId, fleetId, ...parseDepartureRange(query) };
}

module.exports = {
  validateScheduleCreate,
  validateSchedulePatch,
  validateEmptyCommandBody,
  validateOwnScheduleListQuery,
  validateScheduleListQuery
};
