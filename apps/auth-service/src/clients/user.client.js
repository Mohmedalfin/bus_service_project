const http = require('node:http');
const https = require('node:https');
const {
  AppError,
  ALLOWED_ROLES,
  UUID_V4_REGEX,
  signServiceAssertion
} = require('@travel-booking/shared-utils');

const MAX_UPSTREAM_RESPONSE_BYTES = 64 * 1024;
const ALLOWED_USER_STATUSES = new Set(['ACTIVE', 'DISABLED']);
const FORWARDABLE_UPSTREAM_CODES = new Set([
  'INVALID_REQUEST',
  'INVALID_JSON',
  'IDEMPOTENCY_KEY_REQUIRED',
  'INVALID_CREDENTIALS',
  'EMAIL_UNAVAILABLE',
  'IDEMPOTENCY_CONFLICT',
  'VALIDATION_FAILED',
  'RATE_LIMITED'
]);

function validateSafeUserPayload(user, { requireActive = false } = {}) {
  if (!user || typeof user !== 'object' || Array.isArray(user)) {
    return null;
  }
  if (Object.prototype.hasOwnProperty.call(user, 'password_hash') || Object.prototype.hasOwnProperty.call(user, 'password')) {
    return null;
  }
  if (
    typeof user.id !== 'string' || !UUID_V4_REGEX.test(user.id) ||
    typeof user.email !== 'string' || user.email.length === 0 ||
    typeof user.full_name !== 'string' || user.full_name.length === 0 ||
    !ALLOWED_ROLES.includes(user.role) ||
    !ALLOWED_USER_STATUSES.has(user.status) ||
    typeof user.created_at !== 'string' ||
    typeof user.updated_at !== 'string'
  ) {
    return null;
  }
  if (user.phone !== null && user.phone !== undefined && typeof user.phone !== 'string') {
    return null;
  }
  if (requireActive && user.status !== 'ACTIVE') {
    return null;
  }

  return {
    id: user.id,
    email: user.email,
    full_name: user.full_name,
    phone: user.phone === undefined ? null : user.phone,
    role: user.role,
    status: user.status,
    created_at: user.created_at,
    updated_at: user.updated_at
  };
}

function sendFixedOriginRequest({ origin, method, targetPath, headers, bodyBuffer, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const url = new URL(targetPath, origin);
    const transport = url.protocol === 'https:' ? https : http;
    let settled = false;

    const finish = (err, value) => {
      if (settled) {
        return;
      }
      settled = true;
      if (err) {
        reject(err);
      } else {
        resolve(value);
      }
    };

    const req = transport.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port,
        method,
        path: `${url.pathname}${url.search}`,
        headers
      },
      (res) => {
        const chunks = [];
        let total = 0;

        res.on('data', (chunk) => {
          total += chunk.length;
          if (total > MAX_UPSTREAM_RESPONSE_BYTES) {
            req.destroy();
            finish(new AppError({
              code: 'UPSTREAM_INVALID_RESPONSE',
              message: 'Respons layanan pengguna melebihi batas ukuran.',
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
            headers: res.headers,
            bodyText: Buffer.concat(chunks, total).toString('utf8')
          });
        });

        res.on('error', () => {
          finish(new AppError({
            code: 'UPSTREAM_UNAVAILABLE',
            message: 'Koneksi ke layanan pengguna terputus.',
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
        message: 'Batas waktu komunikasi ke layanan pengguna terlampaui.',
        statusCode: 504,
        retryable: true
      }));
    });

    req.on('error', () => {
      finish(new AppError({
        code: 'UPSTREAM_UNAVAILABLE',
        message: 'Layanan pengguna tidak tersedia.',
        statusCode: 503,
        retryable: true
      }));
    });

    if (bodyBuffer && bodyBuffer.length > 0) {
      req.write(bodyBuffer);
    }
    req.end();
  });
}

function createUserClient({
  userServiceUrl,
  timeoutMs = 3000,
  serviceSigningKey,
  serviceAssertionTtlSeconds = 60
}) {
  async function invokeInternalPost({ scope, targetPath, bodyObject, context }) {
    if (!serviceSigningKey) {
      throw new AppError({
        code: 'UPSTREAM_UNAVAILABLE',
        message: 'Kredensial layanan internal Auth Service belum siap.',
        statusCode: 503,
        retryable: false
      });
    }

    const rawBody = Buffer.from(JSON.stringify(bodyObject), 'utf8');
    const svcToken = signServiceAssertion({
      caller: 'auth-service',
      audience: 'user-service',
      scope,
      method: 'POST',
      target: targetPath,
      rawBody,
      actorAssertion: null,
      privateKeyPem: serviceSigningKey.privateKeyPem,
      kid: serviceSigningKey.kid,
      ttlSeconds: serviceAssertionTtlSeconds
    });

    const headers = {
      'content-type': 'application/json; charset=utf-8',
      'content-length': String(rawBody.length),
      'x-service-authorization': `Bearer ${svcToken}`,
      accept: 'application/json'
    };
    if (context && context.requestId) {
      headers['x-request-id'] = context.requestId;
    }
    if (context && context.correlationId) {
      headers['x-correlation-id'] = context.correlationId;
    }

    const response = await sendFixedOriginRequest({
      origin: userServiceUrl,
      method: 'POST',
      targetPath,
      headers,
      bodyBuffer: rawBody,
      timeoutMs
    });

    // Reject redirects strictly (no redirect following on internal calls).
    if (response.statusCode >= 300 && response.statusCode < 400) {
      throw new AppError({
        code: 'UPSTREAM_INVALID_RESPONSE',
        message: 'Respons redirect dari layanan pengguna tidak diizinkan.',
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
        message: 'Respons JSON dari layanan pengguna tidak valid.',
        statusCode: 502,
        retryable: false
      });
    }

    if (response.statusCode >= 200 && response.statusCode < 300) {
      return { statusCode: response.statusCode, parsed };
    }

    const errObj = parsed && typeof parsed.error === 'object' ? parsed.error : null;
    if (errObj && FORWARDABLE_UPSTREAM_CODES.has(errObj.code)) {
      const retryAfterRaw = response.headers['retry-after'];
      const retryAfter = retryAfterRaw && /^\d+$/.test(String(retryAfterRaw))
        ? Number(retryAfterRaw)
        : undefined;
      throw new AppError({
        code: errObj.code,
        message: typeof errObj.message === 'string' ? errObj.message : 'Permintaan gagal diproses.',
        statusCode: response.statusCode,
        retryable: Boolean(errObj.retryable),
        details: Array.isArray(errObj.details) ? errObj.details : undefined,
        retryAfterSeconds: retryAfter
      });
    }

    throw new AppError({
      code: 'UPSTREAM_UNAVAILABLE',
      message: 'Layanan pengguna gagal memproses permintaan.',
      statusCode: 503,
      retryable: true
    });
  }

  async function registerCustomer({ full_name, email, password, phone, idempotency_key, context }) {
    const { statusCode, parsed } = await invokeInternalPost({
      scope: 'INT-01',
      targetPath: '/internal/v1/accounts/register',
      bodyObject: {
        full_name,
        email,
        password,
        phone,
        idempotency_key
      },
      context
    });

    if (statusCode !== 200 && statusCode !== 201) {
      throw new AppError({
        code: 'UPSTREAM_INVALID_RESPONSE',
        message: 'Status registrasi dari layanan pengguna tidak valid.',
        statusCode: 502,
        retryable: false
      });
    }

    const safeUser = validateSafeUserPayload(parsed && parsed.data, { requireActive: false });
    if (!safeUser) {
      throw new AppError({
        code: 'UPSTREAM_INVALID_RESPONSE',
        message: 'Payload pengguna dari layanan pengguna tidak valid.',
        statusCode: 502,
        retryable: false
      });
    }

    return { statusCode, user: safeUser };
  }

  async function verifyCredentials({ email, password, context }) {
    const { statusCode, parsed } = await invokeInternalPost({
      scope: 'INT-02',
      targetPath: '/internal/v1/credentials/verify',
      bodyObject: { email, password },
      context
    });

    if (statusCode !== 200) {
      throw new AppError({
        code: 'UPSTREAM_INVALID_RESPONSE',
        message: 'Status verifikasi dari layanan pengguna tidak valid.',
        statusCode: 502,
        retryable: false
      });
    }

    const safeUser = validateSafeUserPayload(parsed && parsed.data, { requireActive: true });
    if (!safeUser) {
      throw new AppError({
        code: 'UPSTREAM_INVALID_RESPONSE',
        message: 'Payload verifikasi kredensial tidak valid.',
        statusCode: 502,
        retryable: false
      });
    }

    return safeUser;
  }

  async function probeReadiness() {
    try {
      const response = await sendFixedOriginRequest({
        origin: userServiceUrl,
        method: 'GET',
        targetPath: '/health/ready',
        headers: { accept: 'application/json' },
        bodyBuffer: null,
        timeoutMs: Math.min(timeoutMs, 1500)
      });
      if (response.statusCode !== 200) {
        return false;
      }
      const parsed = JSON.parse(response.bodyText);
      return Boolean(parsed && parsed.status === 'UP');
    } catch (_err) {
      return false;
    }
  }

  return Object.freeze({
    registerCustomer,
    verifyCredentials,
    probeReadiness
  });
}

module.exports = {
  validateSafeUserPayload,
  createUserClient
};
