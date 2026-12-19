const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const { AppError } = require('../errors');
const { UUID_V4_REGEX } = require('./access-jwt');

const SERVICE_JWS_TYP = 'svc+jwt';
const MAX_SERVICE_ASSERTION_TTL_SECONDS = 60;
const DEFAULT_CLOCK_TOLERANCE_SECONDS = 5;
const FORBIDDEN_HEADER_KEYS = Object.freeze(['jku', 'x5u', 'jwk', 'x5c', 'crit']);

function hashRawBytesBase64Url(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input || '', 'utf8');
  return crypto.createHash('sha256').update(buf).digest('base64url');
}

function timingSafeEqualString(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function invalidServiceError() {
  return new AppError({
    code: 'INVALID_SERVICE_IDENTITY',
    message: 'Identitas layanan internal tidak valid.',
    statusCode: 401,
    retryable: false
  });
}

function callerNotAllowedError() {
  return new AppError({
    code: 'CALLER_NOT_ALLOWED',
    message: 'Layanan pemanggil tidak diizinkan mengakses operasi ini.',
    statusCode: 403,
    retryable: false
  });
}

function signServiceAssertion({
  caller,
  audience,
  scope,
  method,
  target,
  rawBody = Buffer.alloc(0),
  actorAssertion = null,
  privateKeyPem,
  kid,
  ttlSeconds = MAX_SERVICE_ASSERTION_TTL_SECONDS,
  nowSeconds = Math.floor(Date.now() / 1000),
  jti = crypto.randomUUID()
}) {
  if (!Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > MAX_SERVICE_ASSERTION_TTL_SECONDS) {
    throw new Error(`Service assertion TTL must be between 1 and ${MAX_SERVICE_ASSERTION_TTL_SECONDS} seconds`);
  }
  const bh = hashRawBytesBase64Url(rawBody);
  const ah = actorAssertion ? hashRawBytesBase64Url(actorAssertion) : null;

  return jwt.sign(
    {
      iss: caller,
      sub: caller,
      aud: audience,
      scope,
      htm: String(method).toUpperCase(),
      htu: target,
      bh,
      ah,
      iat: nowSeconds,
      nbf: nowSeconds,
      exp: nowSeconds + ttlSeconds,
      jti
    },
    privateKeyPem,
    {
      algorithm: 'RS256',
      keyid: kid,
      header: { typ: SERVICE_JWS_TYP }
    }
  );
}

function verifyServiceAssertion(token, {
  trustRegistry,
  expectedAudience,
  expectedScope,
  method,
  target,
  rawBody = Buffer.alloc(0),
  actorAssertion = null,
  nowSeconds = Math.floor(Date.now() / 1000),
  clockToleranceSeconds = DEFAULT_CLOCK_TOLERANCE_SECONDS
} = {}) {
  if (typeof token !== 'string' || Buffer.byteLength(token, 'utf8') > 4096) {
    throw invalidServiceError();
  }
  const segments = token.split('.');
  if (segments.length !== 3 || segments.some((s) => s.length === 0)) {
    throw invalidServiceError();
  }

  let header;
  let unverifiedPayload;
  try {
    header = JSON.parse(Buffer.from(segments[0], 'base64url').toString('utf8'));
    unverifiedPayload = JSON.parse(Buffer.from(segments[1], 'base64url').toString('utf8'));
  } catch (_err) {
    throw invalidServiceError();
  }

  if (!header || typeof header !== 'object' || !unverifiedPayload || typeof unverifiedPayload !== 'object') {
    throw invalidServiceError();
  }
  for (const forbidden of FORBIDDEN_HEADER_KEYS) {
    if (Object.prototype.hasOwnProperty.call(header, forbidden)) {
      throw invalidServiceError();
    }
  }
  if (header.alg !== 'RS256' || header.typ !== SERVICE_JWS_TYP || typeof header.kid !== 'string') {
    throw invalidServiceError();
  }

  const callerEntry = trustRegistry && typeof trustRegistry.getCaller === 'function'
    ? trustRegistry.getCaller(unverifiedPayload.iss)
    : null;
  if (!callerEntry) {
    throw invalidServiceError();
  }

  const publicKeyPem = callerEntry.keyRing.getKey(header.kid);
  if (!publicKeyPem) {
    throw invalidServiceError();
  }

  let payload;
  try {
    const verified = jwt.verify(token, publicKeyPem, {
      algorithms: ['RS256'],
      audience: expectedAudience,
      clockTolerance: clockToleranceSeconds,
      clockTimestamp: nowSeconds,
      complete: true
    });
    payload = verified.payload;
  } catch (_err) {
    throw invalidServiceError();
  }

  if (
    payload.iss !== unverifiedPayload.iss ||
    payload.sub !== payload.iss ||
    payload.aud !== expectedAudience ||
    typeof payload.jti !== 'string' || !UUID_V4_REGEX.test(payload.jti) ||
    !Number.isInteger(payload.iat) ||
    !Number.isInteger(payload.nbf) ||
    !Number.isInteger(payload.exp) ||
    payload.iat > nowSeconds + clockToleranceSeconds ||
    payload.nbf < payload.iat ||
    payload.exp <= payload.nbf ||
    payload.exp - payload.iat > MAX_SERVICE_ASSERTION_TTL_SECONDS
  ) {
    throw invalidServiceError();
  }

  // Request binding checks (method, target, body hash, actor hash)
  const expectedBh = hashRawBytesBase64Url(rawBody);
  const expectedAh = actorAssertion ? hashRawBytesBase64Url(actorAssertion) : null;

  if (payload.htm !== String(method).toUpperCase() || payload.htu !== target) {
    throw invalidServiceError();
  }
  if (!timingSafeEqualString(payload.bh, expectedBh)) {
    throw invalidServiceError();
  }
  if (expectedAh === null) {
    if (payload.ah !== null) {
      throw invalidServiceError();
    }
  } else if (!timingSafeEqualString(payload.ah, expectedAh)) {
    throw invalidServiceError();
  }

  // Scope & receiver-side caller allowlist check
  if (payload.scope !== expectedScope || !callerEntry.scopes.has(expectedScope)) {
    throw callerNotAllowedError();
  }

  return Object.freeze({
    caller: payload.iss,
    scope: payload.scope,
    jti: payload.jti,
    iat: payload.iat,
    exp: payload.exp
  });
}

module.exports = {
  SERVICE_JWS_TYP,
  MAX_SERVICE_ASSERTION_TTL_SECONDS,
  hashRawBytesBase64Url,
  timingSafeEqualString,
  signServiceAssertion,
  verifyServiceAssertion
};
