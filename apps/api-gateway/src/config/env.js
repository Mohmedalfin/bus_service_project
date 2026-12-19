const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');
const {
  ConfigError,
  loadAppConfig,
  parseStrictInt,
  loadPublicKeyRingFromFile
} = require('@travel-booking/shared-utils');
const { loadUpstreamOrigins, parseEnabledOwners } = require('./upstreams');

const APP_DIR = path.resolve(__dirname, '../..');
const SERVICE_NAME = 'api-gateway';
const DEFAULT_PORT = 3000;

function readLocalEnv(appDir) {
  const envPath = path.join(appDir, '.env');
  if (!fs.existsSync(envPath)) {
    return {};
  }
  return dotenv.parse(fs.readFileSync(envPath, 'utf8'));
}

function parseAllowedOrigins(raw) {
  if (!raw || String(raw).trim() === '') {
    return Object.freeze([]);
  }
  const origins = String(raw)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const origin of origins) {
    if (origin === '*') {
      throw new ConfigError('ALLOWED_ORIGINS', 'wildcard origin is not permitted');
    }
    let parsed;
    try {
      parsed = new URL(origin);
    } catch (_err) {
      throw new ConfigError('ALLOWED_ORIGINS', 'contains invalid origin URL');
    }
    if (parsed.origin !== origin) {
      throw new ConfigError('ALLOWED_ORIGINS', 'must contain exact origin without path/query');
    }
  }
  return Object.freeze(origins);
}

function parseBooleanFlag(raw, name, defaultValue = false) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return defaultValue;
  }
  const value = String(raw).trim().toLowerCase();
  if (value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }
  throw new ConfigError(name, 'must be true or false');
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

  const allowedOrigins = parseAllowedOrigins(merged.ALLOWED_ORIGINS);
  const trustedProxy = parseBooleanFlag(merged.TRUSTED_PROXY, 'TRUSTED_PROXY', false);
  const enabledOwners = parseEnabledOwners(merged.GATEWAY_ENABLED_OWNERS);
  const upstreams = loadUpstreamOrigins(merged, base.nodeEnv);

  const readTimeoutMs = parseStrictInt(merged.GATEWAY_READ_TIMEOUT_MS ?? 8000, 'GATEWAY_READ_TIMEOUT_MS', { min: 50, max: 60000 });
  const commandTimeoutMs = parseStrictInt(merged.GATEWAY_COMMAND_TIMEOUT_MS ?? 15000, 'GATEWAY_COMMAND_TIMEOUT_MS', { min: 50, max: 60000 });
  const paymentTimeoutMs = parseStrictInt(merged.GATEWAY_PAYMENT_TIMEOUT_MS ?? 25000, 'GATEWAY_PAYMENT_TIMEOUT_MS', { min: 50, max: 60000 });

  const publicKeysFile = merged.ACCESS_JWT_PUBLIC_KEYS_FILE ? String(merged.ACCESS_JWT_PUBLIC_KEYS_FILE).trim() : '';
  let accessJwtKeyRing = options.accessJwtKeyRing || null;
  if (!accessJwtKeyRing && publicKeysFile) {
    const resolvedPath = path.isAbsolute(publicKeysFile) ? publicKeysFile : path.resolve(APP_DIR, publicKeysFile);
    accessJwtKeyRing = loadPublicKeyRingFromFile(resolvedPath);
  }

  return Object.freeze({
    ...base,
    allowedOrigins,
    trustedProxy,
    enabledOwners,
    upstreams,
    timeouts: Object.freeze({
      read: readTimeoutMs,
      command: commandTimeoutMs,
      payment: paymentTimeoutMs
    }),
    accessJwtKeyRing
  });
}

module.exports = {
  APP_DIR,
  SERVICE_NAME,
  DEFAULT_PORT,
  loadConfig
};
