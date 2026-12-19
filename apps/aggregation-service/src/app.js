const { createBaseApp, createLogger } = require('@travel-booking/shared-utils');
const { loadConfig } = require('./config/env');
const { createOwnerClient } = require('./clients/owner.client');
const { createCompositionService } = require('./services/composition.service');
const { createAuthMiddleware } = require('./middlewares/auth.middleware');
const { createReadController } = require('./controllers/read.controller');
const { createPublicRouter } = require('./routes/public.routes');

function createApp(options = {}) {
  const config = options.config || loadConfig({ loadEnvFile: false });
  const logger = options.logger || createLogger({
    serviceName: config.serviceName,
    level: config.logLevel
  });

  const active = new Set();
  let closing = false;
  const client = options.client || createOwnerClient({ config, logger });
  const service = createCompositionService({ client });
  const authenticate = createAuthMiddleware({ config, client });
  const handler = createReadController({ service });
  const isReady = options.isReady || (() => Boolean(!closing && config.accessJwtKeyRing && config.serviceSigningKey));

  const app = createBaseApp({
    config,
    logger,
    isReady,
    mountRoutes(base) {
      base.use('/api/v1', (req, res, next) => {
        const controller = new AbortController();
        active.add(controller);
        const timer = setTimeout(() => controller.abort(), config.aggregationBudgetMs);
        req.aggregationContext = { ...req.context, deadline: Date.now() + config.aggregationBudgetMs, signal: controller.signal };
        const abort = () => controller.abort();
        const cleanup = () => { clearTimeout(timer); active.delete(controller); req.removeListener('aborted', abort); };
        req.once('aborted', abort);
        res.once('finish', cleanup);
        res.once('close', () => { if (!res.writableFinished) { abort(); } cleanup(); });
        if (closing) { controller.abort(); }
        res.setHeader('Cache-Control', 'no-store');
        next();
      }, createPublicRouter({ authenticate, handler }));
    }
  });
  app.closeResources = async () => { closing = true; for (const controller of active) { controller.abort(); } active.clear(); };
  return app;
}

module.exports = { createApp };
