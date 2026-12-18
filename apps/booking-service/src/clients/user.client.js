const { AppError, ALLOWED_ROLES, UUID_V4_REGEX } = require('@travel-booking/shared-utils');
const { sendSignedInternalRequest } = require('../utils/internal-http');

const ALLOWED_STATUSES = new Set(['ACTIVE', 'DISABLED']);

function createUserClient({ userServiceUrl, timeoutMs = 3000, serviceSigningKey, serviceAssertionTtlSeconds = 60 }) {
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
      const data = res.json && res.json.data;
      if (
        !data ||
        data.id !== targetUserId ||
        !ALLOWED_ROLES.includes(data.role) ||
        !ALLOWED_STATUSES.has(data.status) ||
        typeof data.checked_at !== 'string'
      ) {
        throw new AppError({
          code: 'UPSTREAM_INVALID_RESPONSE',
          message: 'Payload identitas pengguna tidak valid.',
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

    const errCode = res.json && res.json.error && res.json.error.code;
    if (res.statusCode === 403 && (errCode === 'ACCOUNT_DISABLED' || errCode === 'FORBIDDEN')) {
      throw new AppError({ code: errCode, message: res.json.error.message || 'Akses ditolak.', statusCode: 403, retryable: false });
    }
    if (res.statusCode === 401 && (errCode === 'INVALID_TOKEN' || errCode === 'AUTH_REQUIRED')) {
      throw new AppError({ code: errCode, message: res.json.error.message || 'Autentikasi tidak valid.', statusCode: 401, retryable: false });
    }
    throw new AppError({ code: 'UPSTREAM_UNAVAILABLE', message: 'Gagal memverifikasi identitas pengguna.', statusCode: 503, retryable: true });
  }

  return Object.freeze({ lookupIdentity });
}

module.exports = { createUserClient };
