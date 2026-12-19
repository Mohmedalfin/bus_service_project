const { createBaseApp, createLogger, createOwnerPool } = require('@travel-booking/shared-utils');
const { loadConfig } = require('./config/env');
const { createInternalClients } = require('./clients/internal.clients');
const { createTicketAuthMiddleware } = require('./middlewares/ticket-auth');
const { createIssuanceService } = require('./services/issuance.service');
const { createTicketService } = require('./services/ticket.service');
const { createCheckinService } = require('./services/checkin.service');
const { createProjectionService } = require('./services/projection.service');
const { createPublicTicketController } = require('./controllers/public.controller');
const { createInternalTicketController } = require('./controllers/internal.controller');
const { createPublicRouter } = require('./routes/public.routes');
const { createInternalRouter } = require('./routes/internal.routes');

function createApp(options = {}) {
  const config = options.config || loadConfig({ loadEnvFile: false });
  const logger = options.logger || createLogger({
    serviceName: config.serviceName,
    level: config.logLevel
  });

  const ownsDb = !options.db && Boolean(config.dbConfig);
  const db = options.db || (config.dbConfig ? createOwnerPool(config.dbConfig) : null);

  const internalClients = options.internalClients || createInternalClients({
    userServiceUrl: config.userServiceUrl,
    transportServiceUrl: config.transportServiceUrl,
    bookingServiceUrl: config.bookingServiceUrl,
    timeoutMs: config.internalHttpTimeoutMs,
    serviceSigningKey: config.serviceSigningKey,
    serviceAssertionTtlSeconds: config.serviceAssertionTtlSeconds
  });

  const ticketAuth = createTicketAuthMiddleware({
    db,
    accessJwtKeyRing: config.accessJwtKeyRing,
    serviceTrustRegistry: config.serviceTrustRegistry,
    internalClients,
    internalRateLimit: config.internalRateLimit,
    now: options.now
  });

  const issuanceService = createIssuanceService({ db, internalClients });
  const ticketService = createTicketService({ db, internalClients });
  const checkinService = createCheckinService({
    db,
    internalClients,
    checkinWindowMinutes: config.checkinWindowMinutes
  });
  const projectionService = createProjectionService({ db, internalClients });

  const publicController = createPublicTicketController({ ticketService });
  const internalController = createInternalTicketController({
    issuanceService,
    checkinService,
    projectionService
  });

  const defaultIsReady = async () => {
    if (!db || !config.accessJwtKeyRing || !config.serviceTrustRegistry || !config.serviceSigningKey) {
      return false;
    }
    const probe = await db.probeDatabase();
    return Boolean(probe && Number(probe.ok) === 1);
  };
  const isReady = options.isReady || defaultIsReady;

  const app = createBaseApp({
    config,
    logger,
    isReady,
    mountRoutes(expressApp) {
      expressApp.use('/api/v1', createPublicRouter({
        publicController,
        requireActiveUser: ticketAuth.requireActiveUser
      }));
      expressApp.use('/internal/v1', createInternalRouter({
        internalController,
        requireInternalService: ticketAuth.requireInternalService
      }));
    }
  });

  app.locals.services = {
    issuanceService,
    ticketService,
    checkinService,
    projectionService
  };

  app.closeResources = async () => {
    ticketAuth.clearLimiter();
    if (ownsDb && db && typeof db.closeDatabase === 'function') {
      await db.closeDatabase();
    }
  };

  return app;
}

module.exports = { createApp };
