const crypto = require('node:crypto');
const argon2 = require('argon2');
const { AppError } = require('@travel-booking/shared-utils');
const usersRepo = require('../repositories/users.repository');

const ARGON2_OPTIONS = Object.freeze({
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
  hashLength: 32
});

function invalidCredentialsError() {
  return new AppError({
    code: 'INVALID_CREDENTIALS',
    message: 'Email atau password tidak valid.',
    statusCode: 401,
    retryable: false
  });
}

function needsRehash(phcHash) {
  const match = /m=(\d+),t=(\d+),p=(\d+)/.exec(String(phcHash || ''));
  if (!match) {
    return true;
  }
  const m = Number(match[1]);
  const t = Number(match[2]);
  return m < ARGON2_OPTIONS.memoryCost || t < ARGON2_OPTIONS.timeCost;
}

function createCredentialsService({
  db,
  maxConcurrency = 4,
  loginAccountLimit = 5,
  loginAccountWindowMs = 60_000,
  maxLimiterEntries = 10_000,
  now = () => Date.now()
}) {
  const hmacSecret = crypto.randomBytes(32);
  const accountBuckets = new Map();
  let activeHashes = 0;
  let peakObservedConcurrency = 0;
  let dummyHashPromise = null;

  function getDummyHash() {
    if (!dummyHashPromise) {
      dummyHashPromise = argon2.hash(crypto.randomBytes(32).toString('base64url'), ARGON2_OPTIONS);
    }
    return dummyHashPromise;
  }

  async function withHashPermit(fn) {
    if (activeHashes >= maxConcurrency) {
      throw new AppError({
        code: 'RATE_LIMITED',
        message: 'Layanan autentikasi sedang sibuk. Silakan coba lagi sebentar.',
        statusCode: 429,
        retryable: true,
        retryAfterSeconds: 1
      });
    }
    activeHashes += 1;
    if (activeHashes > peakObservedConcurrency) {
      peakObservedConcurrency = activeHashes;
    }
    try {
      return await fn();
    } finally {
      activeHashes -= 1;
    }
  }

  function enforceAccountLoginLimit(normalizedEmail) {
    const key = crypto.createHmac('sha256', hmacSecret).update(normalizedEmail).digest('base64url');
    const current = now();
    let entry = accountBuckets.get(key);

    if (entry && entry.resetAt <= current) {
      accountBuckets.delete(key);
      entry = undefined;
    }

    if (!entry) {
      if (accountBuckets.size >= maxLimiterEntries) {
        for (const [k, v] of accountBuckets.entries()) {
          if (v.resetAt <= current) {
            accountBuckets.delete(k);
          }
        }
      }
      if (accountBuckets.size >= maxLimiterEntries) {
        const err = new AppError({
          code: 'RATE_LIMITED',
          message: 'Terlalu banyak percobaan login. Silakan coba lagi nanti.',
          statusCode: 429,
          retryable: true
        });
        err.retryAfterSeconds = Math.max(1, Math.ceil(loginAccountWindowMs / 1000));
        throw err;
      }
      entry = { count: 0, resetAt: current + loginAccountWindowMs };
      accountBuckets.set(key, entry);
    }

    if (entry.count >= loginAccountLimit) {
      const err = new AppError({
        code: 'RATE_LIMITED',
        message: 'Terlalu banyak percobaan login. Silakan coba lagi nanti.',
        statusCode: 429,
        retryable: true
      });
      err.retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - current) / 1000));
      throw err;
    }

    entry.count += 1;
  }

  async function hashPassword(plainPassword) {
    return withHashPermit(() => argon2.hash(plainPassword, ARGON2_OPTIONS));
  }

  async function verifyPassword(storedHash, plainPassword) {
    return withHashPermit(async () => {
      try {
        return await argon2.verify(storedHash, plainPassword);
      } catch (_err) {
        return false;
      }
    });
  }

  async function verifyLoginCredentials({ email, password }) {
    enforceAccountLoginLimit(email);

    const userRow = await db.withConnection((conn) =>
      usersRepo.findWithCredentialsByEmail(conn, email)
    );

    if (!userRow) {
      // Execute dummy Argon2id verify for unknown accounts.
      const dummyHash = await getDummyHash();
      await verifyPassword(dummyHash, password);
      throw invalidCredentialsError();
    }

    const passwordOk = await verifyPassword(userRow.password_hash, password);
    if (!passwordOk || userRow.status !== 'ACTIVE') {
      throw invalidCredentialsError();
    }

    // Re-read current account state after expensive hash verification (fail closed on concurrent change).
    const freshRow = await db.withConnection((conn) =>
      usersRepo.findWithCredentialsById(conn, userRow.id)
    );
    if (!freshRow || freshRow.status !== 'ACTIVE' || freshRow.password_hash !== userRow.password_hash) {
      throw invalidCredentialsError();
    }

    // Conditional rehash when stored PHC cost is lower than approved baseline.
    if (needsRehash(freshRow.password_hash)) {
      try {
        const upgradedHash = await hashPassword(password);
        await db.withConnection(async (conn) => {
          const nowUtc = await usersRepo.getDbUtcNow(conn);
          await usersRepo.updatePasswordHashConditional(conn, {
            id: freshRow.id,
            oldHash: freshRow.password_hash,
            newHash: upgradedHash,
            nowUtc
          });
        });
      } catch (_err) {
        // Rehash is best-effort after successful verified login; never fail valid login on rehash contention.
      }
    }

    return usersRepo.toSafeUserDto(freshRow);
  }

  function clearLimiter() {
    accountBuckets.clear();
  }

  return Object.freeze({
    ARGON2_OPTIONS,
    init: async () => {
      await getDummyHash();
    },
    hashPassword,
    verifyPassword,
    verifyLoginCredentials,
    clearLimiter,
    getPeakConcurrency: () => peakObservedConcurrency
  });
}

module.exports = {
  ARGON2_OPTIONS,
  needsRehash,
  createCredentialsService
};
