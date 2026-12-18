const { AppError, verifyAccessJwt } = require('@travel-booking/shared-utils');

function extractSingleBearerToken(req) {
  const raw = req.headers.authorization;
  if (Array.isArray(raw)) {
    throw new AppError({
      code: 'INVALID_TOKEN',
      message: 'Header Authorization duplikat tidak diizinkan.',
      statusCode: 401,
      retryable: false
    });
  }
  if (typeof raw !== 'string' || raw.trim() === '') {
    return null;
  }
  const match = /^Bearer (\S+)$/.exec(raw.trim());
  if (!match) {
    throw new AppError({
      code: 'INVALID_TOKEN',
      message: 'Format Bearer token tidak valid.',
      statusCode: 401,
      retryable: false
    });
  }
  return match[1];
}

function createOperatorAuthMiddleware({ accessJwtKeyRing, downstreamClients }) {
  return async function requireActiveOperator(req, res, next) {
    try {
      res.setHeader('Cache-Control', 'no-store');
      if (!accessJwtKeyRing) {
        throw new AppError({
          code: 'UPSTREAM_UNAVAILABLE',
          message: 'Ticket Validation Service belum siap.',
          statusCode: 503,
          retryable: false
        });
      }
      const accessToken = extractSingleBearerToken(req);
      if (!accessToken) {
        throw new AppError({
          code: 'AUTH_REQUIRED',
          message: 'Autentikasi diperlukan.',
          statusCode: 401,
          retryable: false
        });
      }
      const claims = verifyAccessJwt(accessToken, { keyRing: accessJwtKeyRing });
      if (claims.role !== 'OPERATOR') {
        throw new AppError({
          code: 'FORBIDDEN',
          message: 'Hanya OPERATOR yang diizinkan mengakses endpoint ini.',
          statusCode: 403,
          retryable: false
        });
      }
      const identity = await downstreamClients.lookupIdentity({
        targetUserId: claims.sub,
        accessToken,
        actorClaims: claims,
        context: req.context
      });
      if (identity.status !== 'ACTIVE') {
        throw new AppError({
          code: 'ACCOUNT_DISABLED',
          message: 'Akun operator tidak aktif.',
          statusCode: 403,
          retryable: false
        });
      }
      if (identity.role !== 'OPERATOR') {
        throw new AppError({
          code: 'FORBIDDEN',
          message: 'Role akun bukan OPERATOR.',
          statusCode: 403,
          retryable: false
        });
      }
      req.actor = Object.freeze({
        id: identity.id,
        role: identity.role,
        status: identity.status,
        accessToken,
        claims
      });
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = { createOperatorAuthMiddleware };
