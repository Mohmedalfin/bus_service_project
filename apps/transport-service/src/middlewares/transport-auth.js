const {
  AppError,
  verifyAccessJwt,
  verifyServiceAssertion,
  verifyActorAssertion
} = require('@travel-booking/shared-utils');

const INTERNAL_WINDOW_MS = 60_000;
const MAX_RATE_BUCKETS = 1000;

function extractSingleBearerToken(req, headerName = 'authorization') {
  const raw = req.headers[headerName];
  if (Array.isArray(raw)) {
    throw new AppError({
      code: headerName === 'authorization' ? 'INVALID_TOKEN' : 'INVALID_SERVICE_IDENTITY',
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
      code: headerName === 'authorization' ? 'INVALID_TOKEN' : 'INVALID_SERVICE_IDENTITY',
      message: 'Format Bearer token tidak valid.',
      statusCode: 401,
      retryable: false
    });
  }
  return match[1];
}

function createTransportAuthMiddleware({
  db,
  accessJwtKeyRing,
  serviceTrustRegistry,
  userClient,
  internalRateLimit = 240,
  now = () => Date.now()
}) {
  const rateBuckets = new Map();

  function enforceInternalRateLimit(caller, scope) {
    const key = `${caller}:${scope}`;
    const current = now();
    let entry = rateBuckets.get(key);
    if (entry && entry.resetAt <= current) {
      rateBuckets.delete(key);
      entry = undefined;
    }

    if (!entry) {
      if (rateBuckets.size >= MAX_RATE_BUCKETS) {
        for (const [k, v] of rateBuckets.entries()) {
          if (v.resetAt <= current) {
            rateBuckets.delete(k);
          }
        }
      }
      if (rateBuckets.size >= MAX_RATE_BUCKETS) {
        throw new AppError({
          code: 'RATE_LIMITED',
          message: 'Batas permintaan internal terlampaui.',
          statusCode: 429,
          retryable: true,
          retryAfterSeconds: 60
        });
      }
      entry = { count: 0, resetAt: current + INTERNAL_WINDOW_MS };
      rateBuckets.set(key, entry);
    }

    if (entry.count >= internalRateLimit) {
      throw new AppError({
        code: 'RATE_LIMITED',
        message: 'Batas permintaan internal terlampaui.',
        statusCode: 429,
        retryable: true,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - current) / 1000))
      });
    }

    entry.count += 1;
  }

  function requireActiveAdmin() {
    return async function activeAdminMiddleware(req, res, next) {
      try {
        res.setHeader('Cache-Control', 'no-store');
        if (!db || !accessJwtKeyRing) {
          throw new AppError({
            code: 'UPSTREAM_UNAVAILABLE',
            message: 'Transport Service belum siap.',
            statusCode: 503,
            retryable: false
          });
        }

        const accessToken = extractSingleBearerToken(req, 'authorization');
        if (!accessToken) {
          throw new AppError({
            code: 'AUTH_REQUIRED',
            message: 'Autentikasi admin diperlukan.',
            statusCode: 401,
            retryable: false
          });
        }

        const claims = verifyAccessJwt(accessToken, { keyRing: accessJwtKeyRing });
        if (claims.role !== 'ADMIN') {
          throw new AppError({
            code: 'FORBIDDEN',
            message: 'Hanya ADMIN aktif yang diizinkan mengakses endpoint ini.',
            statusCode: 403,
            retryable: false
          });
        }

        const identity = await userClient.lookupIdentity({
          targetUserId: claims.sub,
          accessToken,
          actorClaims: claims,
          context: req.context
        });
        if (identity.status !== 'ACTIVE') {
          throw new AppError({
            code: 'ACCOUNT_DISABLED',
            message: 'Akun admin tidak aktif.',
            statusCode: 403,
            retryable: false
          });
        }
        if (identity.role !== 'ADMIN') {
          throw new AppError({
            code: 'FORBIDDEN',
            message: 'Role akun bukan ADMIN.',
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

  function requireInternalService({ expectedScope, requireActor = false, allowedActorRoles = null }) {
    return async function internalAuthMiddleware(req, res, next) {
      try {
        res.setHeader('Cache-Control', 'no-store');
        if (!db || !serviceTrustRegistry) {
          throw new AppError({
            code: 'UPSTREAM_UNAVAILABLE',
            message: 'Layanan internal Transport Service belum siap.',
            statusCode: 503,
            retryable: false
          });
        }

        const serviceToken = extractSingleBearerToken(req, 'x-service-authorization');
        if (!serviceToken) {
          throw new AppError({
            code: 'INVALID_SERVICE_IDENTITY',
            message: 'Header X-Service-Authorization wajib diisi.',
            statusCode: 401,
            retryable: false
          });
        }

        const rawActorHeader = req.headers['x-actor-assertion'];
        if (Array.isArray(rawActorHeader)) {
          throw new AppError({
            code: 'INVALID_SERVICE_IDENTITY',
            message: 'Header X-Actor-Assertion duplikat tidak diizinkan.',
            statusCode: 401,
            retryable: false
          });
        }
        const actorAssertion = typeof rawActorHeader === 'string' && rawActorHeader.trim() !== ''
          ? rawActorHeader.trim()
          : null;

        if (!requireActor && actorAssertion !== null) {
          throw new AppError({
            code: 'INVALID_SERVICE_IDENTITY',
            message: 'X-Actor-Assertion tidak diizinkan pada operasi ini.',
            statusCode: 401,
            retryable: false
          });
        }
        if (requireActor && actorAssertion === null) {
          throw new AppError({
            code: 'INVALID_SERVICE_IDENTITY',
            message: 'X-Actor-Assertion wajib disertakan pada operasi ini.',
            statusCode: 401,
            retryable: false
          });
        }

        const serviceAuth = verifyServiceAssertion(serviceToken, {
          trustRegistry: serviceTrustRegistry,
          expectedAudience: 'transport-service',
          expectedScope,
          method: req.method,
          target: req.originalUrl,
          rawBody: req.rawBody || Buffer.alloc(0),
          actorAssertion
        });

        enforceInternalRateLimit(serviceAuth.caller, serviceAuth.scope);

        if (requireActor) {
          const accessToken = extractSingleBearerToken(req, 'authorization');
          if (!accessToken) {
            throw new AppError({
              code: 'AUTH_REQUIRED',
              message: 'Authorization Bearer token wajib disertakan.',
              statusCode: 401,
              retryable: false
            });
          }

          const claims = verifyAccessJwt(accessToken, { keyRing: accessJwtKeyRing });
          verifyActorAssertion(actorAssertion, {
            trustRegistry: serviceTrustRegistry,
            expectedCaller: serviceAuth.caller,
            expectedAudience: 'transport-service',
            expectedScope,
            accessToken,
            verifiedAccessClaims: claims
          });

          if (Array.isArray(allowedActorRoles) && !allowedActorRoles.includes(claims.role)) {
            throw new AppError({
              code: 'FORBIDDEN',
              message: 'Role aktor tidak diizinkan pada operasi internal ini.',
              statusCode: 403,
              retryable: false
            });
          }

          const identity = await userClient.lookupIdentity({
            targetUserId: claims.sub,
            accessToken,
            actorClaims: claims,
            context: req.context
          });
          if (identity.status !== 'ACTIVE') {
            throw new AppError({
              code: 'ACCOUNT_DISABLED',
              message: 'Akun aktor tidak aktif.',
              statusCode: 403,
              retryable: false
            });
          }
          if (identity.role !== claims.role || (Array.isArray(allowedActorRoles) && !allowedActorRoles.includes(identity.role))) {
            throw new AppError({
              code: 'FORBIDDEN',
              message: 'Role aktor terkini tidak diizinkan.',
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
        }

        req.serviceAuth = serviceAuth;
        next();
      } catch (err) {
        next(err);
      }
    };
  }

  return Object.freeze({
    requireActiveAdmin,
    requireInternalService,
    clearLimiter: () => rateBuckets.clear()
  });
}

module.exports = {
  extractSingleBearerToken,
  createTransportAuthMiddleware
};
