const { createBaseApp, createLogger, createOwnerPool } = require('@travel-booking/shared-utils');
const { loadConfig } = require('./config/env');
const { createInternalClients } = require('./clients/internal.clients');
const { createMidtransClient } = require('./clients/midtrans.client');
const { createPaymentAuthMiddleware } = require('./middlewares/payment-auth');
const { createCheckoutService } = require('./services/checkout.service');
const { createNotificationService } = require('./services/notification.service');
const { createClosureService } = require('./services/closure.service');
const { createDeliveryAndProjectionService } = require('./services/delivery.service');
const { createRecoveryWorker } = require('./workers/recovery.worker');
const { createStatusWorker } = require('./workers/status.worker');
const { createPublicPaymentController } = require('./controllers/public.controller');
const { createInternalPaymentController } = require('./controllers/internal.controller');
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
    bookingServiceUrl: config.bookingServiceUrl,
    timeoutMs: config.internalHttpTimeoutMs,
    serviceSigningKey: config.serviceSigningKey,
    serviceAssertionTtlSeconds: config.serviceAssertionTtlSeconds
  });

  const midtransClient = options.midtransClient || createMidtransClient({
    snapOrigin: config.midtransSnapOrigin,
    apiOrigin: config.midtransApiOrigin,
    serverKey: config.midtransServerKey,
    signatureSecretKey: config.midtransSignatureSecretKey,
    enabledPayments: config.midtransEnabledPayments,
    notificationUrl: config.midtransNotificationUrl,
    timeoutMs: config.providerHttpTimeoutMs,
    nodeEnv: config.nodeEnv
  });

  const paymentAuth = createPaymentAuthMiddleware({
    db,
    accessJwtKeyRing: config.accessJwtKeyRing,
    serviceTrustRegistry: config.serviceTrustRegistry,
    internalClients,
    internalRateLimit: config.internalRateLimit,
    now: options.now
  });

  const checkoutService = createCheckoutService({
    db,
    internalClients,
    midtransClient,
    checkoutKeyRing: config.checkoutKeyRing,
    recoveryLeaseSeconds: config.recoveryLeaseSeconds,
    maxAutoAttempts: config.recoveryMaxAutoAttempts,
    backoffBaseMs: config.recoveryBackoffBaseMs,
    backoffMaxMs: config.recoveryBackoffMaxMs
  });
  const notificationService = createNotificationService({ db, midtransClient });
  const closureService = createClosureService({
    db,
    midtransClient,
    notificationService,
    checkoutKeyRing: config.checkoutKeyRing,
    maxAutoAttempts: config.recoveryMaxAutoAttempts,
    backoffBaseMs: config.recoveryBackoffBaseMs,
    backoffMaxMs: config.recoveryBackoffMaxMs
  });
  const deliveryService = createDeliveryAndProjectionService({
    db,
    internalClients,
    maxAutoAttempts: config.recoveryMaxAutoAttempts,
    backoffBaseMs: config.recoveryBackoffBaseMs,
    backoffMaxMs: config.recoveryBackoffMaxMs
  });

  const recoveryWorker = createRecoveryWorker({
    db,
    logger,
    checkoutService,
    closureService,
    deliveryService,
    pollMs: config.recoveryPollMs,
    batchSize: config.recoveryBatchSize,
    leaseSeconds: config.recoveryLeaseSeconds
  });

  const statusWorker = createStatusWorker({ db, midtransClient, notificationService, logger });

  const publicController = createPublicPaymentController({
    checkoutService,
    notificationService,
    deliveryService
  });
  const internalController = createInternalPaymentController({
    closureService,
    deliveryService
  });

  const defaultIsReady = async () => {
    if (
      !db ||
      !config.accessJwtKeyRing ||
      !config.serviceTrustRegistry ||
      !config.serviceSigningKey ||
      !config.checkoutKeyRing ||
      !config.midtransServerKey ||
      !config.midtransSignatureSecretKey
    ) {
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
        requireActiveUser: paymentAuth.requireActiveUser
      }));
      expressApp.use('/internal/v1', createInternalRouter({
        internalController,
        requireInternalService: paymentAuth.requireInternalService
      }));
    }
  });

  app.locals.services = {
    checkoutService,
    notificationService,
    closureService,
    deliveryService
  };
  app.locals.recoveryWorker = recoveryWorker;
  app.locals.statusWorker = statusWorker;

  if (options.startWorker === true && db) {
    recoveryWorker.start();
    statusWorker.start();
  }

  app.closeResources = async () => {
    await recoveryWorker.stop();
    await statusWorker.stop();
    paymentAuth.clearLimiter();
    if (ownsDb && db && typeof db.closeDatabase === 'function') {
      await db.closeDatabase();
    }
  };

  return app;
}

module.exports = { createApp };
