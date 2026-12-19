const { createLogger, startServiceServer } = require('@travel-booking/shared-utils');
const { loadConfig } = require('./config/env');
const { createApp } = require('./app');

async function main() {
  const config = loadConfig();
  const logger = createLogger({
    serviceName: config.serviceName,
    level: config.logLevel
  });
  const app = createApp({ config, logger, startWorker: true });

  await startServiceServer({
    app,
    config,
    logger,
    onClose: () => app.closeResources()
  });
}

if (require.main === module) {
  main().catch((err) => {
    const message = err && err.name === 'ConfigError' ? err.message : 'Service startup failed';
    process.stderr.write(`${message}\n`);
    process.exit(1);
  });
}

module.exports = { main };
