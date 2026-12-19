const http = require('node:http');
const https = require('node:https');
const { AppError, signServiceAssertion, signActorAssertion, validateStrictJsonText } = require('@travel-booking/shared-utils');

const READS = Object.freeze({
  identity: ['user', 'INT-03', (id) => `/identities/${id}`],
  search: ['transport', 'INT-04', () => '/trips'],
  trip: ['transport', 'INT-05', (id) => `/trips/${id}`],
  seats: ['transport', 'INT-06', (id) => `/trips/${id}/seats`],
  assignment: ['transport', 'INT-12', (id, actor) => `/schedules/${id}/assignments/${actor.id}`],
  transportMetrics: ['transport', 'INT-14', () => '/metrics'],
  booking: ['booking', 'INT-18', (id) => `/bookings/${id}/projection`],
  history: ['booking', 'INT-19', () => '/bookings'],
  bookingMetrics: ['booking', 'INT-20', () => '/metrics'],
  payment: ['payment', 'INT-24', (id) => `/bookings/${id}/projection`],
  paymentMetrics: ['payment', 'INT-25', () => '/metrics'],
  ticket: ['ticket', 'INT-30', (id) => `/bookings/${id}/projection`],
  manifest: ['ticket', 'INT-31', (id) => `/schedules/${id}/manifest`],
  ticketMetrics: ['ticket', 'INT-32', () => '/metrics']
});
function upstreamError(code = 'UPSTREAM_INVALID_RESPONSE', statusCode = 502) {
  return new AppError({ code, message: 'Sumber data tidak dapat memberikan respons yang valid.', statusCode, retryable: statusCode === 503 || statusCode === 504 });
}
function createOwnerClient({ config, logger }) {
  async function read(operation, { id, query = {}, actor = null, context }) {
    const [owner, scope, path] = READS[operation];
    const started = Date.now();
    const timeout = Math.min(config.internalHttpTimeoutMs, context.deadline - started);
    if (timeout <= 0 || context.signal.aborted) { throw upstreamError('UPSTREAM_TIMEOUT', 504); }
    if (!config.serviceSigningKey) { throw upstreamError('UPSTREAM_UNAVAILABLE', 503); }
    const audience = `${owner}-service`;
    const actorAssertion = actor ? signActorAssertion({ caller: 'aggregation-service', sub: actor.id, role: actor.role,
      audience, scope, accessToken: actor.accessToken, accessTokenExp: actor.claims.exp,
      ...config.serviceSigningKey, ttlSeconds: config.serviceAssertionTtlSeconds }) : null;
    const suffix = new URLSearchParams(query).toString();
    const target = `/internal/v1${path(id, actor)}${suffix ? `?${suffix}` : ''}`;
    const token = signServiceAssertion({ caller: 'aggregation-service', audience, scope, method: 'GET', target,
      rawBody: Buffer.alloc(0), actorAssertion, ...config.serviceSigningKey, ttlSeconds: config.serviceAssertionTtlSeconds });
    const headers = { accept: 'application/json', 'x-service-authorization': `Bearer ${token}`,
      'x-request-id': context.requestId, 'x-correlation-id': context.correlationId };
    if (actor) { headers.authorization = `Bearer ${actor.accessToken}`; headers['x-actor-assertion'] = actorAssertion; }
    let failure = null;
    try {
      return await new Promise((resolve, reject) => {
        let settled = false;
        const url = new URL(target, config.origins[owner]);
        const request = (url.protocol === 'https:' ? https : http).request(url, { method: 'GET', headers }, (response) => {
          const chunks = [];
          let size = 0;
          response.on('data', (chunk) => {
            size += chunk.length;
            if (size > 256 * 1024) { finish(upstreamError()); request.destroy(); return; }
            chunks.push(chunk);
          });
          response.on('error', () => finish(upstreamError('UPSTREAM_UNAVAILABLE', 503)));
          response.on('end', () => {
            if (settled) { return; }
            const status = response.statusCode;
            if (status >= 300 && status < 400) { finish(upstreamError()); return; }
            if (status !== 200) {
              const mapped = [401, 403, 404, 409, 502, 504].includes(status) ? status : 503;
              const code = { 401: 'INVALID_TOKEN', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 409: 'INVALID_STATE', 502: 'UPSTREAM_INVALID_RESPONSE', 504: 'UPSTREAM_TIMEOUT', 503: 'UPSTREAM_UNAVAILABLE' }[mapped];
              finish(upstreamError(code, mapped));
              return;
            }
            try {
              const raw = Buffer.concat(chunks).toString('utf8');
              validateStrictJsonText(raw);
              const json = JSON.parse(raw);
              if (!json || !Object.hasOwn(json, 'data') || !json.meta || typeof json.meta !== 'object') { throw upstreamError(); }
              finish(null, json);
            } catch (_err) { finish(upstreamError()); }
          });
        });
        const abort = () => { finish(upstreamError('UPSTREAM_TIMEOUT', 504)); request.destroy(); };
        function finish(error, value) {
          if (settled) { return; }
          settled = true;
          clearTimeout(timer);
          context.signal.removeEventListener('abort', abort);
          if (error) { reject(error); } else { resolve(value); }
        }
        request.on('error', () => finish(upstreamError('UPSTREAM_UNAVAILABLE', 503)));
        const timer = setTimeout(abort, timeout);
        context.signal.addEventListener('abort', abort, { once: true });
        if (context.signal.aborted) { abort(); } else { request.end(); }
      });
    } catch (error) {
      failure = error;
      throw error;
    } finally {
      logger.info({ event: 'aggregation_source_read', reason: `${owner}:${scope}`, error_code: failure ? failure.code : 'OK', status_code: failure ? failure.statusCode : 200,
        request_id: context.requestId, correlation_id: context.correlationId, duration_ms: Date.now() - started });
    }
  }
  return Object.freeze({ read });
}
module.exports = { createOwnerClient, upstreamError, READS };
