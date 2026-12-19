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
  loadPublicKeyRingFromFile
} = require('@travel-booking/shared-utils');

const APP_DIR = path.resolve(__dirname, '../..');
const SERVICE_NAME = 'ticket-validation-service';
const DEFAULT_PORT = 3007;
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
  parseLoopbackHost(parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase(), fieldName);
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

  const userServiceUrl = parseFixedLoopbackOrigin(merged.USER_SERVICE_URL ?? 'http://127.0.0.1:3002', 'USER_SERVICE_URL');
  const transportServiceUrl = parseFixedLoopbackOrigin(merged.TRANSPORT_SERVICE_URL ?? 'http://127.0.0.1:3003', 'TRANSPORT_SERVICE_URL');
  const ticketServiceUrl = parseFixedLoopbackOrigin(merged.TICKET_SERVICE_URL ?? 'http://127.0.0.1:3006', 'TICKET_SERVICE_URL');
  const internalHttpTimeoutMs = parseStrictInt(merged.INTERNAL_HTTP_TIMEOUT_MS ?? 3000, 'INTERNAL_HTTP_TIMEOUT_MS', { min: 100, max: 30000 });
  const serviceAssertionTtlSeconds = parseStrictInt(merged.SERVICE_ASSERTION_TTL_SECONDS ?? 60, 'SERVICE_ASSERTION_TTL_SECONDS', { min: 1, max: 60 });

  const publicKeysFile = merged.ACCESS_JWT_PUBLIC_KEYS_FILE ? String(merged.ACCESS_JWT_PUBLIC_KEYS_FILE).trim() : '';
  let accessJwtKeyRing = options.accessJwtKeyRing || null;
  if (!accessJwtKeyRing && publicKeysFile) {
    const resolved = path.isAbsolute(publicKeysFile) ? publicKeysFile : path.resolve(APP_DIR, publicKeysFile);
    accessJwtKeyRing = loadPublicKeyRingFromFile(resolved);
  }

  const serviceSigningKey = loadSigningKey({
    injected: options.serviceSigningKey,
    fileEnv: merged.SERVICE_SIGNING_KEY_FILE,
    kidEnv: merged.SERVICE_SIGNING_KID,
    fileField: 'SERVICE_SIGNING_KEY_FILE',
    kidField: 'SERVICE_SIGNING_KID',
    appDir: APP_DIR
  });

  return Object.freeze({
    ...base,
    userServiceUrl,
    transportServiceUrl,
    ticketServiceUrl,
    internalHttpTimeoutMs,
    serviceAssertionTtlSeconds,
    accessJwtKeyRing,
    serviceSigningKey
  });
}

module.exports = {
  APP_DIR,
  SERVICE_NAME,
  DEFAULT_PORT,
  loadConfig
};
