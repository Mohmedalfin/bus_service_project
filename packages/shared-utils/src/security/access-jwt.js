const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const { AppError } = require('../errors');

const ACCESS_JWT_ISSUER = 'travel-booking-auth';
const ACCESS_JWT_AUDIENCE = 'travel-booking-api';
const ACCESS_JWT_TYP = 'at+jwt';
const ACCESS_JWT_TTL_SECONDS = 8 * 60 * 60; // masa berlaku bawaan sekaligus batas atas (DEC-040)
const MAX_BEARER_BYTES = 4096;
const DEFAULT_CLOCK_TOLERANCE_SECONDS = 5;
const ALLOWED_ROLES = Object.freeze(['CUSTOMER', 'ADMIN', 'OPERATOR']);
const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const FORBIDDEN_HEADER_KEYS = Object.freeze(['jku', 'x5u', 'jwk', 'x5c', 'crit']);

function invalidTokenError() {
  return new AppError({
    code: 'INVALID_TOKEN',
    message: 'Token autentikasi tidak valid atau telah kedaluwarsa.',
    statusCode: 401,
    retryable: false
  });
}

function parseUnverifiedHeader(token) {
  if (typeof token !== 'string' || Buffer.byteLength(token, 'utf8') > MAX_BEARER_BYTES) {
    throw invalidTokenError();
  }
  const segments = token.split('.');
  if (segments.length !== 3 || segments.some((s) => s.length === 0)) {
    throw invalidTokenError();
  }
  let header;
  try {
    header = JSON.parse(Buffer.from(segments[0], 'base64url').toString('utf8'));
  } catch (_err) {
    throw invalidTokenError();
  }
  if (!header || typeof header !== 'object' || Array.isArray(header)) {
    throw invalidTokenError();
  }
  for (const forbidden of FORBIDDEN_HEADER_KEYS) {
    if (Object.prototype.hasOwnProperty.call(header, forbidden)) {
      throw invalidTokenError();
    }
  }
  if (header.alg !== 'RS256' || header.typ !== ACCESS_JWT_TYP || typeof header.kid !== 'string') {
    throw invalidTokenError();
  }
  return header;
}

function verifyAccessJwt(token, {
  keyRing,
  nowSeconds = Math.floor(Date.now() / 1000),
  clockToleranceSeconds = DEFAULT_CLOCK_TOLERANCE_SECONDS,
  maxTtlSeconds = ACCESS_JWT_TTL_SECONDS
} = {}) {
  if (!keyRing || typeof keyRing.getKey !== 'function') {
    throw new AppError({
      code: 'UPSTREAM_UNAVAILABLE',
      message: 'Layanan verifikasi token belum siap.',
      statusCode: 503,
      retryable: false
    });
  }

  const header = parseUnverifiedHeader(token);
  const publicKeyPem = keyRing.getKey(header.kid);
  if (!publicKeyPem) {
    throw invalidTokenError();
  }

  let payload;
  try {
    const verified = jwt.verify(token, publicKeyPem, {
      algorithms: ['RS256'],
      issuer: ACCESS_JWT_ISSUER,
      audience: ACCESS_JWT_AUDIENCE,
      clockTolerance: clockToleranceSeconds,
      clockTimestamp: nowSeconds,
      complete: true
    });
    payload = verified.payload;
  } catch (_err) {
    throw invalidTokenError();
  }

  if (!payload || typeof payload !== 'object') {
    throw invalidTokenError();
  }

  if (
    typeof payload.sub !== 'string' || !UUID_V4_REGEX.test(payload.sub) ||
    typeof payload.jti !== 'string' || !UUID_V4_REGEX.test(payload.jti) ||
    typeof payload.role !== 'string' || !ALLOWED_ROLES.includes(payload.role) ||
    payload.aud !== ACCESS_JWT_AUDIENCE
  ) {
    throw invalidTokenError();
  }

  if (
    !Number.isInteger(payload.iat) ||
    !Number.isInteger(payload.nbf) ||
    !Number.isInteger(payload.exp)
  ) {
    throw invalidTokenError();
  }

  if (payload.iat > nowSeconds + clockToleranceSeconds) {
    throw invalidTokenError();
  }
  if (payload.nbf < payload.iat || payload.exp <= payload.nbf) {
    throw invalidTokenError();
  }
  if (payload.exp - payload.iat > maxTtlSeconds) {
    throw invalidTokenError();
  }

  return Object.freeze({
    sub: payload.sub,
    role: payload.role,
    jti: payload.jti,
    iat: payload.iat,
    nbf: payload.nbf,
    exp: payload.exp,
    kid: header.kid
  });
}

// Exported strictly for Auth Service (Phase 03) and isolated test harnesses; never loaded by API Gateway.
function signAccessJwt({
  sub,
  role,
  privateKeyPem,
  kid,
  ttlSeconds = ACCESS_JWT_TTL_SECONDS,
  nowSeconds = Math.floor(Date.now() / 1000),
  jti = crypto.randomUUID()
}) {
  if (!UUID_V4_REGEX.test(sub)) {
    throw new Error('sub must be a canonical UUID v4');
  }
  if (!ALLOWED_ROLES.includes(role)) {
    throw new Error('role must be an allowed domain role');
  }
  return jwt.sign(
    {
      sub,
      role,
      jti,
      iat: nowSeconds,
      nbf: nowSeconds,
      exp: nowSeconds + ttlSeconds
    },
    privateKeyPem,
    {
      algorithm: 'RS256',
      issuer: ACCESS_JWT_ISSUER,
      audience: ACCESS_JWT_AUDIENCE,
      keyid: kid,
      header: { typ: ACCESS_JWT_TYP }
    }
  );
}

module.exports = {
  ACCESS_JWT_ISSUER,
  ACCESS_JWT_AUDIENCE,
  ACCESS_JWT_TYP,
  ACCESS_JWT_TTL_SECONDS,
  MAX_BEARER_BYTES,
  ALLOWED_ROLES,
  UUID_V4_REGEX,
  verifyAccessJwt,
  signAccessJwt
};
