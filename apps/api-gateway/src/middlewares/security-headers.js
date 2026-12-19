const { matchPublicRoute } = require('../routes/public-registry');

const ALLOWED_CORS_HEADERS = 'Authorization, Content-Type, Accept, Idempotency-Key, X-Correlation-Id';

function createSecurityHeadersMiddleware({ allowedOrigins = [] } = {}) {
  const originSet = new Set(allowedOrigins);

  return function securityHeadersMiddleware(req, res, next) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');

    const origin = req.get('origin');
    const originAllowed = Boolean(origin && originSet.size > 0 && originSet.has(origin));

    if (originAllowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }

    if (req.method === 'OPTIONS') {
      const requestedMethod = String(req.get('access-control-request-method') || '').toUpperCase();
      if (!originAllowed || !requestedMethod) {
        res.status(403).json({
          error: {
            code: 'FORBIDDEN',
            message: 'Origin atau metode CORS tidak diizinkan.',
            retryable: false
          },
          meta: {
            request_id: req.context ? req.context.requestId : null,
            correlation_id: req.context ? req.context.correlationId : null
          }
        });
        return;
      }

      const pathname = req.url.split('?')[0];
      const match = matchPublicRoute(requestedMethod, pathname);
      if (match.status !== 'MATCHED' && match.status !== 'INVALID_ID') {
        res.status(405).json({
          error: {
            code: 'METHOD_NOT_ALLOWED',
            message: 'Metode HTTP tidak diizinkan untuk path ini.',
            retryable: false
          },
          meta: {
            request_id: req.context ? req.context.requestId : null,
            correlation_id: req.context ? req.context.correlationId : null
          }
        });
        return;
      }

      res.setHeader('Access-Control-Allow-Methods', requestedMethod);
      res.setHeader('Access-Control-Allow-Headers', ALLOWED_CORS_HEADERS);
      res.setHeader('Access-Control-Max-Age', '600');
      res.status(204).end();
      return;
    }

    next();
  };
}

module.exports = { createSecurityHeadersMiddleware };
