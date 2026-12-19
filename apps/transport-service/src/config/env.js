const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');
const {
  ConfigError,
  loadAppConfig,
  parseStrictInt,
  parseLoopbackHost,
  validateRsaPrivateKeyPem,
  loadRsaPrivateKeyFromFile,
  loadPublicKeyRingFromFile,
  loadServiceTrustRegistryFromFile
} = require('@travel-booking/shared-utils');
const { loadOwnerDbConfig } = require('./db');

const APP_DIR = path.resolve(__dirname, '../..');
const SERVICE_NAME = 'transport-service';
const DEFAULT_PORT = 3003;
const KID_REGEX = /^[A-Za-z0-9._-]{1,64}$/;

function readLocalEnv(appDir) {
  const envPath = path.join(appDir, '.env');
  if (!fs.existsSync(envPath)) {
    return {};
  }
  return dotenv.parse(fs.readFileSync(envPath, 'utf8'));
}

function parseFixedLoopbackOrigin(raw, fieldName) {
  const value = String(raw || '').trim();
  let parsed;
  try {
    parsed = new URL(value);
  } catch (_err) {
    throw new ConfigError(fieldName, 'must be a valid http or https origin');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ConfigError(fieldName, 'protocol must be http or https');
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash || (parsed.pathname && parsed.pathname !== '/')) {
    throw new ConfigError(fieldName, 'must be a fixed origin without credentials, path, query, or fragment');
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  parseLoopbackHost(host, fieldName);
  return parsed.origin;
}

function loadSigningKey({ injected, fileEnv, kidEnv, fileField, kidField, appDir }) {
  if (injected) {
    if (!injected.kid || !KID_REGEX.test(injected.kid)) {
      throw new ConfigError(kidField, 'invalid key identifier format');
    }
    return Object.freeze({
      kid: injected.kid,
      privateKeyPem: validateRsaPrivateKeyPem(injected.privateKeyPem, kidField)
    });
  }

  const fileVal = fileEnv ? String(fileEnv).trim() : '';
  const kidVal = kidEnv ? String(kidEnv).trim() : '';
  if (!fileVal && !kidVal) {
    return null;
  }
  if (!fileVal || !kidVal) {
    throw new ConfigError(fileField, `${fileField} and ${kidField} must both be configured`);
  }
  if (!KID_REGEX.test(kidVal)) {
    throw new ConfigError(kidField, 'invalid key identifier format');
  }
  const resolved = path.isAbsolute(fileVal) ? fileVal : path.resolve(appDir, fileVal);
  try {
    return Object.freeze({
      kid: kidVal,
      privateKeyPem: loadRsaPrivateKeyFromFile(resolved, kidField)
    });
  } catch (err) {
    throw new ConfigError(fileField, err.message);
  }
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

  const userServiceUrl = parseFixedLoopbackOrigin(
    merged.USER_SERVICE_URL ?? 'http://127.0.0.1:3002',
    'USER_SERVICE_URL'
  );
  const internalHttpTimeoutMs = parseStrictInt(
    merged.INTERNAL_HTTP_TIMEOUT_MS ?? 3000,
    'INTERNAL_HTTP_TIMEOUT_MS',
    { min: 100, max: 30000 }
  );
  const serviceAssertionTtlSeconds = parseStrictInt(
    merged.SERVICE_ASSERTION_TTL_SECONDS ?? 60,
    'SERVICE_ASSERTION_TTL_SECONDS',
    { min: 1, max: 60 }
  );
  const bookingMaxSeats = parseStrictInt(
    merged.BOOKING_MAX_SEATS ?? 4,
    'BOOKING_MAX_SEATS',
    { min: 1, max: 20 }
  );
  const holdTtlSeconds = parseStrictInt(
    merged.HOLD_TTL_SECONDS ?? 900,
    'HOLD_TTL_SECONDS',
    { min: 60, max: 7200 }
  );
  const bookingCutoffSeconds = parseStrictInt(
    merged.BOOKING_CUTOFF_SECONDS ?? 900,
    'BOOKING_CUTOFF_SECONDS',
    { min: 60, max: 86400 }
  );
  const checkinWindowSeconds = parseStrictInt(
    merged.CHECKIN_WINDOW_SECONDS ?? 3600,
    'CHECKIN_WINDOW_SECONDS',
    { min: 60, max: 86400 }
  );
  const lifecycleScanMs = parseStrictInt(
    merged.TRANSPORT_LIFECYCLE_SCAN_MS ?? 30000,
    'TRANSPORT_LIFECYCLE_SCAN_MS',
    { min: 100, max: 300000 }
  );
  const lifecycleBatchSize = parseStrictInt(
    merged.TRANSPORT_LIFECYCLE_BATCH_SIZE ?? 100,
    'TRANSPORT_LIFECYCLE_BATCH_SIZE',
    { min: 1, max: 1000 }
  );
  const internalRateLimit = parseStrictInt(
    merged.INTERNAL_RATE_LIMIT ?? 240,
    'INTERNAL_RATE_LIMIT',
    { min: 1, max: 10000 }
  );

  if (holdTtlSeconds > bookingCutoffSeconds) {
    throw new ConfigError('HOLD_TTL_SECONDS', 'must not exceed BOOKING_CUTOFF_SECONDS');
  }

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

  const serviceSigningKey = loadSigningKey({
    injected: options.serviceSigningKey,
    fileEnv: merged.SERVICE_SIGNING_KEY_FILE,
    kidEnv: merged.SERVICE_SIGNING_KID,
    fileField: 'SERVICE_SIGNING_KEY_FILE',
    kidField: 'SERVICE_SIGNING_KID',
    appDir: APP_DIR
  });

  let dbConfig = options.dbConfig || null;
  const hasAnyDbVar = Boolean(
    (merged.DB_NAME && String(merged.DB_NAME).trim()) ||
    (merged.DB_USER && String(merged.DB_USER).trim()) ||
    (merged.DB_PASSWORD && String(merged.DB_PASSWORD).trim())
  );
  if (!dbConfig && hasAnyDbVar) {
    const envMode = base.nodeEnv === 'test' ? 'test' : 'dev';
    dbConfig = loadOwnerDbConfig({
      envMode,
      env: envInput,
      loadEnvFile,
      allowRoot: false
    });
  }

  return Object.freeze({
    ...base,
    userServiceUrl,
    internalHttpTimeoutMs,
    serviceAssertionTtlSeconds,
    bookingMaxSeats,
    holdTtlSeconds,
    bookingCutoffSeconds,
    checkinWindowSeconds,
    lifecycleScanMs,
    lifecycleBatchSize,
    internalRateLimit,
    accessJwtKeyRing,
    serviceTrustRegistry,
    serviceSigningKey,
    dbConfig
  });
}

module.exports = {
  APP_DIR,
  SERVICE_NAME,
  DEFAULT_PORT,
  loadConfig
};
