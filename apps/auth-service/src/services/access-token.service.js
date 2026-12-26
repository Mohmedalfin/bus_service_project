const { ACCESS_JWT_TTL_SECONDS, AppError, ALLOWED_ROLES, UUID_V4_REGEX, signAccessJwt } = require('@travel-booking/shared-utils');

function createAccessTokenService({ accessSigningKey, ttlSeconds = ACCESS_JWT_TTL_SECONDS }) {
  function issueAccessToken(user) {
    if (!accessSigningKey) {
      throw new AppError({
        code: 'UPSTREAM_UNAVAILABLE',
        message: 'Kunci penandatanganan token Auth Service belum siap.',
        statusCode: 503,
        retryable: false
      });
    }

    if (
      !user ||
      user.status !== 'ACTIVE' ||
      typeof user.id !== 'string' || !UUID_V4_REGEX.test(user.id) ||
      !ALLOWED_ROLES.includes(user.role)
    ) {
      throw new AppError({
        code: 'UPSTREAM_INVALID_RESPONSE',
        message: 'Identitas pengguna tidak valid untuk penerbitan token.',
        statusCode: 502,
        retryable: false
      });
    }

    const accessToken = signAccessJwt({
      sub: user.id,
      role: user.role,
      privateKeyPem: accessSigningKey.privateKeyPem,
      kid: accessSigningKey.kid,
      ttlSeconds
    });

    return {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: ttlSeconds,
      user
    };
  }

  return Object.freeze({ issueAccessToken });
}

module.exports = { createAccessTokenService };
