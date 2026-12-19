const { createBaseApp, createLogger } = require('@travel-booking/shared-utils');
const { loadConfig } = require('./config/env');
const { createUserClient } = require('./clients/user.client');
const { createAccessTokenService } = require('./services/access-token.service');
const { createAuthService } = require('./services/auth.service');
const { createAuthController } = require('./controllers/auth.controller');
const { createAuthRouter } = require('./routes/auth.routes');

function createApp(options = {}) {
  const config = options.config || loadConfig({ loadEnvFile: false });
  const logger = options.logger || createLogger({
    serviceName: config.serviceName,
    level: config.logLevel
  });

  const userClient = options.userClient || createUserClient({
    userServiceUrl: config.userServiceUrl,
    timeoutMs: config.internalHttpTimeoutMs,
    serviceSigningKey: config.serviceSigningKey,
    serviceAssertionTtlSeconds: config.serviceAssertionTtlSeconds
  });

  const accessTokenService = createAccessTokenService({
    accessSigningKey: config.accessSigningKey,
    ttlSeconds: config.accessJwtTtlSeconds
  });

  const authService = createAuthService({
    userClient,
    accessTokenService
  });

  const authController = createAuthController({ authService });

  const defaultIsReady = async () => {
    if (!config.accessSigningKey || !config.serviceSigningKey) {
      return false;
    }
    return userClient.probeReadiness();
  };

  const isReady = options.isReady || defaultIsReady;

  return createBaseApp({
    config,
    logger,
    isReady,
    mountRoutes(expressApp) {
      expressApp.use('/api/v1/auth', createAuthRouter({ authController }));
    }
  });
}

module.exports = { createApp };
