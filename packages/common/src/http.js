import { randomUUID } from 'node:crypto';
import express from 'express';
import { AppError, notFoundError } from './errors.js';

// Correlation IDs are trace metadata only: never identity, authorization or idempotency.
const CORRELATION_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

export function requestContext(req, res, next) {
  const incoming = req.get('x-correlation-id');
  req.context = {
    requestId: randomUUID(), // unique per HTTP attempt; never taken from the client
    correlationId: incoming && CORRELATION_ID_PATTERN.test(incoming) ? incoming : randomUUID(),
  };
  res.set('X-Request-Id', req.context.requestId);
  res.set('X-Correlation-Id', req.context.correlationId);
  next();
}

function accessLog(logger) {
  return (req, res, next) => {
    const started = process.hrtime.bigint();
    res.on('finish', () => {
      logger.info('http_request', {
        request_id: req.context.requestId,
        correlation_id: req.context.correlationId,
        status: res.statusCode,
        duration_ms: Number((process.hrtime.bigint() - started) / 1_000_000n),
      });
    });
    next();
  };
}

// Phase 00: liveness only. Readiness stays 503 until the owning phase activates real dependencies.
function healthRouter() {
  const router = express.Router();
  router.get('/live', (_req, res) => res.status(200).json({ status: 'UP' }));
  router.get('/ready', (_req, res) => res.status(503).json({ status: 'NOT_READY' }));
  return router;
}

export function errorHandler(logger) {
  return (err, req, res, next) => {
    if (res.headersSent) return next(err);
    const ctx = req.context ?? {};
    const known = err instanceof AppError;
    // Client-side parser/router errors (e.g. malformed URL encoding) become a generic 400.
    const clientError = !known && Number.isInteger(err?.status) && err.status >= 400 && err.status < 500;
    const status = known ? err.status : clientError ? 400 : 500;
    const code = known ? err.code : clientError ? 'INVALID_REQUEST' : 'INTERNAL_ERROR';
    const message = known ? err.message : clientError ? 'Permintaan tidak valid.' : 'Terjadi kesalahan internal.';
    if (status >= 500) logger.error('unhandled_error', { request_id: ctx.requestId, correlation_id: ctx.correlationId, error_code: code });
    res.status(status).json({
      error: { code, message, retryable: known ? err.retryable : false },
      meta: { request_id: ctx.requestId, correlation_id: ctx.correlationId },
    });
  };
}

export function createServiceApp({ logger }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(requestContext);
  app.use(accessLog(logger));
  app.use('/health', healthRouter());
  app.use((_req, _res, next) => next(notFoundError())); // no stub routes, no proxy, no fake data
  app.use(errorHandler(logger));
  return app;
}
