const { AppError } = require('@travel-booking/shared-utils');
const dto = require('../mappers/projections');
const { dateRange } = require('../validators/query.validator');
const { upstreamError } = require('../clients/owner.client');

function unavailable(error) { return { status: 'UNAVAILABLE', as_of: null, error_code: error.code || 'UPSTREAM_UNAVAILABLE' }; }
function authorizationFailure(error) { return error && [401, 403].includes(error.statusCode); }
function rejectFailures(results) {
  const failures = results.filter((r) => r.status === 'rejected').map((r) => r.reason);
  if (!failures.length) { return; }
  const denied = failures.find(authorizationFailure);
  if (denied) { throw denied; }
  failures.sort((a, b) => b.statusCode - a.statusCode);
  throw failures[0];
}
function createCompositionService({ client }) {
  async function read(operation, query, context, actor, id) { return client.read(operation, { query, context, actor, id }); }
  async function search({ query, context }) {
    const response = await read('search', query, context);
    dto.check(Array.isArray(response.data) && response.data.length <= query.limit);
    return { data: dto.array(response.data, (v) => dto.trip(v)), meta: dto.pagination(response.meta, query) };
  }
  async function catalog({ operation, id, context }) {
    const response = await read(operation, {}, context, null, id);
    return { data: operation === 'trip' ? dto.trip(response.data, id) : dto.seats(response.data, id) };
  }
  async function history({ query, context, actor }) {
    // API publik memakai tanggal WIB; Booking Service (INT-19) hanya menerima instan UTC.
    const period = dateRange(query);
    const response = await read('history', period ? { ...query, from: period.start_utc, to: period.end_utc } : query, context, actor);
    dto.check(Array.isArray(response.data) && response.data.length <= query.limit);
    return { data: dto.array(response.data, (v) => dto.historyItem(v, actor.role === 'ADMIN')), meta: dto.pagination(response.meta, query) };
  }
  async function detail({ id, context, actor }) {
    const base = await read('booking', {}, context, actor, id);
    dto.object(base.data);
    dto.check(base.data.id === id);
    dto.id(base.data.customer_id);
    if (actor.role !== 'ADMIN' && base.data.customer_id !== actor.id) {
      throw new AppError({ code: 'NOT_FOUND', message: 'Pemesanan tidak ditemukan.', statusCode: 404, retryable: false });
    }
    const booking = dto.bookingDetail(base.data, id, actor);
    const sources = { booking: dto.source(base) };
    const critical = async (operation, mapper) => {
      try {
        const response = await read(operation, {}, context, actor, id);
        return { data: mapper(response.data), source: dto.source(response) };
      } catch (error) {
        if (error.statusCode === 404) { throw upstreamError('UPSTREAM_UNAVAILABLE', 503); }
        throw error;
      }
    };
    const live = async () => {
      if (!booking.trip_snapshot || context.deadline <= Date.now()) {
        return { data: null, source: unavailable(upstreamError('UPSTREAM_UNAVAILABLE', 503)) };
      }
      try {
        const response = await read('trip', {}, context, null, booking.schedule_id);
        return { data: dto.trip(response.data, booking.schedule_id), source: dto.source(response) };
      } catch (error) {
        if (authorizationFailure(error)) { throw error; }
        return { data: null, source: unavailable(error) };
      }
    };
    const results = await Promise.allSettled([
      critical('payment', (v) => dto.payment(v, id)),
      critical('ticket', (v) => dto.tickets(v, booking)), live()
    ]);
    rejectFailures(results);
    const [payment, ticket, transport] = results.map((r) => r.value);
    if (payment.data && booking.total_amount !== null) { dto.check(payment.data.amount === booking.total_amount); }
    sources.payment = payment.source; sources.ticket = ticket.source; sources.transport = transport.source;
    return { data: { booking, payment: payment.data, tickets: ticket.data, live_trip: transport.data }, meta: { sources } };
  }
  async function dashboard({ query, context, actor }) {
    const period = dateRange(query, true);
    const metricQuery = { start_utc: period.start_utc, end_utc: period.end_utc };
    const owners = Object.keys(dto.METRIC_FIELDS);
    const results = await Promise.allSettled(owners.map(async (owner) => {
      const response = await read(`${owner}Metrics`, metricQuery, context, actor);
      return { metrics: dto.metrics(owner, response.data, period), source: dto.source(response) };
    }));
    const denied = results.find((r) => r.status === 'rejected' && authorizationFailure(r.reason));
    if (denied) { throw denied.reason; }
    if (results.every((r) => r.status === 'rejected')) {
      const status = results.some((r) => r.reason.statusCode === 504) ? 504 : results.some((r) => r.reason.statusCode === 503) ? 503 : 502;
      throw upstreamError(status === 504 ? 'UPSTREAM_TIMEOUT' : status === 503 ? 'UPSTREAM_UNAVAILABLE' : 'UPSTREAM_INVALID_RESPONSE', status);
    }
    const metrics = {};
    const sources = {};
    results.forEach((result, index) => {
      const owner = owners[index];
      if (result.status === 'fulfilled') {
        Object.assign(metrics, result.value.metrics);
        sources[owner] = result.value.source;
      } else {
        for (const key of dto.METRIC_FIELDS[owner]) { metrics[key] = null; }
        sources[owner] = unavailable(result.reason);
      }
    });
    return { data: { period, metrics, partial: results.some((r) => r.status === 'rejected') }, meta: { sources } };
  }
  async function manifest({ id, query, context, actor }) {
    const assignment = await read('assignment', {}, context, actor, id);
    const a = dto.object(assignment.data);
    dto.check(a.schedule_id === id && a.operator_id === actor.id && typeof a.assigned === 'boolean');
    dto.timestamp(a.checked_at);
    if (!a.assigned) { throw new AppError({ code: 'FORBIDDEN', message: 'Operator tidak ditugaskan pada jadwal ini.', statusCode: 403, retryable: false }); }
    const response = await read('manifest', query, context, actor, id);
    dto.check(Array.isArray(response.data) && response.data.length <= query.limit);
    return { data: dto.array(response.data, dto.manifestItem), meta: { ...dto.pagination(response.meta, query), coverage: 'ISSUED_TICKETS' } };
  }
  return Object.freeze({ search, catalog, history, detail, dashboard, manifest });
}
module.exports = { createCompositionService };
