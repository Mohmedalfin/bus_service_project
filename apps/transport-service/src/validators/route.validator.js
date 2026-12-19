const { AppError } = require('@travel-booking/shared-utils');
const {
  validationError,
  assertAllowedKeys,
  assertAllowedQueryKeys,
  validateTrimmedString,
  validatePaginationQuery
} = require('./common.validator');

const ROUTE_CODE_REGEX = /^[A-Z0-9_-]{2,32}$/;
const ALLOWED_MASTER_STATUSES = new Set(['ACTIVE', 'INACTIVE']);

function validateRouteCreate(body) {
  assertAllowedKeys(body, ['route_code', 'origin_city', 'destination_city', 'boarding_point', 'dropping_point']);

  if (typeof body.route_code !== 'string') {
    throw validationError('route_code', 'INVALID_ROUTE_CODE');
  }
  const routeCode = body.route_code.trim().toUpperCase();
  if (!ROUTE_CODE_REGEX.test(routeCode)) {
    throw validationError('route_code', 'INVALID_ROUTE_CODE');
  }

  const originCity = validateTrimmedString(body.origin_city, 'origin_city', { min: 1, max: 100 });
  const destinationCity = validateTrimmedString(body.destination_city, 'destination_city', { min: 1, max: 100 });
  if (originCity.toLowerCase() === destinationCity.toLowerCase()) {
    throw validationError('destination_city', 'SAME_ORIGIN_DESTINATION', 'Kota asal dan kota tujuan tidak boleh sama.');
  }

  const boardingPoint = validateTrimmedString(body.boarding_point, 'boarding_point', { min: 1, max: 200 });
  const droppingPoint = validateTrimmedString(body.dropping_point, 'dropping_point', { min: 1, max: 200 });

  return {
    routeCode,
    originCity,
    destinationCity,
    boardingPoint,
    droppingPoint
  };
}

function validateRoutePatch(body) {
  assertAllowedKeys(body, ['origin_city', 'destination_city', 'boarding_point', 'dropping_point', 'status']);
  const keys = Object.keys(body);
  if (keys.length === 0) {
    throw validationError('body', 'AT_LEAST_ONE_FIELD_REQUIRED');
  }

  const patch = {};
  if (Object.prototype.hasOwnProperty.call(body, 'origin_city')) {
    patch.originCity = validateTrimmedString(body.origin_city, 'origin_city', { min: 1, max: 100 });
  }
  if (Object.prototype.hasOwnProperty.call(body, 'destination_city')) {
    patch.destinationCity = validateTrimmedString(body.destination_city, 'destination_city', { min: 1, max: 100 });
  }
  if (Object.prototype.hasOwnProperty.call(body, 'boarding_point')) {
    patch.boardingPoint = validateTrimmedString(body.boarding_point, 'boarding_point', { min: 1, max: 200 });
  }
  if (Object.prototype.hasOwnProperty.call(body, 'dropping_point')) {
    patch.droppingPoint = validateTrimmedString(body.dropping_point, 'dropping_point', { min: 1, max: 200 });
  }
  if (Object.prototype.hasOwnProperty.call(body, 'status')) {
    if (!ALLOWED_MASTER_STATUSES.has(body.status)) {
      throw validationError('status', 'INVALID_STATUS');
    }
    patch.status = body.status;
  }
  return patch;
}

function validateRouteListQuery(query = {}) {
  assertAllowedQueryKeys(query, ['page', 'limit', 'status', 'origin_city', 'destination_city']);
  const pagination = validatePaginationQuery(query);
  let status = null;
  if (query.status !== undefined) {
    const val = String(query.status).trim();
    if (!ALLOWED_MASTER_STATUSES.has(val)) {
      throw new AppError({
        code: 'INVALID_QUERY',
        message: 'Query parameter status harus ACTIVE atau INACTIVE.',
        statusCode: 400,
        retryable: false
      });
    }
    status = val;
  }
  const originCity = query.origin_city !== undefined ? String(query.origin_city).trim() : null;
  const destinationCity = query.destination_city !== undefined ? String(query.destination_city).trim() : null;
  if (originCity !== null && (originCity.length === 0 || originCity.length > 100)) {
    throw new AppError({ code: 'INVALID_QUERY', message: 'origin_city tidak valid.', statusCode: 400, retryable: false });
  }
  if (destinationCity !== null && (destinationCity.length === 0 || destinationCity.length > 100)) {
    throw new AppError({ code: 'INVALID_QUERY', message: 'destination_city tidak valid.', statusCode: 400, retryable: false });
  }
  return { ...pagination, status, originCity, destinationCity };
}

module.exports = {
  validateRouteCreate,
  validateRoutePatch,
  validateRouteListQuery
};
