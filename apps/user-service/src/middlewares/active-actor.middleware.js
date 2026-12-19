const { AppError, verifyAccessJwt } = require('@travel-booking/shared-utils');
const usersRepo = require('../repositories/users.repository');

function extractSingleBearerToken(req, headerName = 'authorization') {
  const raw = req.headers[headerName];
  if (Array.isArray(raw)) {
    throw new AppError({
      code: 'INVALID_TOKEN',
      message: 'Header autentikasi duplikat tidak diizinkan.',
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

function createActiveActorMiddleware({ db, accessJwtKeyRing }) {
  return function requireActiveActor({ allowedRoles = null } = {}) {
    return async function activeActorMiddleware(req, res, next) {
      try {
        res.setHeader('Cache-Control', 'no-store');

        if (!db || !accessJwtKeyRing) {
          throw new AppError({
            code: 'UPSTREAM_UNAVAILABLE',
            message: 'Layanan pengguna belum siap.',
            statusCode: 503,
            retryable: false
          });
        }

        const token = extractSingleBearerToken(req, 'authorization');
        if (!token) {
          throw new AppError({
            code: 'AUTH_REQUIRED',
            message: 'Autentikasi diperlukan untuk mengakses endpoint ini.',
            statusCode: 401,
            retryable: false
          });
        }

        const claims = verifyAccessJwt(token, { keyRing: accessJwtKeyRing });
        const userRow = await db.withConnection((conn) => usersRepo.findById(conn, claims.sub));

        if (!userRow) {
          throw new AppError({
            code: 'INVALID_TOKEN',
            message: 'Akun autentikasi tidak ditemukan.',
            statusCode: 401,
            retryable: false
          });
        }

        if (userRow.status !== 'ACTIVE') {
          throw new AppError({
            code: 'ACCOUNT_DISABLED',
            message: 'Akun tidak aktif.',
            statusCode: 403,
            retryable: false
          });
        }

        if (userRow.role !== claims.role) {
          throw new AppError({
            code: 'FORBIDDEN',
            message: 'Role akun tidak sesuai dengan token aktif.',
            statusCode: 403,
            retryable: false
          });
        }

        if (Array.isArray(allowedRoles) && !allowedRoles.includes(userRow.role)) {
          throw new AppError({
            code: 'FORBIDDEN',
            message: 'Role pengguna tidak diizinkan mengakses endpoint ini.',
            statusCode: 403,
            retryable: false
          });
        }

        req.actor = Object.freeze({
          id: userRow.id,
          role: userRow.role,
          status: userRow.status,
          tokenClaims: claims
        });
        next();
      } catch (err) {
        next(err);
      }
    };
  };
}

module.exports = {
  extractSingleBearerToken,
  createActiveActorMiddleware
};
