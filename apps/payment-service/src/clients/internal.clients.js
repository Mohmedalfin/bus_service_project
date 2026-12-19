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
  bodyObject = null,
  serviceSigningKey,
  serviceAssertionTtlSeconds = 60,
  timeoutMs = 3000,
  accessToken = null,
  actorClaims = null,
  context = null
}) {
  if (!serviceSigningKey) {
    return Promise.reject(new AppError({ code: 'UPSTREAM_UNAVAILABLE', message: 'Kredensial layanan internal Payment Service belum siap.', statusCode: 503, retryable: false }));
  }

  const rawBody = bodyObject === null ? Buffer.alloc(0) : Buffer.from(JSON.stringify(bodyObject), 'utf8');
  let actorAssertion = null;
  if (accessToken && actorClaims) {
    actorAssertion = signActorAssertion({
      caller: 'payment-service',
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
    caller: 'payment-service',
    audience,
    scope,
    method,
    target: targetPath,
    rawBody,
    actorAssertion,
    privateKeyPem: serviceSigningKey.privateKeyPem,
    kid: serviceSigningKey.kid,
    ttlSeconds: serviceAssertionTtlSeconds
  });

  const headers = {
    accept: 'application/json',
    'x-service-authorization': `Bearer ${svcAssertion}`
  };
  if (bodyObject !== null) {
    headers['content-type'] = 'application/json; charset=utf-8';
    headers['content-length'] = String(rawBody.length);
  }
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
    if (rawBody.length > 0) {
      req.write(rawBody);
    }
    req.end();
  });
}

function createInternalClients({
  userServiceUrl,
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
      method: 'GET',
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

  async function getBookingEligibility({ bookingId, accessToken, actorClaims, context }) {
    const res = await sendSignedInternalRequest({
      origin: bookingServiceUrl,
      audience: 'booking-service',
      scope: 'INT-15',
      method: 'GET',
      targetPath: `/internal/v1/bookings/${bookingId}/payment-eligibility`,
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
    throw new AppError({ code: 'UPSTREAM_UNAVAILABLE', message: 'Gagal memeriksa kelayakan booking.', statusCode: 503, retryable: true });
  }

  async function deliverPaymentEvent(delivery, context) {
    const res = await sendSignedInternalRequest({
      origin: bookingServiceUrl,
      audience: 'booking-service',
      scope: 'INT-16',
      method: 'POST',
      targetPath: '/internal/v1/payment-events',
      bodyObject: delivery,
      serviceSigningKey,
      serviceAssertionTtlSeconds,
      timeoutMs,
      context
    });
    if (res.statusCode === 200 && res.json && res.json.data) {
      return res.json.data;
    }
    if (res.statusCode === 409) {
      throw new AppError({ code: 'IDEMPOTENCY_CONFLICT', message: 'Konflik fingerprint delivery payment event.', statusCode: 409, retryable: false });
    }
    throw new AppError({ code: 'UPSTREAM_UNAVAILABLE', message: 'Gagal mengirim fakta pembayaran ke Booking Service.', statusCode: 503, retryable: true });
  }

  return Object.freeze({
    lookupIdentity,
    getBookingEligibility,
    deliverPaymentEvent
  });
}

module.exports = { createInternalClients };
