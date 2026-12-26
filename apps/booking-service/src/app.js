const { createBaseApp, createLogger, createOwnerPool } = require('@travel-booking/shared-utils');
const { loadConfig } = require('./config/env');
const { createUserClient } = require('./clients/user.client');
const { createTransportClient } = require('./clients/transport.client');
const { createPaymentClient, createTicketClient } = require('./clients/downstream.clients');
const { createBookingAuthMiddleware } = require('./middlewares/booking-auth');
const { createHoldService } = require('./services/hold.service');
const { createBookingService } = require('./services/booking.service');
const { createClosureService } = require('./services/closure.service');
const { createPaymentInboxService } = require('./services/payment-inbox.service');
const { createFulfillmentService } = require('./services/fulfillment.service');
const { createPaymentCaseService } = require('./services/payment-case.service');
const { createProjectionService } = require('./services/projection.service');
const { createRecoveryWorker } = require('./workers/recovery.worker');
const { createPublicBookingController } = require('./controllers/public.controller');
const { createInternalBookingController } = require('./controllers/internal.controller');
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

  const userClient = options.userClient || createUserClient({
    userServiceUrl: config.userServiceUrl,
    timeoutMs: config.internalHttpTimeoutMs,
    serviceSigningKey: config.serviceSigningKey,
    serviceAssertionTtlSeconds: config.serviceAssertionTtlSeconds
  });
  const transportClient = options.transportClient || createTransportClient({
    transportServiceUrl: config.transportServiceUrl,
    timeoutMs: config.internalHttpTimeoutMs,
    serviceSigningKey: config.serviceSigningKey,
    serviceAssertionTtlSeconds: config.serviceAssertionTtlSeconds
  });
  const paymentClient = options.paymentClient || createPaymentClient({
    paymentServiceUrl: config.paymentServiceUrl,
    paymentEnabled: config.paymentEnabled,
    timeoutMs: config.internalHttpTimeoutMs,
    serviceSigningKey: config.serviceSigningKey,
    serviceAssertionTtlSeconds: config.serviceAssertionTtlSeconds
  });
  const ticketClient = options.ticketClient || createTicketClient({
    ticketServiceUrl: config.ticketServiceUrl,
    ticketEnabled: config.ticketEnabled,
    timeoutMs: config.internalHttpTimeoutMs,
    serviceSigningKey: config.serviceSigningKey,
    serviceAssertionTtlSeconds: config.serviceAssertionTtlSeconds
  });

  const bookingAuth = createBookingAuthMiddleware({
    db,
    accessJwtKeyRing: config.accessJwtKeyRing,
    serviceTrustRegistry: config.serviceTrustRegistry,
    userClient,
    internalRateLimit: config.internalRateLimit,
    now: options.now
  });

  const holdService = createHoldService({
    db,
    transportClient,
    maxAutoAttempts: config.recoveryMaxAutoAttempts,
    backoffBaseMs: config.recoveryBackoffBaseMs,
    backoffMaxMs: config.recoveryBackoffMaxMs
  });
  const bookingService = createBookingService({
    db,
    holdService,
    recoveryLeaseSeconds: config.recoveryLeaseSeconds
  });
  const closureService = createClosureService({
    db,
    paymentClient,
    transportClient,
    maxAutoAttempts: config.recoveryMaxAutoAttempts,
    backoffBaseMs: config.recoveryBackoffBaseMs,
    backoffMaxMs: config.recoveryBackoffMaxMs
  });
  const paymentInboxService = createPaymentInboxService({ db });
  const fulfillmentService = createFulfillmentService({
    db,
    transportClient,
    ticketClient,
    maxAutoAttempts: config.recoveryMaxAutoAttempts,
    backoffBaseMs: config.recoveryBackoffBaseMs,
    backoffMaxMs: config.recoveryBackoffMaxMs
  });
  const paymentCaseService = createPaymentCaseService({
    db,
    paymentClient,
    backoffBaseMs: config.recoveryBackoffBaseMs,
    backoffMaxMs: config.recoveryBackoffMaxMs
  });
  const projectionService = createProjectionService({ db });

  const recoveryWorker = createRecoveryWorker({
    db,
    logger,
    holdService,
    closureService,
    fulfillmentService,
    paymentCaseService,
    deadlineScanMs: config.recoveryDeadlineScanMs,
    pollMs: config.recoveryPollMs,
    batchSize: config.recoveryBatchSize,
    leaseSeconds: config.recoveryLeaseSeconds
  });

  const publicController = createPublicBookingController({
    bookingService,
    bookingMaxSeats: config.bookingMaxSeats
  });
  const internalController = createInternalBookingController({
    paymentInboxService,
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
      expressApp.use('/api/v1/bookings', createPublicRouter({
        publicController,
        requireActiveUser: bookingAuth.requireActiveUser
      }));
      expressApp.use('/internal/v1', createInternalRouter({
        internalController,
        requireInternalService: bookingAuth.requireInternalService
      }));
    }
  });

  app.locals.services = {
    holdService,
    bookingService,
    closureService,
    paymentInboxService,
    fulfillmentService,
    projectionService
  };
  app.locals.recoveryWorker = recoveryWorker;

  if (options.startWorker === true && db) {
    recoveryWorker.start();
  }

  app.closeResources = async () => {
    await recoveryWorker.stop();
    bookingAuth.clearLimiter();
    if (ownsDb && db && typeof db.closeDatabase === 'function') {
      await db.closeDatabase();
    }
  };

  return app;
}

module.exports = { createApp };
