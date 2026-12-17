const { createBaseApp, createLogger } = require('@travel-booking/shared-utils');
const { loadConfig } = require('./config/env');

function createApp(options = {}) {
  const config = options.config || loadConfig({ loadEnvFile: false });
  const logger = options.logger || createLogger({
    serviceName: config.serviceName,
    level: config.logLevel
  });

  // Phase 00 scaffold: readiness stays false (503) until owner activation phase.
  const isReady = options.isReady || (() => false);

  return createBaseApp({
    config,
    logger,
    isReady
  });
}

module.exports = { createApp };
