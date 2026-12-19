const { AppError, verifyAccessJwt } = require('@travel-booking/shared-utils');
const dto = require('../mappers/projections');

function createAuthMiddleware({ config, client }) {
  return function authenticate(roles = null) {
    return async (req, res, next) => {
      try {
        const raw = req.headers.authorization;
        const authorizationHeaders = req.rawHeaders.filter((value, index) => index % 2 === 0 && value.toLowerCase() === 'authorization').length;
        if (authorizationHeaders > 1) { throw new AppError({ code: 'INVALID_TOKEN', message: 'Header autentikasi duplikat.', statusCode: 401, retryable: false }); }
        if (raw === undefined && roles === null) { next(); return; }
        if (typeof raw !== 'string' || !/^Bearer \S+$/.test(raw)) {
          throw new AppError({ code: raw === undefined ? 'AUTH_REQUIRED' : 'INVALID_TOKEN', message: 'Bearer token diperlukan.', statusCode: 401, retryable: false });
        }
        if (!config.accessJwtKeyRing) { throw new AppError({ code: 'UPSTREAM_UNAVAILABLE', message: 'Verifikasi identitas belum siap.', statusCode: 503, retryable: false }); }
        const accessToken = raw.slice(7);
        const claims = verifyAccessJwt(accessToken, { keyRing: config.accessJwtKeyRing });
        if (roles === null) { next(); return; }
        if (!roles.includes(claims.role)) { throw new AppError({ code: 'FORBIDDEN', message: 'Role tidak diizinkan.', statusCode: 403, retryable: false }); }
        const actor = { id: claims.sub, role: claims.role, accessToken, claims };
        const response = await client.read('identity', { id: claims.sub, actor, context: req.aggregationContext });
        const identity = dto.object(response.data);
        dto.check(identity.id === claims.sub && ['ACTIVE', 'DISABLED'].includes(identity.status) && ['CUSTOMER', 'ADMIN', 'OPERATOR'].includes(identity.role));
        dto.timestamp(identity.checked_at);
        if (identity.status !== 'ACTIVE' || identity.role !== claims.role) { throw new AppError({ code: 'FORBIDDEN', message: 'Identitas aktif yang sesuai diperlukan.', statusCode: 403, retryable: false }); }
        req.actor = Object.freeze(actor);
        next();
      } catch (error) { next(error); }
    };
  };
}
module.exports = { createAuthMiddleware };
