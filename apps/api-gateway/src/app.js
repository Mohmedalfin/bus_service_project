const express = require('express');
const {
  createLogger,
  createRequestContextMiddleware,
  createHealthRouter,
  notFoundHandler,
  createErrorHandler
} = require('@travel-booking/shared-utils');
const { loadConfig } = require('./config/env');
const { createSecurityHeadersMiddleware } = require('./middlewares/security-headers');
const { requestGuardMiddleware } = require('./middlewares/request-guard');
const { createRateLimiter } = require('./middlewares/rate-limit');
const { createUpstreamProxy } = require('./clients/upstream-proxy');
const { createPublicRouter } = require('./routes/public-router');

function createApp(options = {}) {
  const config = options.config || loadConfig({ loadEnvFile: false });
  const logger = options.logger || createLogger({
    serviceName: config.serviceName,
    level: config.logLevel
  });
  const rateLimiter = options.rateLimiter || createRateLimiter(options.rateLimiterOptions);
  const upstreamProxy = options.upstreamProxy || createUpstreamProxy({
    config,
    logger,
    fetchImpl: options.fetchImpl
  });

  // Gateway readiness is 200 only when config + public Access JWT verifier key ring are loaded.
  const isReady = options.isReady || (() => Boolean(config.accessJwtKeyRing));

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustedProxy ? 1 : false);

  app.use(createRequestContextMiddleware(logger));
  app.use(createSecurityHeadersMiddleware({ allowedOrigins: config.allowedOrigins }));
  app.use(requestGuardMiddleware);
  app.use('/health', createHealthRouter({ isReady }));

  app.use(createPublicRouter({
    config,
    rateLimiter,
    upstreamProxy,
    nowSeconds: options.nowSeconds
  }));

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  app.dispose = () => {
    rateLimiter.clear();
  };

  return app;
}

module.exports = { createApp };
