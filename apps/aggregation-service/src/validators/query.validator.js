const { AppError, UUID_V4_REGEX } = require('@travel-booking/shared-utils');

const BOOKING_STATUSES = ['CREATING', 'PENDING_PAYMENT', 'CONFIRMING', 'CLOSING', 'CONFIRMED', 'EXPIRED', 'CANCELLED', 'FAILED', 'PAYMENT_EXCEPTION'];
function invalidQuery() { return new AppError({ code: 'INVALID_QUERY', message: 'Parameter query tidak valid.', statusCode: 400, retryable: false }); }
function uuid(value) {
  if (typeof value !== 'string' || !UUID_V4_REGEX.test(value)) { throw new AppError({ code: 'INVALID_ID', message: 'ID harus UUID v4.', statusCode: 400, retryable: false }); }
  return value;
}
function localDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) { throw invalidQuery(); }
  const midnight = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== value) { throw invalidQuery(); }
  return midnight - 7 * 3600000;
}
function dateRange(query, required = false) {
  if (query.from === undefined && query.to === undefined && !required) { return null; }
  const start = localDate(query.from);
  const end = localDate(query.to);
  if (end <= start || end - start > 366 * 86400000) { throw invalidQuery(); }
  return { from: query.from, to: query.to, timezone: 'Asia/Jakarta', start_utc: new Date(start).toISOString(), end_utc: new Date(end).toISOString() };
}
function validateQuery(query, kind) {
  const fields = {
    search: ['origin_city', 'destination_city', 'date', 'page', 'limit', 'vehicle_type'],
    history: ['page', 'limit', 'status', 'from', 'to'],
    adminList: ['page', 'limit', 'status', 'schedule_id', 'from', 'to'],
    dashboard: ['from', 'to'], manifest: ['page', 'limit'], none: []
  }[kind];
  for (const [key, value] of Object.entries(query)) {
    if (!fields.includes(key) || typeof value !== 'string') { throw invalidQuery(); }
  }
  const normalized = {};
  if (fields.includes('page')) {
    for (const [key, defaultValue, max] of [['page', 1, 10000], ['limit', 20, 100]]) {
      const raw = query[key] ?? String(defaultValue);
      if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) < 1 || Number(raw) > max) { throw invalidQuery(); }
      normalized[key] = Number(raw);
    }
  }
  if (kind === 'search') {
    for (const key of ['origin_city', 'destination_city']) {
      if (!query[key] || !query[key].trim() || query[key].trim().length > 100) { throw invalidQuery(); }
      normalized[key] = query[key].trim();
    }
    localDate(query.date);
    normalized.date = query.date;
    if (query.vehicle_type !== undefined) {
      if (!['BUS', 'TRAVEL'].includes(query.vehicle_type)) { throw invalidQuery(); }
      normalized.vehicle_type = query.vehicle_type;
    }
  }
  if (query.status !== undefined) {
    if (!BOOKING_STATUSES.includes(query.status)) { throw invalidQuery(); }
    normalized.status = query.status;
  }
  if (query.schedule_id !== undefined) { normalized.schedule_id = uuid(query.schedule_id); }
  if (fields.includes('from')) {
    const period = dateRange(query, kind === 'dashboard');
    if (period) { normalized.from = period.from; normalized.to = period.to; }
  }
  return normalized;
}

module.exports = { BOOKING_STATUSES, uuid, localDate, dateRange, validateQuery };
