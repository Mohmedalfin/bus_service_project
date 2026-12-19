const express = require('express');
const { createRequestContextMiddleware } = require('./request-context');
const { createHealthRouter } = require('./health');
const { notFoundHandler, createErrorHandler } = require('./errors');

function createBaseApp({ config, logger, isReady = () => false, mountRoutes } = {}) {
  if (!config || !logger) {
    throw new Error('createBaseApp requires config and logger');
  }

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', false);

  app.use(createRequestContextMiddleware(logger));
  app.use('/health', createHealthRouter({ isReady }));

  if (typeof mountRoutes === 'function') {
    mountRoutes(app);
  }

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}

module.exports = { createBaseApp };
