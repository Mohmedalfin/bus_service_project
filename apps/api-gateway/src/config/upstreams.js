const { ConfigError } = require('@travel-booking/shared-utils');

const UPSTREAM_OWNERS = Object.freeze([
  Object.freeze({ owner: 'auth-service', envKey: 'AUTH_SERVICE_URL', defaultOrigin: 'http://127.0.0.1:3001' }),
  Object.freeze({ owner: 'user-service', envKey: 'USER_SERVICE_URL', defaultOrigin: 'http://127.0.0.1:3002' }),
  Object.freeze({ owner: 'transport-service', envKey: 'TRANSPORT_SERVICE_URL', defaultOrigin: 'http://127.0.0.1:3003' }),
  Object.freeze({ owner: 'booking-service', envKey: 'BOOKING_SERVICE_URL', defaultOrigin: 'http://127.0.0.1:3004' }),
  Object.freeze({ owner: 'payment-service', envKey: 'PAYMENT_SERVICE_URL', defaultOrigin: 'http://127.0.0.1:3005' }),
  Object.freeze({ owner: 'ticket-service', envKey: 'TICKET_SERVICE_URL', defaultOrigin: 'http://127.0.0.1:3006' }),
  Object.freeze({ owner: 'ticket-validation-service', envKey: 'TICKET_VALIDATION_SERVICE_URL', defaultOrigin: 'http://127.0.0.1:3007' }),
  Object.freeze({ owner: 'aggregation-service', envKey: 'AGGREGATION_SERVICE_URL', defaultOrigin: 'http://127.0.0.1:3008' })
]);

const VALID_OWNER_SET = new Set(UPSTREAM_OWNERS.map((u) => u.owner));
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

function validateOriginUrl(raw, envKey, nodeEnv) {
  const value = String(raw || '').trim();
  let parsed;
  try {
    parsed = new URL(value);
  } catch (_err) {
    throw new ConfigError(envKey, 'must be a valid origin URL');
  }
  if (parsed.pathname !== '/' || parsed.search !== '' || parsed.hash !== '' || parsed.username !== '' || parsed.password !== '') {
    throw new ConfigError(envKey, 'must be an origin only (no path, query, fragment, or userinfo)');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ConfigError(envKey, 'must use http or https protocol');
  }
  if ((nodeEnv === 'development' || nodeEnv === 'test') && parsed.protocol === 'http:' && !LOOPBACK_HOSTS.has(parsed.hostname)) {
    throw new ConfigError(envKey, 'http upstream origin must be loopback in local baseline');
  }
  return parsed.origin;
}

function loadUpstreamOrigins(mergedEnv, nodeEnv) {
  const origins = Object.create(null);
  for (const spec of UPSTREAM_OWNERS) {
    const raw = mergedEnv[spec.envKey] || spec.defaultOrigin;
    origins[spec.owner] = validateOriginUrl(raw, spec.envKey, nodeEnv);
  }
  return Object.freeze(origins);
}

function parseEnabledOwners(raw) {
  if (!raw || String(raw).trim() === '') {
    return Object.freeze(new Set());
  }
  const items = String(raw)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const enabled = new Set();
  for (const owner of items) {
    if (!VALID_OWNER_SET.has(owner)) {
      throw new ConfigError('GATEWAY_ENABLED_OWNERS', `contains unknown owner: ${owner}`);
    }
    enabled.add(owner);
  }
  return Object.freeze(enabled);
}

module.exports = {
  UPSTREAM_OWNERS,
  VALID_OWNER_SET,
  validateOriginUrl,
  loadUpstreamOrigins,
  parseEnabledOwners
};
