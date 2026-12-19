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
const { loadCheckoutKeyRingFromFile } = require('../security/checkout-crypto');

const APP_DIR = path.resolve(__dirname, '../..');
const SERVICE_NAME = 'payment-service';
const DEFAULT_PORT = 3005;
const KID_REGEX = /^[A-Za-z0-9._-]{1,64}$/;
const DEFAULT_MIDTRANS_SNAP_ORIGIN = 'https://app.sandbox.midtrans.com';
const DEFAULT_MIDTRANS_API_ORIGIN = 'https://api.sandbox.midtrans.com';
const ALLOWED_MIDTRANS_SANDBOX_HOSTS = new Set([
  'app.sandbox.midtrans.com',
  'api.sandbox.midtrans.com',
  '127.0.0.1',
  'localhost'
]);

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

function parseMidtransOrigin(raw, fieldName, nodeEnv) {
  const value = String(raw || '').trim();
  let parsed;
  try {
    parsed = new URL(value);
  } catch (_err) {
    throw new ConfigError(fieldName, 'must be a valid origin');
  }
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_MIDTRANS_SANDBOX_HOSTS.has(host)) {
    throw new ConfigError(fieldName, 'only Midtrans Sandbox host is permitted (production forbidden)');
  }
  if ((host === '127.0.0.1' || host === 'localhost') && nodeEnv !== 'test') {
    throw new ConfigError(fieldName, 'loopback Midtrans origin is allowed only in test environment');
  }
  if (host.endsWith('.midtrans.com') && parsed.protocol !== 'https:') {
    throw new ConfigError(fieldName, 'Midtrans Sandbox origin must use https');
  }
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

function parseEnabledPayments(raw) {
  if (!raw || String(raw).trim() === '') {
    return Object.freeze([]);
  }
  const items = String(raw)
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  for (const item of items) {
    if (!/^[a-z0-9_]{2,32}$/.test(item)) {
      throw new ConfigError('MIDTRANS_ENABLED_PAYMENTS', `invalid payment method identifier: ${item}`);
    }
  }
  return Object.freeze([...new Set(items)]);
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

  const midtransEnv = String(merged.MIDTRANS_ENV ?? 'sandbox').trim().toLowerCase();
  if (midtransEnv !== 'sandbox') {
    throw new ConfigError('MIDTRANS_ENV', 'only sandbox environment is permitted; production is forbidden');
  }

  const userServiceUrl = parseFixedLoopbackOrigin(merged.USER_SERVICE_URL ?? 'http://127.0.0.1:3002', 'USER_SERVICE_URL');
  const bookingServiceUrl = parseFixedLoopbackOrigin(merged.BOOKING_SERVICE_URL ?? 'http://127.0.0.1:3004', 'BOOKING_SERVICE_URL');
  const midtransSnapOrigin = parseMidtransOrigin(merged.MIDTRANS_SNAP_ORIGIN ?? DEFAULT_MIDTRANS_SNAP_ORIGIN, 'MIDTRANS_SNAP_ORIGIN', base.nodeEnv);
  const midtransApiOrigin = parseMidtransOrigin(merged.MIDTRANS_API_ORIGIN ?? DEFAULT_MIDTRANS_API_ORIGIN, 'MIDTRANS_API_ORIGIN', base.nodeEnv);
  const midtransNotificationUrl = String(merged.MIDTRANS_NOTIFICATION_URL || '').trim();
  if (midtransNotificationUrl) {
    let url;
    try {
      url = new URL(midtransNotificationUrl);
    } catch (_err) {
      throw new ConfigError('MIDTRANS_NOTIFICATION_URL', 'must be a public HTTPS webhook URL');
    }
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash
      || url.port || !url.hostname.includes('.') || /^[\d.]+$/.test(url.hostname)
      || url.hostname.endsWith('.localhost') || url.pathname !== '/api/v1/webhooks/midtrans') {
      throw new ConfigError('MIDTRANS_NOTIFICATION_URL', 'must be a public HTTPS URL for /api/v1/webhooks/midtrans');
    }
  }

  const internalHttpTimeoutMs = parseStrictInt(merged.INTERNAL_HTTP_TIMEOUT_MS ?? 3000, 'INTERNAL_HTTP_TIMEOUT_MS', { min: 100, max: 30000 });
  const providerHttpTimeoutMs = parseStrictInt(merged.PROVIDER_HTTP_TIMEOUT_MS ?? 10000, 'PROVIDER_HTTP_TIMEOUT_MS', { min: 100, max: 30000 });
  const serviceAssertionTtlSeconds = parseStrictInt(merged.SERVICE_ASSERTION_TTL_SECONDS ?? 60, 'SERVICE_ASSERTION_TTL_SECONDS', { min: 1, max: 60 });
  const recoveryDeadlineScanMs = parseStrictInt(merged.RECOVERY_DEADLINE_SCAN_MS ?? 30000, 'RECOVERY_DEADLINE_SCAN_MS', { min: 100, max: 300000 });
  const recoveryPollMs = parseStrictInt(merged.RECOVERY_POLL_MS ?? 2000, 'RECOVERY_POLL_MS', { min: 100, max: 60000 });
  const recoveryBatchSize = parseStrictInt(merged.RECOVERY_BATCH_SIZE ?? 10, 'RECOVERY_BATCH_SIZE', { min: 1, max: 200 });
  const recoveryLeaseSeconds = parseStrictInt(merged.RECOVERY_LEASE_SECONDS ?? 60, 'RECOVERY_LEASE_SECONDS', { min: 5, max: 600 });
  const recoveryMaxAutoAttempts = parseStrictInt(merged.RECOVERY_MAX_AUTO_ATTEMPTS ?? 8, 'RECOVERY_MAX_AUTO_ATTEMPTS', { min: 1, max: 50 });
  const recoveryBackoffBaseMs = parseStrictInt(merged.RECOVERY_BACKOFF_BASE_MS ?? 1000, 'RECOVERY_BACKOFF_BASE_MS', { min: 50, max: 60000 });
  const recoveryBackoffMaxMs = parseStrictInt(merged.RECOVERY_BACKOFF_MAX_MS ?? 60000, 'RECOVERY_BACKOFF_MAX_MS', { min: 100, max: 300000 });
  const internalRateLimit = parseStrictInt(merged.INTERNAL_RATE_LIMIT ?? 240, 'INTERNAL_RATE_LIMIT', { min: 1, max: 10000 });

  const midtransMerchantId = String(merged.MIDTRANS_MERCHANT_ID ?? '').trim();
  const midtransServerKey = String(merged.MIDTRANS_SERVER_KEY ?? '').trim();
  const midtransSignatureSecretKey = String(merged.MIDTRANS_SIGNATURE_SECRET_KEY ?? '').trim();
  const midtransEnabledPayments = parseEnabledPayments(merged.MIDTRANS_ENABLED_PAYMENTS);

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

  let checkoutKeyRing = options.checkoutKeyRing || null;
  const checkoutKeysFile = merged.CHECKOUT_ENCRYPTION_KEYS_FILE ? String(merged.CHECKOUT_ENCRYPTION_KEYS_FILE).trim() : '';
  const checkoutActiveKid = merged.CHECKOUT_ACTIVE_KEY_ID ? String(merged.CHECKOUT_ACTIVE_KEY_ID).trim() : '';
  if (!checkoutKeyRing && (checkoutKeysFile || checkoutActiveKid)) {
    if (!checkoutKeysFile || !checkoutActiveKid) {
      throw new ConfigError('CHECKOUT_ENCRYPTION_KEYS_FILE', 'CHECKOUT_ENCRYPTION_KEYS_FILE and CHECKOUT_ACTIVE_KEY_ID must both be set');
    }
    const resolved = path.isAbsolute(checkoutKeysFile) ? checkoutKeysFile : path.resolve(APP_DIR, checkoutKeysFile);
    checkoutKeyRing = loadCheckoutKeyRingFromFile(resolved, checkoutActiveKid);
  }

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
    midtransEnv,
    midtransSnapOrigin,
    midtransApiOrigin,
    midtransNotificationUrl,
    midtransMerchantId,
    midtransServerKey,
    midtransSignatureSecretKey,
    midtransEnabledPayments,
    userServiceUrl,
    bookingServiceUrl,
    internalHttpTimeoutMs,
    providerHttpTimeoutMs,
    serviceAssertionTtlSeconds,
    recoveryDeadlineScanMs,
    recoveryPollMs,
    recoveryBatchSize,
    recoveryLeaseSeconds,
    recoveryMaxAutoAttempts,
    recoveryBackoffBaseMs,
    recoveryBackoffMaxMs,
    internalRateLimit,
    accessJwtKeyRing,
    serviceTrustRegistry,
    serviceSigningKey,
    checkoutKeyRing,
    dbConfig
  });
}

module.exports = {
  APP_DIR,
  SERVICE_NAME,
  DEFAULT_PORT,
  loadConfig
};
