const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const { AppError } = require('../errors');
const { ALLOWED_ROLES, UUID_V4_REGEX } = require('./access-jwt');
const {
  MAX_SERVICE_ASSERTION_TTL_SECONDS,
  hashRawBytesBase64Url,
  timingSafeEqualString
} = require('./service-jws');

const ACTOR_JWS_TYP = 'actor+jwt';
const DEFAULT_CLOCK_TOLERANCE_SECONDS = 5;
const FORBIDDEN_HEADER_KEYS = Object.freeze(['jku', 'x5u', 'jwk', 'x5c', 'crit']);

function invalidActorError() {
  return new AppError({
    code: 'INVALID_SERVICE_IDENTITY',
    message: 'Konteks aktor delegasi tidak valid.',
    statusCode: 401,
    retryable: false
  });
}

function signActorAssertion({
  caller,
  sub,
  role,
  audience,
  scope,
  accessToken,
  accessTokenExp,
  privateKeyPem,
  kid,
  ttlSeconds = MAX_SERVICE_ASSERTION_TTL_SECONDS,
  nowSeconds = Math.floor(Date.now() / 1000),
  jti = crypto.randomUUID()
}) {
  if (!UUID_V4_REGEX.test(sub) || !ALLOWED_ROLES.includes(role)) {
    throw new Error('Invalid actor sub or role');
  }
  const boundedExp = Math.min(nowSeconds + ttlSeconds, accessTokenExp);
  if (boundedExp <= nowSeconds) {
    throw new Error('Access token already expired; cannot mint actor assertion');
  }

  return jwt.sign(
    {
      iss: caller,
      sub,
      role,
      aud: audience,
      scope,
      ath: hashRawBytesBase64Url(accessToken),
      iat: nowSeconds,
      nbf: nowSeconds,
      exp: boundedExp,
      jti
    },
    privateKeyPem,
    {
      algorithm: 'RS256',
      keyid: kid,
      header: { typ: ACTOR_JWS_TYP }
    }
  );
}

function verifyActorAssertion(token, {
  trustRegistry,
  expectedCaller,
  expectedAudience,
  expectedScope,
  accessToken,
  verifiedAccessClaims,
  nowSeconds = Math.floor(Date.now() / 1000),
  clockToleranceSeconds = DEFAULT_CLOCK_TOLERANCE_SECONDS
} = {}) {
  if (typeof token !== 'string' || Buffer.byteLength(token, 'utf8') > 4096) {
    throw invalidActorError();
  }
  const segments = token.split('.');
  if (segments.length !== 3 || segments.some((s) => s.length === 0)) {
    throw invalidActorError();
  }

  let header;
  try {
    header = JSON.parse(Buffer.from(segments[0], 'base64url').toString('utf8'));
  } catch (_err) {
    throw invalidActorError();
  }

  if (!header || typeof header !== 'object') {
    throw invalidActorError();
  }
  for (const forbidden of FORBIDDEN_HEADER_KEYS) {
    if (Object.prototype.hasOwnProperty.call(header, forbidden)) {
      throw invalidActorError();
    }
  }
  if (header.alg !== 'RS256' || header.typ !== ACTOR_JWS_TYP || typeof header.kid !== 'string') {
    throw invalidActorError();
  }

  const callerEntry = trustRegistry && typeof trustRegistry.getCaller === 'function'
    ? trustRegistry.getCaller(expectedCaller)
    : null;
  if (!callerEntry) {
    throw invalidActorError();
  }
  const publicKeyPem = callerEntry.keyRing.getKey(header.kid);
  if (!publicKeyPem) {
    throw invalidActorError();
  }

  let payload;
  try {
    const verified = jwt.verify(token, publicKeyPem, {
      algorithms: ['RS256'],
      issuer: expectedCaller,
      audience: expectedAudience,
      clockTolerance: clockToleranceSeconds,
      clockTimestamp: nowSeconds,
      complete: true
    });
    payload = verified.payload;
  } catch (_err) {
    throw invalidActorError();
  }

  if (
    payload.iss !== expectedCaller ||
    payload.aud !== expectedAudience ||
    payload.scope !== expectedScope ||
    !verifiedAccessClaims ||
    payload.sub !== verifiedAccessClaims.sub ||
    payload.role !== verifiedAccessClaims.role ||
    typeof payload.jti !== 'string' || !UUID_V4_REGEX.test(payload.jti) ||
    !Number.isInteger(payload.iat) ||
    !Number.isInteger(payload.nbf) ||
    !Number.isInteger(payload.exp) ||
    payload.exp - payload.iat > MAX_SERVICE_ASSERTION_TTL_SECONDS ||
    payload.exp > verifiedAccessClaims.exp
  ) {
    throw invalidActorError();
  }

  const expectedAth = hashRawBytesBase64Url(accessToken);
  if (!timingSafeEqualString(payload.ath, expectedAth)) {
    throw invalidActorError();
  }

  return Object.freeze({
    caller: payload.iss,
    sub: payload.sub,
    role: payload.role,
    scope: payload.scope,
    jti: payload.jti,
    exp: payload.exp
  });
}

module.exports = {
  ACTOR_JWS_TYP,
  signActorAssertion,
  verifyActorAssertion
};
