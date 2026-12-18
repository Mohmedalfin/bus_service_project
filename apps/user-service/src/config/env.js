const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');
const {
  loadAppConfig,
  loadDbConfig,
  parseStrictInt,
  loadPublicKeyRingFromFile,
  loadServiceTrustRegistryFromFile
} = require('@travel-booking/shared-utils');

const APP_DIR = path.resolve(__dirname, '../..');
const SERVICE_NAME = 'user-service';
const DEFAULT_PORT = 3002;

function readLocalEnv(appDir) {
  const envPath = path.join(appDir, '.env');
  if (!fs.existsSync(envPath)) {
    return {};
  }
  return dotenv.parse(fs.readFileSync(envPath, 'utf8'));
}

function loadConfig(options = {}) {
  const loadEnvFile = options.loadEnvFile !== false;
  const envInput = options.env || process.env;
  const fileValues = loadEnvFile ? readLocalEnv(APP_DIR) : {};
  const merged = { ...fileValues, ...envInput };

  const base = loadAppConfig({
    serviceName: SERVICE_NAME,
    appDir: APP_DIR,
    defaultPort: DEFAULT_PORT,
    env: envInput,
    loadEnvFile
  });

  const argon2MaxConcurrency = parseStrictInt(
    merged.ARGON2_MAX_CONCURRENCY ?? 4,
    'ARGON2_MAX_CONCURRENCY',
    { min: 1, max: 16 }
  );
  const loginAccountRateLimit = parseStrictInt(
    merged.LOGIN_ACCOUNT_RATE_LIMIT ?? 5,
    'LOGIN_ACCOUNT_RATE_LIMIT',
    { min: 1, max: 1000 }
  );
  const loginAccountWindowMs = parseStrictInt(
    merged.LOGIN_ACCOUNT_WINDOW_MS ?? 60000,
    'LOGIN_ACCOUNT_WINDOW_MS',
    { min: 1000, max: 3600000 }
  );
  const internalRateLimit = parseStrictInt(
    merged.INTERNAL_RATE_LIMIT ?? 120,
    'INTERNAL_RATE_LIMIT',
    { min: 1, max: 10000 }
  );

  const publicKeysFile = merged.ACCESS_JWT_PUBLIC_KEYS_FILE ? String(merged.ACCESS_JWT_PUBLIC_KEYS_FILE).trim() : '';
  let accessJwtKeyRing = options.accessJwtKeyRing || null;
  if (!accessJwtKeyRing && publicKeysFile) {
    const resolved = path.isAbsolute(publicKeysFile) ? publicKeysFile : path.resolve(APP_DIR, publicKeysFile);
    accessJwtKeyRing = loadPublicKeyRingFromFile(resolved);
  }

  const trustRegistryFile = merged.SERVICE_TRUST_REGISTRY_FILE ? String(merged.SERVICE_TRUST_REGISTRY_FILE).trim() : '';
  let serviceTrustRegistry = options.serviceTrustRegistry || null;
  if (!serviceTrustRegistry && trustRegistryFile) {
    const resolved = path.isAbsolute(trustRegistryFile) ? trustRegistryFile : path.resolve(APP_DIR, trustRegistryFile);
    serviceTrustRegistry = loadServiceTrustRegistryFromFile(resolved);
  }

  let dbConfig = options.dbConfig || null;
  const hasAnyDbVar = Boolean(
    (merged.DB_NAME && String(merged.DB_NAME).trim()) ||
    (merged.DB_USER && String(merged.DB_USER).trim()) ||
    (merged.DB_PASSWORD && String(merged.DB_PASSWORD).trim())
  );
  if (!dbConfig && hasAnyDbVar) {
    const expectedSchema = base.nodeEnv === 'test' ? 'user_db_test' : 'user_db';
    dbConfig = loadDbConfig({
      expectedSchema,
      appDir: APP_DIR,
      env: envInput,
      loadEnvFile,
      allowRoot: false
    });
  }

  return Object.freeze({
    ...base,
    argon2MaxConcurrency,
    loginAccountRateLimit,
    loginAccountWindowMs,
    internalRateLimit,
    accessJwtKeyRing,
    serviceTrustRegistry,
    dbConfig
  });
}

module.exports = {
  APP_DIR,
  SERVICE_NAME,
  DEFAULT_PORT,
  loadConfig
};
