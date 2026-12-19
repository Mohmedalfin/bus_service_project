const { createBaseApp, createLogger, createOwnerPool } = require('@travel-booking/shared-utils');
const { loadConfig } = require('./config/env');
const { createCredentialsService } = require('./services/credentials.service');
const { createAccountsService } = require('./services/accounts.service');
const { createProfileService } = require('./services/profile.service');
const { createOperatorsService } = require('./services/operators.service');
const { createIdentityService } = require('./services/identity.service');
const { createActiveActorMiddleware } = require('./middlewares/active-actor.middleware');
const { createInternalAuthMiddleware } = require('./middlewares/internal-auth.middleware');
const { createProfileController } = require('./controllers/profile.controller');
const { createAdminUsersController } = require('./controllers/admin-users.controller');
const { createInternalController } = require('./controllers/internal.controller');
const { createProfileRouter } = require('./routes/profile.routes');
const { createAdminUsersRouter } = require('./routes/admin-users.routes');
const { createInternalRouter } = require('./routes/internal.routes');

function createApp(options = {}) {
  const config = options.config || loadConfig({ loadEnvFile: false });
  const logger = options.logger || createLogger({
    serviceName: config.serviceName,
    level: config.logLevel
  });

  const ownsDb = !options.db && Boolean(config.dbConfig);
  const db = options.db || (config.dbConfig ? createOwnerPool(config.dbConfig) : null);

  const credentialsService = createCredentialsService({
    db,
    maxConcurrency: config.argon2MaxConcurrency,
    loginAccountLimit: config.loginAccountRateLimit,
    loginAccountWindowMs: config.loginAccountWindowMs,
    now: options.now
  });
  const accountsService = createAccountsService({ db, credentialsService });
  const profileService = createProfileService({ db });
  const operatorsService = createOperatorsService({ db, accountsService });
  const identityService = createIdentityService({ db });

  const requireActiveActor = createActiveActorMiddleware({
    db,
    accessJwtKeyRing: config.accessJwtKeyRing
  });
  const internalAuth = createInternalAuthMiddleware({
    serviceTrustRegistry: config.serviceTrustRegistry,
    accessJwtKeyRing: config.accessJwtKeyRing,
    internalRateLimit: config.internalRateLimit,
    now: options.now
  });

  const profileController = createProfileController({ profileService });
  const adminUsersController = createAdminUsersController({ operatorsService });
  const internalController = createInternalController({
    accountsService,
    credentialsService,
    identityService
  });

  const defaultIsReady = async () => {
    if (!db || !config.accessJwtKeyRing || !config.serviceTrustRegistry) {
      return false;
    }
    const [probe] = await Promise.all([
      db.probeDatabase(),
      credentialsService.init()
    ]);
    return Boolean(probe && Number(probe.ok) === 1);
  };

  const isReady = options.isReady || defaultIsReady;

  const app = createBaseApp({
    config,
    logger,
    isReady,
    mountRoutes(expressApp) {
      expressApp.use('/api/v1/users', createProfileRouter({
        profileController,
        requireActiveActor
      }));
      expressApp.use('/api/v1/admin/users', createAdminUsersRouter({
        adminUsersController,
        requireActiveActor
      }));
      expressApp.use('/internal/v1', createInternalRouter({
        internalController,
        requireInternalService: internalAuth.requireInternalService,
        db
      }));
    }
  });

  app.locals.services = {
    credentialsService,
    accountsService,
    profileService,
    operatorsService,
    identityService
  };

  app.closeResources = async () => {
    credentialsService.clearLimiter();
    internalAuth.clearLimiter();
    if (ownsDb && db && typeof db.closeDatabase === 'function') {
      await db.closeDatabase();
    }
  };

  return app;
}

module.exports = { createApp };
