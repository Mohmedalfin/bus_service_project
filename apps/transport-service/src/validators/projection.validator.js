const { AppError } = require('@travel-booking/shared-utils');
const {
  assertAllowedQueryKeys,
  validateUuidParam,
  validatePaginationQuery
} = require('./common.validator');
const { wibDateToUtcRange, parseIsoTimestampToMysqlUtc, mysqlUtcToEpochMicros } = require('../utils/time');

const ALLOWED_VEHICLE_TYPES = new Set(['BUS', 'TRAVEL']);

function validateTripSearchQuery(query = {}) {
  assertAllowedQueryKeys(query, ['origin_city', 'destination_city', 'date', 'page', 'limit', 'vehicle_type']);
  const pagination = validatePaginationQuery(query);

  const originCity = typeof query.origin_city === 'string' ? query.origin_city.trim() : '';
  const destinationCity = typeof query.destination_city === 'string' ? query.destination_city.trim() : '';
  if (!originCity || originCity.length > 100 || !destinationCity || destinationCity.length > 100) {
    throw new AppError({
      code: 'INVALID_QUERY',
      message: 'origin_city dan destination_city wajib diisi.',
      statusCode: 400,
      retryable: false
    });
  }

  const { startUtc, endUtc } = wibDateToUtcRange(query.date, 'date');

  let vehicleType = null;
  if (query.vehicle_type !== undefined) {
    const val = String(query.vehicle_type).trim();
    if (!ALLOWED_VEHICLE_TYPES.has(val)) {
      throw new AppError({
        code: 'INVALID_QUERY',
        message: 'vehicle_type harus BUS atau TRAVEL.',
        statusCode: 400,
        retryable: false
      });
    }
    vehicleType = val;
  }

  return { ...pagination, originCity, destinationCity, startUtc, endUtc, vehicleType };
}

function validateMetricsQuery(query = {}) {
  assertAllowedQueryKeys(query, ['start_utc', 'end_utc']);
  if (!query.start_utc || !query.end_utc) {
    throw new AppError({
      code: 'INVALID_QUERY',
      message: 'start_utc dan end_utc wajib diisi.',
      statusCode: 400,
      retryable: false
    });
  }
  let startUtc;
  let endUtc;
  try {
    startUtc = parseIsoTimestampToMysqlUtc(String(query.start_utc).trim(), 'start_utc');
    endUtc = parseIsoTimestampToMysqlUtc(String(query.end_utc).trim(), 'end_utc');
  } catch (_err) {
    throw new AppError({
      code: 'INVALID_QUERY',
      message: 'Format start_utc atau end_utc tidak valid.',
      statusCode: 400,
      retryable: false
    });
  }
  if (mysqlUtcToEpochMicros(endUtc) <= mysqlUtcToEpochMicros(startUtc)) {
    throw new AppError({
      code: 'INVALID_QUERY',
      message: 'end_utc harus lebih besar dari start_utc.',
      statusCode: 400,
      retryable: false
    });
  }
  return { startUtc, endUtc };
}

function validateCheckinContextQuery(query = {}) {
  assertAllowedQueryKeys(query, ['operator_id']);
  return {
    operatorId: validateUuidParam(String(query.operator_id || '').trim(), 'operator_id')
  };
}

module.exports = {
  validateTripSearchQuery,
  validateMetricsQuery,
  validateCheckinContextQuery
};
