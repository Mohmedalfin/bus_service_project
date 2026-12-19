const http = require('node:http');
const https = require('node:https');
const {
  AppError,
  ALLOWED_ROLES,
  UUID_V4_REGEX,
  signServiceAssertion,
  signActorAssertion
} = require('@travel-booking/shared-utils');

const MAX_RESPONSE_BYTES = 32 * 1024;
const ALLOWED_STATUSES = new Set(['ACTIVE', 'DISABLED']);

function sendGetRequest({ origin, targetPath, headers, timeoutMs }) {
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
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port,
        method: 'GET',
        path: `${url.pathname}${url.search}`,
        headers
      },
      (res) => {
        const chunks = [];
        let total = 0;
        res.on('data', (chunk) => {
          total += chunk.length;
          if (total > MAX_RESPONSE_BYTES) {
            req.destroy();
            finish(new AppError({
              code: 'UPSTREAM_INVALID_RESPONSE',
              message: 'Respons layanan identitas melebihi batas ukuran.',
              statusCode: 502,
              retryable: false
            }));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          finish(null, {
            statusCode: res.statusCode || 502,
            bodyText: Buffer.concat(chunks, total).toString('utf8')
          });
        });
        res.on('error', () => {
          finish(new AppError({
            code: 'UPSTREAM_UNAVAILABLE',
            message: 'Koneksi ke layanan identitas terputus.',
            statusCode: 503,
            retryable: true
          }));
        });
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy();
      finish(new AppError({
        code: 'UPSTREAM_TIMEOUT',
        message: 'Batas waktu verifikasi identitas terlampaui.',
        statusCode: 504,
        retryable: true
      }));
    });

    req.on('error', () => {
      finish(new AppError({
        code: 'UPSTREAM_UNAVAILABLE',
        message: 'Layanan identitas tidak tersedia.',
        statusCode: 503,
        retryable: true
      }));
    });

    req.end();
  });
}

function createUserClient({
  userServiceUrl,
  timeoutMs = 3000,
  serviceSigningKey,
  serviceAssertionTtlSeconds = 60
}) {
  async function lookupIdentity({ targetUserId, accessToken, actorClaims, context }) {
    if (!serviceSigningKey) {
      throw new AppError({
        code: 'UPSTREAM_UNAVAILABLE',
        message: 'Kredensial layanan internal Transport Service belum siap.',
        statusCode: 503,
        retryable: false
      });
    }
    if (!UUID_V4_REGEX.test(targetUserId)) {
      throw new AppError({
        code: 'INVALID_ID',
        message: 'ID pengguna tidak valid.',
        statusCode: 400,
        retryable: false
      });
    }

    const targetPath = `/internal/v1/identities/${targetUserId}`;
    const actorAssertion = signActorAssertion({
      caller: 'transport-service',
      sub: actorClaims.sub,
      role: actorClaims.role,
      audience: 'user-service',
      scope: 'INT-03',
      accessToken,
      accessTokenExp: actorClaims.exp,
      privateKeyPem: serviceSigningKey.privateKeyPem,
      kid: serviceSigningKey.kid,
      ttlSeconds: serviceAssertionTtlSeconds
    });

    const svcAssertion = signServiceAssertion({
      caller: 'transport-service',
      audience: 'user-service',
      scope: 'INT-03',
      method: 'GET',
      target: targetPath,
      rawBody: Buffer.alloc(0),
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
    if (context && context.requestId) {
      headers['x-request-id'] = context.requestId;
    }
    if (context && context.correlationId) {
      headers['x-correlation-id'] = context.correlationId;
    }

    const response = await sendGetRequest({
      origin: userServiceUrl,
      targetPath,
      headers,
      timeoutMs
    });

    if (response.statusCode >= 300 && response.statusCode < 400) {
      throw new AppError({
        code: 'UPSTREAM_INVALID_RESPONSE',
        message: 'Redirect dari layanan identitas tidak diizinkan.',
        statusCode: 502,
        retryable: false
      });
    }

    let parsed;
    try {
      parsed = JSON.parse(response.bodyText);
    } catch (_err) {
      throw new AppError({
        code: 'UPSTREAM_INVALID_RESPONSE',
        message: 'Respons JSON layanan identitas tidak valid.',
        statusCode: 502,
        retryable: false
      });
    }

    if (response.statusCode === 200) {
      const data = parsed && parsed.data;
      if (
        !data ||
        typeof data !== 'object' ||
        data.id !== targetUserId ||
        !ALLOWED_ROLES.includes(data.role) ||
        !ALLOWED_STATUSES.has(data.status) ||
        typeof data.checked_at !== 'string'
      ) {
        throw new AppError({
          code: 'UPSTREAM_INVALID_RESPONSE',
          message: 'Payload identitas dari layanan pengguna tidak valid.',
          statusCode: 502,
          retryable: false
        });
      }
      return Object.freeze({
        id: data.id,
        role: data.role,
        status: data.status,
        checked_at: data.checked_at
      });
    }

    const errCode = parsed && parsed.error && parsed.error.code;
    if (response.statusCode === 404) {
      throw new AppError({
        code: 'NOT_FOUND',
        message: 'Pengguna target tidak ditemukan.',
        statusCode: 404,
        retryable: false
      });
    }
    if (response.statusCode === 403 && (errCode === 'ACCOUNT_DISABLED' || errCode === 'FORBIDDEN')) {
      throw new AppError({
        code: errCode,
        message: parsed.error.message || 'Akses ditolak.',
        statusCode: 403,
        retryable: false
      });
    }
    if (response.statusCode === 401 && (errCode === 'INVALID_TOKEN' || errCode === 'AUTH_REQUIRED')) {
      throw new AppError({
        code: errCode,
        message: parsed.error.message || 'Autentikasi tidak valid.',
        statusCode: 401,
        retryable: false
      });
    }

    throw new AppError({
      code: 'UPSTREAM_UNAVAILABLE',
      message: 'Layanan identitas gagal memverifikasi aktor.',
      statusCode: 503,
      retryable: true
    });
  }

  return Object.freeze({ lookupIdentity });
}

module.exports = { createUserClient };
