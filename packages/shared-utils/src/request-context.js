const crypto = require('node:crypto');

const SAFE_ID_REGEX = /^[A-Za-z0-9._-]{1,128}$/;

function normalizeHeaderId(rawValue) {
  if (typeof rawValue !== 'string') {
    return null;
  }
  const trimmed = rawValue.trim();
  if (!SAFE_ID_REGEX.test(trimmed)) {
    return null;
  }
  return trimmed;
}

function createRequestContextMiddleware(logger) {
  return function requestContextMiddleware(req, res, next) {
    const startNs = process.hrtime.bigint();
    const requestId = crypto.randomUUID();
    const incomingCorrelation = normalizeHeaderId(req.get('x-correlation-id'));
    const correlationId = incomingCorrelation || crypto.randomUUID();

    req.context = Object.freeze({
      requestId,
      correlationId
    });

    res.setHeader('X-Request-Id', requestId);
    res.setHeader('X-Correlation-Id', correlationId);

    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      logger.info({
        event: 'http_request_completed',
        request_id: requestId,
        correlation_id: correlationId,
        method: req.method,
        // Log path without query string to avoid leaking query parameters.
        path: req.path,
        status_code: res.statusCode,
        duration_ms: Math.round(durationMs * 100) / 100
      });
    });

    next();
  };
}

module.exports = {
  SAFE_ID_REGEX,
  normalizeHeaderId,
  createRequestContextMiddleware
};
