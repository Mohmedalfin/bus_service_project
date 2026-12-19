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
  body = null,
  serviceSigningKey,
  serviceAssertionTtlSeconds = 60,
  timeoutMs = 3000,
  accessToken,
  actorClaims,
  context = null
}) {
  if (!serviceSigningKey) {
    return Promise.reject(new AppError({
      code: 'UPSTREAM_UNAVAILABLE',
      message: 'Kredensial layanan internal Ticket Validation Service belum siap.',
      statusCode: 503,
      retryable: false
    }));
  }

  const rawBody = body === null ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body), 'utf8');

  const actorAssertion = signActorAssertion({
    caller: 'ticket-validation-service',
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

  const svcAssertion = signServiceAssertion({
    caller: 'ticket-validation-service',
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
    authorization: `Bearer ${accessToken}`,
    'x-service-authorization': `Bearer ${svcAssertion}`,
    'x-actor-assertion': actorAssertion
  };
  if (rawBody.length > 0) {
    headers['content-type'] = 'application/json';
    headers['content-length'] = String(rawBody.length);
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

function mapUpstreamError(res, fallbackMessage) {
  const errObj = res.json && res.json.error;
  if (errObj && errObj.code && res.statusCode >= 400 && res.statusCode < 500) {
    return new AppError({
      code: errObj.code,
      message: errObj.message || fallbackMessage,
      statusCode: res.statusCode,
      retryable: false
    });
  }
  return new AppError({
    code: 'UPSTREAM_UNAVAILABLE',
    message: fallbackMessage,
    statusCode: res.statusCode === 504 ? 504 : 503,
    retryable: true
  });
}

function createDownstreamClients({
  userServiceUrl,
  transportServiceUrl,
  ticketServiceUrl,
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
    throw mapUpstreamError(res, 'Gagal memverifikasi identitas operator.');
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
    if (res.statusCode === 200 && res.json && res.json.data) {
      return res.json.data;
    }
    throw mapUpstreamError(res, 'Gagal memeriksa konteks check-in dari Transport Service.');
  }

  async function resolveTicket({ scheduleId, qrCode, accessToken, actorClaims, context }) {
    const res = await sendSignedInternalRequest({
      origin: ticketServiceUrl,
      audience: 'ticket-service',
      scope: 'INT-28',
      method: 'POST',
      targetPath: '/internal/v1/tickets/resolve',
      body: { schedule_id: scheduleId, qr_code: qrCode },
      serviceSigningKey,
      serviceAssertionTtlSeconds,
      timeoutMs,
      accessToken,
      actorClaims,
      context
    });
    if (res.statusCode === 200 && res.json && res.json.data) {
      return res.json.data;
    }
    throw mapUpstreamError(res, 'Gagal memvalidasi tiket melalui Ticket Service.');
  }

  async function checkinTicket({ operationId, scheduleId, qrCode, accessToken, actorClaims, context }) {
    const res = await sendSignedInternalRequest({
      origin: ticketServiceUrl,
      audience: 'ticket-service',
      scope: 'INT-29',
      method: 'POST',
      targetPath: '/internal/v1/tickets/check-in',
      body: {
        schema_version: 1,
        operation_id: operationId,
        schedule_id: scheduleId,
        qr_code: qrCode
      },
      serviceSigningKey,
      serviceAssertionTtlSeconds,
      timeoutMs,
      accessToken,
      actorClaims,
      context
    });
    if (res.statusCode === 200 && res.json && res.json.data) {
      return res.json.data;
    }
    throw mapUpstreamError(res, 'Gagal memproses check-in tiket melalui Ticket Service.');
  }

  return Object.freeze({
    lookupIdentity,
    getCheckinContext,
    resolveTicket,
    checkinTicket
  });
}

module.exports = { createDownstreamClients };
