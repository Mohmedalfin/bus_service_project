const { createLogger, startServiceServer } = require('@travel-booking/shared-utils');
const { loadConfig } = require('./config/env');
const { createApp } = require('./app');

async function main() {
  const config = loadConfig({ loadEnvFile: true });
  const logger = createLogger({
    serviceName: config.serviceName,
    level: config.logLevel
  });
  const app = createApp({ config, logger });

  await startServiceServer({ app, config, logger });
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`[ticket-validation-service] failed to start: ${err.message}`);
    process.exit(1);
  });
}

module.exports = { main };
