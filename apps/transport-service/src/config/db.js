const path = require('node:path');
const { loadDbConfig, createOwnerPool } = require('@travel-booking/shared-utils');

const APP_DIR = path.resolve(__dirname, '../..');
const CANONICAL_SCHEMA = 'transport_db';

function resolveExpectedSchema(envMode = 'dev') {
  if (envMode === 'test') {
    return `${CANONICAL_SCHEMA}_test`;
  }
  return CANONICAL_SCHEMA;
}

function loadOwnerDbConfig(options = {}) {
  const envMode = options.envMode || (options.env && options.env.NODE_ENV === 'test' ? 'test' : 'dev');
  return loadDbConfig({
    expectedSchema: resolveExpectedSchema(envMode),
    appDir: APP_DIR,
    ...options
  });
}

function createOwnerDatabase(options = {}) {
  const dbConfig = options.dbConfig || loadOwnerDbConfig(options);
  return createOwnerPool(dbConfig);
}

module.exports = {
  APP_DIR,
  CANONICAL_SCHEMA,
  resolveExpectedSchema,
  loadOwnerDbConfig,
  createOwnerDatabase
};
