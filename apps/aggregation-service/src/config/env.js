const path = require('node:path');
const fs = require('node:fs');
const dotenv = require('dotenv');
const { loadAppConfig, ConfigError, parseStrictInt, parseLoopbackHost, validateRsaPrivateKeyPem,
  loadRsaPrivateKeyFromFile, loadPublicKeyRingFromFile } = require('@travel-booking/shared-utils');

const APP_DIR = path.resolve(__dirname, '../..');
const SERVICE_NAME = 'aggregation-service';
const DEFAULT_PORT = 3008;

function loadConfig(options = {}) {
  const envInput = options.env || process.env;
  const envPath = path.join(APP_DIR, '.env');
  const values = { ...(options.loadEnvFile !== false && fs.existsSync(envPath) ? dotenv.parse(fs.readFileSync(envPath)) : {}), ...envInput };
  const base = loadAppConfig({
    serviceName: SERVICE_NAME,
    appDir: APP_DIR,
    defaultPort: DEFAULT_PORT,
    ...options
  });
  const origins = {};
  for (const [owner, port] of Object.entries({ user: 3002, transport: 3003, booking: 3004, payment: 3005, ticket: 3006 })) {
    const field = `${owner.toUpperCase()}_SERVICE_URL`;
    let url;
    try { url = new URL(values[field] || `http://127.0.0.1:${port}`); } catch (_err) { throw new ConfigError(field, 'invalid fixed origin'); }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
      throw new ConfigError(field, 'must be a fixed loopback origin');
    }
    parseLoopbackHost(url.hostname.replace(/^\[|\]$/g, ''), field);
    origins[owner] = url.origin;
  }
  for (const field of ['DB_NAME', 'DB_USER', 'DB_PASSWORD', 'MIDTRANS_SERVER_KEY', 'MIDTRANS_SIGNATURE_SECRET_KEY', 'ACCESS_JWT_PRIVATE_KEY_FILE']) {
    if (values[field]) { throw new ConfigError(field, 'not permitted in Aggregation Service'); }
  }
  const resolveFile = (file) => path.resolve(APP_DIR, file);
  const accessJwtKeyRing = options.accessJwtKeyRing || (values.ACCESS_JWT_PUBLIC_KEYS_FILE
    ? loadPublicKeyRingFromFile(resolveFile(values.ACCESS_JWT_PUBLIC_KEYS_FILE)) : null);
  let serviceSigningKey = options.serviceSigningKey || null;
  if (!serviceSigningKey && (values.SERVICE_SIGNING_KEY_FILE || values.SERVICE_SIGNING_KID)) {
    if (!values.SERVICE_SIGNING_KEY_FILE || !values.SERVICE_SIGNING_KID) { throw new ConfigError('SERVICE_SIGNING_KEY_FILE', 'signing file and kid must both be configured'); }
    serviceSigningKey = { kid: values.SERVICE_SIGNING_KID, privateKeyPem: loadRsaPrivateKeyFromFile(resolveFile(values.SERVICE_SIGNING_KEY_FILE), 'SERVICE_SIGNING_KEY_FILE') };
  }
  if (serviceSigningKey) {
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(serviceSigningKey.kid)) { throw new ConfigError('SERVICE_SIGNING_KID', 'invalid kid'); }
    serviceSigningKey = Object.freeze({ kid: serviceSigningKey.kid, privateKeyPem: validateRsaPrivateKeyPem(serviceSigningKey.privateKeyPem, 'SERVICE_SIGNING_KEY_FILE') });
  }
  return Object.freeze({ ...base, origins: Object.freeze(origins), accessJwtKeyRing, serviceSigningKey,
    internalHttpTimeoutMs: parseStrictInt(values.INTERNAL_HTTP_TIMEOUT_MS ?? 3000, 'INTERNAL_HTTP_TIMEOUT_MS', { min: 100, max: 3000 }),
    aggregationBudgetMs: parseStrictInt(values.AGGREGATION_BUDGET_MS ?? 5000, 'AGGREGATION_BUDGET_MS', { min: 100, max: 5000 }),
    serviceAssertionTtlSeconds: parseStrictInt(values.SERVICE_ASSERTION_TTL_SECONDS ?? 60, 'SERVICE_ASSERTION_TTL_SECONDS', { min: 1, max: 60 }) });
}

module.exports = {
  APP_DIR,
  SERVICE_NAME,
  DEFAULT_PORT,
  loadConfig
};
