const { AppError } = require('@travel-booking/shared-utils');

const DEFAULT_RATE_POLICIES = Object.freeze({
  login: Object.freeze({ limit: 10, windowMs: 60_000, scope: 'ip' }),
  register: Object.freeze({ limit: 5, windowMs: 60_000, scope: 'ip' }),
  search: Object.freeze({ limit: 60, windowMs: 60_000, scope: 'ip' }),
  protected_read: Object.freeze({ limit: 120, windowMs: 60_000, scope: 'actor' }),
  profile_mutation: Object.freeze({ limit: 30, windowMs: 60_000, scope: 'actor' }),
  booking_create: Object.freeze({ limit: 10, windowMs: 60_000, scope: 'actor' }),
  booking_cancel: Object.freeze({ limit: 10, windowMs: 60_000, scope: 'actor' }),
  payment_init: Object.freeze({ limit: 10, windowMs: 60_000, scope: 'actor' }),
  admin_mutation: Object.freeze({ limit: 30, windowMs: 60_000, scope: 'actor' }),
  scan: Object.freeze({ limit: 60, windowMs: 60_000, scope: 'actor' }),
  webhook: Object.freeze({ limit: 120, windowMs: 60_000, scope: 'ip' }),
  invalid_auth: Object.freeze({ limit: 30, windowMs: 60_000, scope: 'ip' })
});

function normalizeClientIp(req, trustedProxy = false) {
  const remote = trustedProxy && req.ip ? req.ip : (req.socket && req.socket.remoteAddress) || 'unknown';
  return String(remote).replace(/^::ffff:/, '');
}

function createRateLimiter({
  policies = DEFAULT_RATE_POLICIES,
  maxEntries = 10_000,
  now = () => Date.now()
} = {}) {
  const store = new Map();

  function evictExpired(currentTime) {
    for (const [key, entry] of store.entries()) {
      if (entry.resetAt <= currentTime) {
        store.delete(key);
      }
    }
  }

  function consume(bucketName, subjectKey) {
    const policy = policies[bucketName];
    if (!policy) {
      return { allowed: true, retryAfterSeconds: 0 };
    }
    const currentTime = now();
    const compositeKey = `${bucketName}:${subjectKey}`;
    let entry = store.get(compositeKey);

    if (entry && entry.resetAt <= currentTime) {
      store.delete(compositeKey);
      entry = undefined;
    }

    if (!entry) {
      if (store.size >= maxEntries) {
        evictExpired(currentTime);
      }
      if (store.size >= maxEntries) {
        return {
          allowed: false,
          retryAfterSeconds: Math.max(1, Math.ceil(policy.windowMs / 1000))
        };
      }
      entry = { count: 0, resetAt: currentTime + policy.windowMs };
      store.set(compositeKey, entry);
    }

    if (entry.count >= policy.limit) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - currentTime) / 1000))
      };
    }

    entry.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  }

  function enforce(bucketName, subjectKey, res) {
    const result = consume(bucketName, subjectKey);
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSeconds));
      throw new AppError({
        code: 'RATE_LIMITED',
        message: 'Terlalu banyak permintaan. Silakan coba lagi nanti.',
        statusCode: 429,
        retryable: true
      });
    }
  }

  function clear() {
    store.clear();
  }

  return Object.freeze({
    policies,
    consume,
    enforce,
    clear,
    size: () => store.size
  });
}

module.exports = {
  DEFAULT_RATE_POLICIES,
  normalizeClientIp,
  createRateLimiter
};
