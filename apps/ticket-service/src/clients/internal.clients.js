const http = require('node:http');
const https = require('node:https');
const {
  AppError,
  ALLOWED_ROLES,
  UUID_V4_REGEX,
  signServiceAssertion,
  signActorAssertion
} = require('@travel-booking/shared-utils');

const MAX_RESPONSE_BYTES = 128 * 1024;
const ALLOWED_STATUSES = new Set(['ACTIVE', 'DISABLED']);

function sendSignedInternalRequest({
  origin,
  audience,
  scope,
  method = 'GET',
  targetPath,
  serviceSigningKey,
  serviceAssertionTtlSeconds = 60,
  timeoutMs = 3000,
  accessToken = null,
  actorClaims = null,
  context = null
}) {
  if (!serviceSigningKey) {
    return Promise.reject(new AppError({ code: 'UPSTREAM_UNAVAILABLE', message: 'Kredensial layanan internal Ticket Service belum siap.', statusCode: 503, retryable: false }));
  }

  let actorAssertion = null;
  if (accessToken && actorClaims) {
    actorAssertion = signActorAssertion({
      caller: 'ticket-service',
      sub: actorClaims.sub,
      role: actorClaims.role,
      audience,
      scope,
      accessToken,
      accessTokenExp: actorClaims.exp,
      privateKeyPem: serviceSigningKey.privateKeyPem,
      kid: serviceSigningKey.kid,
      ttlSeconds: serviceAssertionTtlSeconds
    });
  }

  const svcAssertion = signServiceAssertion({
    caller: 'ticket-service',
    audience,
    scope,
    method,
    target: targetPath,
    rawBody: Buffer.alloc(0),
    actorAssertion,
    privateKeyPem: serviceSigningKey.privateKeyPem,
    kid: serviceSigningKey.kid,
    ttlSeconds: serviceAssertionTtlSeconds
  });

  const headers = {
    accept: 'application/json',
    'x-service-authorization': `Bearer ${svcAssertion}`
  };
  if (actorAssertion) {
    headers['x-actor-assertion'] = actorAssertion;
    headers.authorization = `Bearer ${accessToken}`;
  }
  if (context && context.requestId) {
    headers['x-request-id'] = context.requestId;
  }
  if (context && context.correlationId) {
    headers['x-correlation-id'] = context.correlationId;
  }

  return new Promise((resolve, reject) => {
    const url = new URL(targetPath, origin);
    const transport = url.protocol === 'https:' ? https : http;
    let settled = false;
    const finish = (err, val) => {
      if (settled) {
        return;
      }
      settled = true;
      if (err) {
        reject(err);
      } else {
        resolve(val);
      }
    };

    const req = transport.request(
      { protocol: url.protocol, hostname: url.hostname, port: url.port, method, path: `${url.pathname}${url.search}`, headers },
      (res) => {
        const chunks = [];
        let total = 0;
        res.on('data', (chunk) => {
          total += chunk.length;
          if (total > MAX_RESPONSE_BYTES) {
            req.destroy();
            finish(new AppError({ code: 'UPSTREAM_INVALID_RESPONSE', message: 'Respons upstream melebihi batas.', statusCode: 502, retryable: false }));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          const statusCode = res.statusCode || 502;
          let json = null;
          try {
            json = JSON.parse(Buffer.concat(chunks, total).toString('utf8'));
          } catch (_err) {
            finish(new AppError({ code: 'UPSTREAM_INVALID_RESPONSE', message: 'JSON upstream tidak valid.', statusCode: 502, retryable: false }));
            return;
          }
          finish(null, { statusCode, json });
        });
        res.on('error', () => finish(new AppError({ code: 'UPSTREAM_UNAVAILABLE', message: 'Koneksi upstream terputus.', statusCode: 503, retryable: true })));
      }
    );
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      finish(new AppError({ code: 'UPSTREAM_TIMEOUT', message: 'Batas waktu upstream terlampaui.', statusCode: 504, retryable: true }));
    });
    req.on('error', () => finish(new AppError({ code: 'UPSTREAM_UNAVAILABLE', message: 'Upstream tidak tersedia.', statusCode: 503, retryable: true })));
    req.end();
  });
}

function createInternalClients({
  userServiceUrl,
  transportServiceUrl,
  bookingServiceUrl,
  timeoutMs = 3000,
  serviceSigningKey,
  serviceAssertionTtlSeconds = 60
}) {
  async function lookupIdentity({ targetUserId, accessToken, actorClaims, context }) {
    if (!UUID_V4_REGEX.test(targetUserId)) {
      throw new AppError({ code: 'INVALID_ID', message: 'ID pengguna tidak valid.', statusCode: 400, retryable: false });
    }
    const res = await sendSignedInternalRequest({
      origin: userServiceUrl,
      audience: 'user-service',
      scope: 'INT-03',
      targetPath: `/internal/v1/identities/${targetUserId}`,
      serviceSigningKey,
      serviceAssertionTtlSeconds,
      timeoutMs,
      accessToken,
      actorClaims,
      context
    });
    if (res.statusCode === 200) {
      const d = res.json && res.json.data;
      if (!d || d.id !== targetUserId || !ALLOWED_ROLES.includes(d.role) || !ALLOWED_STATUSES.has(d.status)) {
        throw new AppError({ code: 'UPSTREAM_INVALID_RESPONSE', message: 'Payload identitas tidak valid.', statusCode: 502, retryable: false });
      }
      return Object.freeze({ id: d.id, role: d.role, status: d.status, checked_at: d.checked_at });
    }
    const errCode = res.json && res.json.error && res.json.error.code;
    if (res.statusCode === 403 && (errCode === 'ACCOUNT_DISABLED' || errCode === 'FORBIDDEN')) {
      throw new AppError({ code: errCode, message: res.json.error.message || 'Akses ditolak.', statusCode: 403, retryable: false });
    }
    if (res.statusCode === 401) {
      throw new AppError({ code: 'INVALID_TOKEN', message: 'Autentikasi tidak valid.', statusCode: 401, retryable: false });
    }
    throw new AppError({ code: 'UPSTREAM_UNAVAILABLE', message: 'Gagal memverifikasi identitas.', statusCode: 503, retryable: true });
  }

  async function getIssuanceEligibility({ bookingId, context }) {
    const res = await sendSignedInternalRequest({
      origin: bookingServiceUrl,
      audience: 'booking-service',
      scope: 'INT-17',
      targetPath: `/internal/v1/bookings/${bookingId}/issuance-eligibility`,
      serviceSigningKey,
      serviceAssertionTtlSeconds,
      timeoutMs,
      context
    });
    if (res.statusCode === 404) {
      throw new AppError({ code: 'NOT_FOUND', message: 'Booking tidak ditemukan.', statusCode: 404, retryable: false });
    }
    if (res.statusCode === 409) {
      throw new AppError({ code: 'INVALID_STATE', message: 'Booking belum terkonfirmasi untuk penerbitan tiket.', statusCode: 409, retryable: false });
    }
    if (res.statusCode === 200 && res.json && res.json.data) {
      return res.json.data;
    }
    throw new AppError({ code: 'UPSTREAM_UNAVAILABLE', message: 'Gagal membaca kelayakan penerbitan tiket.', statusCode: 503, retryable: true });
  }

  async function getBookingProjection({ bookingId, accessToken, actorClaims, context }) {
    const res = await sendSignedInternalRequest({
      origin: bookingServiceUrl,
      audience: 'booking-service',
      scope: 'INT-18',
      targetPath: `/internal/v1/bookings/${bookingId}/projection`,
      serviceSigningKey,
      serviceAssertionTtlSeconds,
      timeoutMs,
      accessToken,
      actorClaims,
      context
    });
    if (res.statusCode === 404) {
      throw new AppError({ code: 'NOT_FOUND', message: 'Pemesanan tidak ditemukan.', statusCode: 404, retryable: false });
    }
    if (res.statusCode === 200 && res.json && res.json.data) {
      return res.json.data;
    }
    throw new AppError({ code: 'UPSTREAM_UNAVAILABLE', message: 'Gagal membaca proyeksi booking.', statusCode: 503, retryable: true });
  }

  async function getCheckinContext({ scheduleId, operatorId, accessToken, actorClaims, context }) {
    const res = await sendSignedInternalRequest({
      origin: transportServiceUrl,
      audience: 'transport-service',
      scope: 'INT-13',
      targetPath: `/internal/v1/schedules/${scheduleId}/checkin-context?operator_id=${operatorId}`,
      serviceSigningKey,
      serviceAssertionTtlSeconds,
      timeoutMs,
      accessToken,
      actorClaims,
      context
    });
    if (res.statusCode === 404) {
      throw new AppError({ code: 'NOT_FOUND', message: 'Jadwal tidak ditemukan.', statusCode: 404, retryable: false });
    }
    if (res.statusCode === 403) {
      throw new AppError({ code: 'FORBIDDEN', message: 'Operator tidak diizinkan mengakses jadwal ini.', statusCode: 403, retryable: false });
    }
    if (res.statusCode === 200 && res.json && res.json.data) {
      return res.json.data;
    }
    throw new AppError({ code: 'UPSTREAM_UNAVAILABLE', message: 'Gagal memeriksa konteks check-in dari Transport Service.', statusCode: 503, retryable: true });
  }

  async function getAssignmentEvidence({ scheduleId, operatorId, accessToken, actorClaims, context }) {
    const res = await sendSignedInternalRequest({
      origin: transportServiceUrl,
      audience: 'transport-service',
      scope: 'INT-12',
      targetPath: `/internal/v1/schedules/${scheduleId}/assignments/${operatorId}`,
      serviceSigningKey,
      serviceAssertionTtlSeconds,
      timeoutMs,
      accessToken,
      actorClaims,
      context
    });
    if (res.statusCode === 404) {
      throw new AppError({ code: 'NOT_FOUND', message: 'Jadwal tidak ditemukan.', statusCode: 404, retryable: false });
    }
    if (res.statusCode === 403) {
      throw new AppError({ code: 'FORBIDDEN', message: 'Operator tidak diizinkan.', statusCode: 403, retryable: false });
    }
    if (res.statusCode === 200 && res.json && res.json.data) {
      return res.json.data;
    }
    throw new AppError({ code: 'UPSTREAM_UNAVAILABLE', message: 'Gagal memeriksa penugasan operator.', statusCode: 503, retryable: true });
  }

  return Object.freeze({
    lookupIdentity,
    getIssuanceEligibility,
    getBookingProjection,
    getCheckinContext,
    getAssignmentEvidence
  });
}

module.exports = { createInternalClients };
