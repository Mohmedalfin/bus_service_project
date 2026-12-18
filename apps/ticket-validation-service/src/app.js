const { createBaseApp, createLogger } = require('@travel-booking/shared-utils');
const { loadConfig } = require('./config/env');
const { createDownstreamClients } = require('./clients/downstream.clients');
const { createOperatorAuthMiddleware } = require('./middlewares/operator-auth');
const { createValidationService } = require('./services/validation.service');
const { createOperatorController } = require('./controllers/operator.controller');
const { createOperatorRouter } = require('./routes/operator.routes');

function createApp(options = {}) {
  const config = options.config || loadConfig({ loadEnvFile: false });
  const logger = options.logger || createLogger({
    serviceName: config.serviceName,
    level: config.logLevel
  });

  const downstreamClients = options.downstreamClients || createDownstreamClients({
    userServiceUrl: config.userServiceUrl,
    transportServiceUrl: config.transportServiceUrl,
    ticketServiceUrl: config.ticketServiceUrl,
    timeoutMs: config.internalHttpTimeoutMs,
    serviceSigningKey: config.serviceSigningKey,
    serviceAssertionTtlSeconds: config.serviceAssertionTtlSeconds
  });

  const requireActiveOperator = createOperatorAuthMiddleware({
    accessJwtKeyRing: config.accessJwtKeyRing,
    downstreamClients
  });

  const validationService = createValidationService({ downstreamClients });
  const operatorController = createOperatorController({ validationService });

  const defaultIsReady = () => Boolean(config.accessJwtKeyRing && config.serviceSigningKey);
  const isReady = options.isReady || defaultIsReady;

  const app = createBaseApp({
    config,
    logger,
    isReady,
    mountRoutes(expressApp) {
      expressApp.use('/api/v1/operator/tickets', createOperatorRouter({
        operatorController,
        requireActiveOperator
      }));
    }
  });

  app.locals.services = { validationService };
  return app;
}

module.exports = { createApp };
