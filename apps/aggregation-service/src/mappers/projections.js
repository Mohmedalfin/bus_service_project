const { UUID_V4_REGEX } = require('@travel-booking/shared-utils');
const { BOOKING_STATUSES } = require('../validators/query.validator');
const { upstreamError } = require('../clients/owner.client');

function check(condition) { if (!condition) { throw upstreamError(); } }
function object(value) { check(value !== null && typeof value === 'object' && !Array.isArray(value)); return value; }
function text(value, max = 200) { check(typeof value === 'string' && value.length > 0 && value.length <= max); return value; }
function id(value) { check(typeof value === 'string' && UUID_V4_REGEX.test(value)); return value; }
function integer(value, min = 0) { check(Number.isSafeInteger(value) && value >= min); return value; }
function timestamp(value) { check(typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z$/.test(value) && Number.isFinite(Date.parse(value))); check(new Date(Date.parse(value)).toISOString().slice(0, 19) === value.slice(0, 19)); return value; }
function oneOf(value, values) { check(values.includes(value)); return value; }
function nullable(value, validate) { return value === null ? null : validate(value); }
function array(value, map, max = 100) { check(Array.isArray(value) && value.length <= max); return value.map((item) => map(item)); }
function currency(value) { return oneOf(value, ['IDR']); }
function boolean(value) { check(typeof value === 'boolean'); return value; }

function trip(value, expectedId) {
  const v = object(value);
  const result = {
    schedule_id: id(v.schedule_id), route_id: id(v.route_id), fleet_id: id(v.fleet_id),
    origin_city: text(v.origin_city, 100), destination_city: text(v.destination_city, 100),
    boarding_point: text(v.boarding_point), dropping_point: text(v.dropping_point),
    fleet_code: text(v.fleet_code, 32), fleet_name: text(v.fleet_name, 120), vehicle_type: oneOf(v.vehicle_type, ['BUS', 'TRAVEL']),
    departure_at: timestamp(v.departure_at), arrival_at: timestamp(v.arrival_at), unit_price: integer(v.unit_price, 1), currency: currency(v.currency),
    capacity: integer(v.capacity, 1), available_seats: integer(v.available_seats), bookable: boolean(v.bookable),
    status: oneOf(v.status, ['PUBLISHED', 'CANCELLED', 'DEPARTED', 'COMPLETED'])
  };
  check((!expectedId || expectedId === result.schedule_id) && result.available_seats <= result.capacity && result.capacity <= 100);
  check(Date.parse(result.arrival_at) > Date.parse(result.departure_at));
  check(!result.bookable || (result.status === 'PUBLISHED' && result.available_seats > 0));
  return result;
}
function seat(value) {
  const v = object(value);
  return { schedule_seat_id: id(v.schedule_seat_id), seat_label: text(v.seat_label, 16), sort_order: integer(v.sort_order, 1), availability: oneOf(v.availability, ['AVAILABLE', 'UNAVAILABLE']) };
}
function seats(value, expectedId) {
  const v = object(value);
  check(v.schedule_id === expectedId);
  const result = { schedule_id: id(v.schedule_id), bookable: boolean(v.bookable), seats: array(v.seats, seat) };
  check(new Set(result.seats.map((s) => s.schedule_seat_id)).size === result.seats.length);
  return result;
}
function bookingStatus(value) {
  const v = object(value);
  return {
    id: id(v.id), status: oneOf(v.status, BOOKING_STATUSES),
    issuance_status: oneOf(v.issuance_status, ['NOT_REQUESTED', 'PENDING', 'ISSUED', 'RETRY_REQUIRED']),
    schedule_id: id(v.schedule_id), seat_count: integer(v.seat_count, 1),
    unit_price: nullable(v.unit_price, (n) => integer(n, 1)), total_amount: nullable(v.total_amount, (n) => integer(n, 1)), currency: currency(v.currency),
    held_at: nullable(v.held_at, timestamp), expires_at: nullable(v.expires_at, timestamp), confirmed_at: nullable(v.confirmed_at, timestamp),
    close_reason: nullable(v.close_reason, (s) => oneOf(s, ['EXPIRY', 'CUSTOMER_CANCEL', 'PAYMENT_FAILED', 'CREATE_FAILURE'])),
    exception_reason: nullable(v.exception_reason, text), created_at: timestamp(v.created_at), updated_at: timestamp(v.updated_at)
  };
}
function historyItem(value, admin) {
  const v = object(value);
  const result = { ...bookingStatus(v), origin_city: nullable(v.origin_city, text), destination_city: nullable(v.destination_city, text), departure_at: nullable(v.departure_at, timestamp) };
  if (admin) { result.customer_id = id(v.customer_id); }
  return result;
}
function snapshot(value, booking) {
  const v = object(value);
  check(v.schema_version === 1 && v.schedule_id === booking.schedule_id && v.unit_price === booking.unit_price);
  return {
    schema_version: 1, schedule_id: id(v.schedule_id), route_id: id(v.route_id), fleet_id: id(v.fleet_id),
    origin_city: text(v.origin_city), destination_city: text(v.destination_city), boarding_point: text(v.boarding_point), dropping_point: text(v.dropping_point),
    departure_at: timestamp(v.departure_at), arrival_at: timestamp(v.arrival_at), fleet_code: text(v.fleet_code), fleet_name: text(v.fleet_name),
    vehicle_type: oneOf(v.vehicle_type, ['BUS', 'TRAVEL']), unit_price: integer(v.unit_price, 1), currency: currency(v.currency),
    reservation_id: id(v.reservation_id), held_at: timestamp(v.held_at), expires_at: timestamp(v.expires_at),
    seats: array(v.seats, (s) => ({ schedule_seat_id: id(s.schedule_seat_id), seat_label: text(s.seat_label, 16) }))
  };
}
function bookingDetail(value, expectedId, actor) {
  const v = object(value);
  check(v.id === expectedId);
  id(v.customer_id);
  const result = bookingStatus(v);
  if (result.unit_price !== null && result.total_amount !== null) {
    check(Number.isSafeInteger(result.unit_price * result.seat_count) && result.total_amount === result.unit_price * result.seat_count);
  }
  const items = array(v.items, (i) => ({ id: id(i.id), schedule_seat_id: id(i.schedule_seat_id), seat_label: text(i.seat_label, 16), passenger_name: text(i.passenger_name, 120) }));
  check(items.length === result.seat_count && new Set(items.map((i) => i.id)).size === items.length && new Set(items.map((i) => i.schedule_seat_id)).size === items.length);
  result.trip_snapshot = v.trip_snapshot === null ? null : snapshot(v.trip_snapshot, result);
  result.items = items;
  if (actor.role === 'ADMIN') { result.customer_id = v.customer_id; }
  else {
    const c = object(v.contact);
    result.contact = { name: text(c.name, 120), email: text(c.email, 254), phone: text(c.phone, 32) };
  }
  return result;
}
function payment(value, expectedId) {
  const v = object(value);
  if (v.payment === null) { return null; }
  const p = object(v.payment);
  check(p.booking_id === expectedId);
  return { id: id(p.id), booking_id: id(p.booking_id), status: oneOf(p.status, ['INITIATING', 'PENDING', 'SUCCESS', 'FAILED', 'EXPIRED', 'CANCELLED', 'UNKNOWN']),
    amount: integer(p.amount, 1), currency: currency(p.currency), paid_at: nullable(p.paid_at, timestamp), verified_at: nullable(p.verified_at, timestamp), updated_at: timestamp(p.updated_at) };
}
function tickets(value, booking) {
  const v = object(value);
  check(v.booking_id === booking.id);
  const mapped = array(v.tickets, (t) => {
    check(t.booking_id === booking.id && t.schedule_id === booking.schedule_id && booking.items.some((i) => i.id === t.booking_item_id && i.seat_label === t.seat_label && i.passenger_name === t.passenger_name));
    check(t.status === 'USED' ? t.used_at !== null : t.used_at === null);
    return { id: id(t.id), ticket_number: text(t.ticket_number, 40), booking_id: id(t.booking_id), booking_item_id: id(t.booking_item_id), schedule_id: id(t.schedule_id),
      seat_label: text(t.seat_label, 16), passenger_name: text(t.passenger_name, 120), status: oneOf(t.status, ['ISSUED', 'USED']), issued_at: timestamp(t.issued_at), used_at: nullable(t.used_at, timestamp) };
  });
  check(new Set(mapped.map((t) => t.id)).size === mapped.length && new Set(mapped.map((t) => t.booking_item_id)).size === mapped.length);
  return mapped;
}
function manifestItem(v) {
  object(v);
  check(v.status === 'USED' ? v.checked_in_at !== null : v.checked_in_at === null);
  return { ticket_number: text(v.ticket_number, 40), passenger_name: text(v.passenger_name, 120), seat_label: text(v.seat_label, 16),
    status: oneOf(v.status, ['ISSUED', 'USED']), checked_in_at: nullable(v.checked_in_at, timestamp) };
}
function pagination(meta, query) {
  object(meta);
  const v = object(meta.pagination || meta);
  check(v.page === query.page && v.limit === query.limit);
  return { page: integer(v.page, 1), limit: integer(v.limit, 1), has_more: boolean(v.has_more) };
}
function source(response) {
  const asOf = response.meta.as_of === undefined ? null : timestamp(response.meta.as_of);
  return { status: 'OK', as_of: asOf };
}
const METRIC_FIELDS = {
  booking: ['booking_created', 'booking_confirmed', 'booking_status_breakdown'],
  transport: ['schedules_departure', 'schedules_cancelled', 'seats_sold'],
  payment: ['payment_gross_idr', 'payment_success_time_unknown', 'payment_cases_new', 'payment_cases_open'],
  ticket: ['tickets_issued', 'checkins']
};
function metrics(owner, value, period) {
  const v = object(value);
  check(timestamp(v.start_utc) && timestamp(v.end_utc));
  check(Date.parse(v.start_utc) === Date.parse(period.start_utc) && Date.parse(v.end_utc) === Date.parse(period.end_utc));
  if (owner === 'booking') {
    const breakdown = {};
    for (const s of BOOKING_STATUSES) { breakdown[s] = integer(v[`${s.toLowerCase()}_bookings`]); }
    const total = integer(v.total_bookings);
    check(Object.values(breakdown).reduce((a, b) => a + b, 0) === total);
    return { booking_created: total, booking_confirmed: integer(v.booking_confirmed), booking_status_breakdown: breakdown };
  }
  if (owner === 'transport') { return { schedules_departure: integer(v.total_schedules), schedules_cancelled: integer(v.cancelled_schedules), seats_sold: integer(v.seats_sold) }; }
  if (owner === 'payment') { return { payment_gross_idr: integer(v.verified_success_amount), payment_success_time_unknown: integer(v.success_without_paid_at_count), payment_cases_new: integer(v.total_cases), payment_cases_open: integer(v.open_cases) }; }
  return { tickets_issued: integer(v.tickets_issued), checkins: integer(v.checkins) };
}

module.exports = { check, object, text, id, integer, timestamp, oneOf, array, trip, seats, bookingDetail, historyItem, payment, tickets, manifestItem, pagination, source, metrics, METRIC_FIELDS };
