const path = require('node:path');
const { loadAppConfig } = require('@travel-booking/shared-utils');

const APP_DIR = path.resolve(__dirname, '../..');
const SERVICE_NAME = 'ticket-validation-service';
const DEFAULT_PORT = 3007;

function loadConfig(options = {}) {
  return loadAppConfig({
    serviceName: SERVICE_NAME,
    appDir: APP_DIR,
    defaultPort: DEFAULT_PORT,
    ...options
  });
}

module.exports = {
  APP_DIR,
  SERVICE_NAME,
  DEFAULT_PORT,
  loadConfig
};
