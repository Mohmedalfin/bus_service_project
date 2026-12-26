const { createBaseApp, createLogger, createOwnerPool } = require('@travel-booking/shared-utils');
const { loadConfig } = require('./config/env');
const { createUserClient } = require('./clients/user.client');
const { createTransportAuthMiddleware } = require('./middlewares/transport-auth');
const { createFleetService } = require('./services/fleet.service');
const { createRouteService } = require('./services/route.service');
const { createScheduleService } = require('./services/schedule.service');
const { createAssignmentService } = require('./services/assignment.service');
const { createProjectionService } = require('./services/projection.service');
const { createReservationService } = require('./services/reservation.service');
const { createScheduleLifecycleWorker } = require('./workers/schedule-lifecycle.worker');
const { createFleetController } = require('./controllers/fleet.controller');
const { createRouteController } = require('./controllers/route.controller');
const { createScheduleController } = require('./controllers/schedule.controller');
const { createAssignmentController } = require('./controllers/assignment.controller');
const { createProjectionController } = require('./controllers/projection.controller');
const { createReservationController } = require('./controllers/reservation.controller');
const { createAdminRouter } = require('./routes/admin.routes');
const { createOperatorRouter } = require('./routes/operator.routes');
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

  const transportAuth = createTransportAuthMiddleware({
    db,
    accessJwtKeyRing: config.accessJwtKeyRing,
    serviceTrustRegistry: config.serviceTrustRegistry,
    userClient,
    internalRateLimit: config.internalRateLimit,
    now: options.now
  });

  const fleetService = createFleetService({ db });
  const routeService = createRouteService({ db });
  const scheduleService = createScheduleService({
    db,
    bookingCutoffSeconds: config.bookingCutoffSeconds
  });
  const assignmentService = createAssignmentService({
    db,
    userClient,
    checkinWindowSeconds: config.checkinWindowSeconds
  });
  const projectionService = createProjectionService({
    db,
    bookingCutoffSeconds: config.bookingCutoffSeconds
  });
  const reservationService = createReservationService({
    db,
    holdTtlSeconds: config.holdTtlSeconds,
    bookingCutoffSeconds: config.bookingCutoffSeconds
  });

  const lifecycleWorker = createScheduleLifecycleWorker({
    db,
    logger,
    scanIntervalMs: config.lifecycleScanMs,
    batchSize: config.lifecycleBatchSize
  });

  const fleetController = createFleetController({ fleetService });
  const routeController = createRouteController({ routeService });
  const scheduleController = createScheduleController({ scheduleService });
  const assignmentController = createAssignmentController({ assignmentService });
  const projectionController = createProjectionController({ projectionService });
  const reservationController = createReservationController({
    reservationService,
    bookingMaxSeats: config.bookingMaxSeats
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
      expressApp.use('/api/v1/admin', createAdminRouter({
        fleetController,
        routeController,
        scheduleController,
        assignmentController,
        requireActiveRole: transportAuth.requireActiveRole
      }));
      expressApp.use('/api/v1/operator', createOperatorRouter({
        assignmentController,
        requireActiveRole: transportAuth.requireActiveRole
      }));
      expressApp.use('/internal/v1', createInternalRouter({
        projectionController,
        reservationController,
        assignmentController,
        requireInternalService: transportAuth.requireInternalService
      }));
    }
  });

  app.locals.services = {
    fleetService,
    routeService,
    scheduleService,
    assignmentService,
    projectionService,
    reservationService
  };
  app.locals.lifecycleWorker = lifecycleWorker;

  if (options.startWorker === true && db) {
    lifecycleWorker.start();
  }

  app.closeResources = async () => {
    await lifecycleWorker.stop();
    transportAuth.clearLimiter();
    if (ownsDb && db && typeof db.closeDatabase === 'function') {
      await db.closeDatabase();
    }
  };

  return app;
}

module.exports = { createApp };
