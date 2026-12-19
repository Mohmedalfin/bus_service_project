const {
  AppError,
  verifyAccessJwt,
  verifyServiceAssertion,
  verifyActorAssertion
} = require('@travel-booking/shared-utils');
const { extractSingleBearerToken } = require('./active-actor.middleware');

const INTERNAL_WINDOW_MS = 60_000;
const MAX_RATE_BUCKETS = 1000;

function extractServiceToken(req) {
  const raw = req.headers['x-service-authorization'];
  if (Array.isArray(raw) || typeof raw !== 'string' || raw.trim() === '') {
    throw new AppError({
      code: 'INVALID_SERVICE_IDENTITY',
      message: 'Header X-Service-Authorization wajib diisi.',
      statusCode: 401,
      retryable: false
    });
  }
  const match = /^Bearer (\S+)$/.exec(raw.trim());
  if (!match) {
    throw new AppError({
      code: 'INVALID_SERVICE_IDENTITY',
      message: 'Format X-Service-Authorization tidak valid.',
      statusCode: 401,
      retryable: false
    });
  }
  return match[1];
}

function createInternalAuthMiddleware({
  serviceTrustRegistry,
  accessJwtKeyRing,
  internalRateLimit = 120,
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

  function requireInternalService({ expectedScope, requireActor = false }) {
    return function internalAuthMiddleware(req, res, next) {
      try {
        res.setHeader('Cache-Control', 'no-store');

        if (!serviceTrustRegistry) {
          throw new AppError({
            code: 'UPSTREAM_UNAVAILABLE',
            message: 'Kepercayaan layanan internal belum siap.',
            statusCode: 503,
            retryable: false
          });
        }

        const serviceToken = extractServiceToken(req);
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
          expectedAudience: 'user-service',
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
              message: 'Authorization Bearer token wajib disertakan untuk delegasi aktor.',
              statusCode: 401,
              retryable: false
            });
          }

          const verifiedAccessClaims = verifyAccessJwt(accessToken, { keyRing: accessJwtKeyRing });
          const verifiedActor = verifyActorAssertion(actorAssertion, {
            trustRegistry: serviceTrustRegistry,
            expectedCaller: serviceAuth.caller,
            expectedAudience: 'user-service',
            expectedScope,
            accessToken,
            verifiedAccessClaims
          });

          req.actorClaims = verifiedAccessClaims;
          req.actorAssertion = verifiedActor;
        }

        req.serviceAuth = serviceAuth;
        next();
      } catch (err) {
        next(err);
      }
    };
  }

  return Object.freeze({
    requireInternalService,
    clearLimiter: () => rateBuckets.clear()
  });
}

module.exports = { createInternalAuthMiddleware };
