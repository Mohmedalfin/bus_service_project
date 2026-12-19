const { AppError } = require('@travel-booking/shared-utils');
const {
  validationError,
  assertAllowedKeys,
  assertAllowedQueryKeys,
  validateTrimmedString,
  validatePaginationQuery
} = require('./common.validator');

const MAX_FLEET_CAPACITY = 100;
const FLEET_CODE_REGEX = /^[A-Z0-9_-]{2,32}$/;
const SEAT_LABEL_REGEX = /^[A-Z0-9_-]{1,16}$/;
const ALLOWED_VEHICLE_TYPES = new Set(['BUS', 'TRAVEL']);
const ALLOWED_MASTER_STATUSES = new Set(['ACTIVE', 'INACTIVE']);

function validateSeatsLayout(capacityRaw, seatsRaw) {
  if (!Number.isInteger(capacityRaw) || capacityRaw < 1 || capacityRaw > MAX_FLEET_CAPACITY) {
    throw validationError('capacity', 'INVALID_CAPACITY', `Kapasitas armada harus 1–${MAX_FLEET_CAPACITY}.`);
  }
  if (!Array.isArray(seatsRaw) || seatsRaw.length !== capacityRaw) {
    throw validationError('seats', 'CAPACITY_MISMATCH', 'Jumlah kursi harus tepat sama dengan kapasitas armada.');
  }

  const seenLabels = new Set();
  const seenOrders = new Set();
  const normalizedSeats = [];

  for (let i = 0; i < seatsRaw.length; i += 1) {
    const item = seatsRaw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw validationError(`seats[${i}]`, 'INVALID_SEAT');
    }
    assertAllowedKeys(item, ['seat_label', 'sort_order']);

    if (typeof item.seat_label !== 'string') {
      throw validationError(`seats[${i}].seat_label`, 'INVALID_SEAT_LABEL');
    }
    const label = item.seat_label.trim().toUpperCase();
    if (!SEAT_LABEL_REGEX.test(label)) {
      throw validationError(`seats[${i}].seat_label`, 'INVALID_SEAT_LABEL');
    }
    if (seenLabels.has(label)) {
      throw validationError(`seats[${i}].seat_label`, 'DUPLICATE_SEAT_LABEL', 'Label kursi tidak boleh duplikat.');
    }
    seenLabels.add(label);

    if (!Number.isInteger(item.sort_order) || item.sort_order < 1 || item.sort_order > 65535) {
      throw validationError(`seats[${i}].sort_order`, 'INVALID_SORT_ORDER');
    }
    if (seenOrders.has(item.sort_order)) {
      throw validationError(`seats[${i}].sort_order`, 'DUPLICATE_SORT_ORDER', 'sort_order kursi tidak boleh duplikat.');
    }
    seenOrders.add(item.sort_order);

    normalizedSeats.push({ seat_label: label, sort_order: item.sort_order });
  }

  normalizedSeats.sort((a, b) => a.sort_order - b.sort_order);
  return { capacity: capacityRaw, seats: normalizedSeats };
}

function validateFleetCreate(body) {
  assertAllowedKeys(body, ['fleet_code', 'name', 'vehicle_type', 'capacity', 'seats']);

  if (typeof body.fleet_code !== 'string') {
    throw validationError('fleet_code', 'INVALID_FLEET_CODE');
  }
  const fleetCode = body.fleet_code.trim().toUpperCase();
  if (!FLEET_CODE_REGEX.test(fleetCode)) {
    throw validationError('fleet_code', 'INVALID_FLEET_CODE');
  }

  const name = validateTrimmedString(body.name, 'name', { min: 1, max: 100 });
  if (!ALLOWED_VEHICLE_TYPES.has(body.vehicle_type)) {
    throw validationError('vehicle_type', 'INVALID_VEHICLE_TYPE');
  }

  const { capacity, seats } = validateSeatsLayout(body.capacity, body.seats);
  return {
    fleetCode,
    name,
    vehicleType: body.vehicle_type,
    capacity,
    seats
  };
}

function validateFleetPatch(body) {
  assertAllowedKeys(body, ['name', 'status']);
  const hasName = Object.prototype.hasOwnProperty.call(body, 'name');
  const hasStatus = Object.prototype.hasOwnProperty.call(body, 'status');
  if (!hasName && !hasStatus) {
    throw validationError('body', 'AT_LEAST_ONE_FIELD_REQUIRED');
  }
  const patch = {};
  if (hasName) {
    patch.name = validateTrimmedString(body.name, 'name', { min: 1, max: 100 });
  }
  if (hasStatus) {
    if (!ALLOWED_MASTER_STATUSES.has(body.status)) {
      throw validationError('status', 'INVALID_STATUS');
    }
    patch.status = body.status;
  }
  return patch;
}

function validateFleetLayoutReplace(body) {
  assertAllowedKeys(body, ['capacity', 'seats']);
  return validateSeatsLayout(body.capacity, body.seats);
}

function validateFleetListQuery(query = {}) {
  assertAllowedQueryKeys(query, ['page', 'limit', 'status', 'vehicle_type']);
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
  let vehicleType = null;
  if (query.vehicle_type !== undefined) {
    const val = String(query.vehicle_type).trim();
    if (!ALLOWED_VEHICLE_TYPES.has(val)) {
      throw new AppError({
        code: 'INVALID_QUERY',
        message: 'Query parameter vehicle_type harus BUS atau TRAVEL.',
        statusCode: 400,
        retryable: false
      });
    }
    vehicleType = val;
  }
  return { ...pagination, status, vehicleType };
}

module.exports = {
  MAX_FLEET_CAPACITY,
  validateFleetCreate,
  validateFleetPatch,
  validateFleetLayoutReplace,
  validateFleetListQuery
};
