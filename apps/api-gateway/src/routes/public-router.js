const { AppError } = require('@travel-booking/shared-utils');
const { matchPublicRoute } = require('./public-registry');
const { enforceBodyPolicy } = require('../middlewares/body-policy');
const { enforceAccessAuth } = require('../middlewares/access-auth');
const { normalizeClientIp } = require('../middlewares/rate-limit');

function createPublicRouter({ config, rateLimiter, upstreamProxy, nowSeconds }) {
  return async function publicRouterHandler(req, res, next) {
    try {
      const { rawPath } = req.gatewayTarget;
      const match = matchPublicRoute(req.method, rawPath);

      if (match.status === 'NOT_FOUND') {
        next();
        return;
      }

      if (match.status === 'METHOD_NOT_ALLOWED') {
        res.setHeader('Allow', match.allowedMethods.join(', '));
        throw new AppError({
          code: 'METHOD_NOT_ALLOWED',
          message: 'Metode HTTP tidak diizinkan untuk path ini.',
          statusCode: 405,
          retryable: false
        });
      }

      if (match.status === 'INVALID_ID') {
        throw new AppError({
          code: 'INVALID_ID',
          message: `Parameter ${match.paramName} harus berupa UUID v4 kanonik.`,
          statusCode: 400,
          retryable: false
        });
      }

      const { route } = match;
      const clientIp = normalizeClientIp(req, config.trustedProxy);
      const bucketPolicy = rateLimiter.policies[route.rateBucket];

      // Pre-auth IP rate limiting for IP-scoped buckets
      if (bucketPolicy && bucketPolicy.scope === 'ip') {
        rateLimiter.enforce(route.rateBucket, clientIp, res);
      }

      // Access JWT verification & coarse role gate + Idempotency-Key validation
      try {
        enforceAccessAuth(req, route, {
          keyRing: config.accessJwtKeyRing,
          nowSeconds
        });
      } catch (authErr) {
        if (authErr instanceof AppError && authErr.statusCode === 401) {
          rateLimiter.enforce('invalid_auth', clientIp, res);
        }
        throw authErr;
      }

      // Actor-scoped rate limiting after verified subject
      if (bucketPolicy && bucketPolicy.scope === 'actor') {
        const subject = req.auth ? req.auth.sub : clientIp;
        rateLimiter.enforce(route.rateBucket, subject, res);
      }

      // Strict body policy (byte cap, content-type, duplicate-key / prototype-key JSON checks)
      await enforceBodyPolicy(req, route);

      // Forward to fixed owner origin if enabled
      await upstreamProxy(req, res, route);
    } catch (err) {
      next(err);
    }
  };
}

module.exports = { createPublicRouter };
