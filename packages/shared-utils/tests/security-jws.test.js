const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const {
  createPublicKeyRing,
  createServiceTrustRegistry,
  signAccessJwt,
  verifyAccessJwt,
  signServiceAssertion,
  verifyServiceAssertion,
  signActorAssertion,
  verifyActorAssertion
} = require('../src');

function generateTestRsaKeypair() {
  return crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });
}

test('GW-T09–T14: Access JWT verifier enforces RS256, typ, kid, iss/aud, TTL=900, UUID/role, and rejects attacks', () => {
  const { publicKey, privateKey } = generateTestRsaKeypair();
  const keyRing = createPublicKeyRing({ 'auth-k1': publicKey });
  const now = 1_797_700_000;
  const sub = crypto.randomUUID();

  const validToken = signAccessJwt({
    sub,
    role: 'CUSTOMER',
    privateKeyPem: privateKey,
    kid: 'auth-k1',
    nowSeconds: now
  });

  const claims = verifyAccessJwt(validToken, { keyRing, nowSeconds: now + 10 });
  assert.equal(claims.sub, sub);
  assert.equal(claims.role, 'CUSTOMER');
  assert.equal(claims.kid, 'auth-k1');

  // Expired beyond 5s tolerance
  assert.throws(() => verifyAccessJwt(validToken, { keyRing, nowSeconds: now + 906 }), (err) => err.statusCode === 401);

  // Future iat beyond tolerance
  assert.throws(() => verifyAccessJwt(validToken, { keyRing, nowSeconds: now - 10 }), (err) => err.statusCode === 401);

  // Excessive TTL (exp - iat !== 900)
  const longToken = signAccessJwt({
    sub,
    role: 'CUSTOMER',
    privateKeyPem: privateKey,
    kid: 'auth-k1',
    ttlSeconds: 3600,
    nowSeconds: now
  });
  assert.throws(() => verifyAccessJwt(longToken, { keyRing, nowSeconds: now }), (err) => err.statusCode === 401);

  // Unknown kid
  const unknownKidToken = signAccessJwt({
    sub,
    role: 'CUSTOMER',
    privateKeyPem: privateKey,
    kid: 'unknown-kid',
    nowSeconds: now
  });
  assert.throws(() => verifyAccessJwt(unknownKidToken, { keyRing, nowSeconds: now }), (err) => err.statusCode === 401);

  // HS256 confusion using public key as HMAC secret
  const hsToken = jwt.sign(
    { sub, role: 'ADMIN', jti: crypto.randomUUID(), iat: now, nbf: now, exp: now + 900 },
    publicKey,
    { algorithm: 'HS256', issuer: 'travel-booking-auth', audience: 'travel-booking-api', keyid: 'auth-k1', header: { typ: 'at+jwt' }, noTimestamp: true }
  );
  assert.throws(() => verifyAccessJwt(hsToken, { keyRing, nowSeconds: now }), (err) => err.statusCode === 401);

  // Remote key header (jku) rejected
  const jkuToken = jwt.sign(
    { sub, role: 'CUSTOMER', jti: crypto.randomUUID(), iat: now, nbf: now, exp: now + 900 },
    privateKey,
    { algorithm: 'RS256', issuer: 'travel-booking-auth', audience: 'travel-booking-api', keyid: 'auth-k1', header: { typ: 'at+jwt', jku: 'https://evil.example/jwks.json' }, noTimestamp: true }
  );
  assert.throws(() => verifyAccessJwt(jkuToken, { keyRing, nowSeconds: now }), (err) => err.statusCode === 401);

  // Tampered payload rejected
  const parts = validToken.split('.');
  const tamperedPayload = Buffer.from(JSON.stringify({ sub, role: 'ADMIN', jti: claims.jti, iat: now, nbf: now, exp: now + 900 })).toString('base64url');
  assert.throws(() => verifyAccessJwt(`${parts[0]}.${tamperedPayload}.${parts[2]}`, { keyRing, nowSeconds: now }), (err) => err.statusCode === 401);
});

test('GW-T37–T39: Service JWS and Delegated Actor JWS enforce caller scope, method/target/body binding, and actor hash', () => {
  const accessKeys = generateTestRsaKeypair();
  const bookingKeys = generateTestRsaKeypair();
  const now = 1_797_700_000;
  const userId = crypto.randomUUID();

  const accessKeyRing = createPublicKeyRing({ 'auth-k1': accessKeys.publicKey });
  const trustRegistry = createServiceTrustRegistry({
    callers: {
      'booking-service': {
        scopes: ['INT-07', 'INT-10'],
        keys: { 'bkg-k1': bookingKeys.publicKey }
      }
    }
  });

  const accessToken = signAccessJwt({
    sub: userId,
    role: 'CUSTOMER',
    privateKeyPem: accessKeys.privateKey,
    kid: 'auth-k1',
    nowSeconds: now
  });
  const verifiedAccess = verifyAccessJwt(accessToken, { keyRing: accessKeyRing, nowSeconds: now });

  const rawBody = Buffer.from('{"booking_id":"a0000000-0000-4000-8000-000000000001"}', 'utf8');
  const actorJws = signActorAssertion({
    caller: 'booking-service',
    sub: userId,
    role: 'CUSTOMER',
    audience: 'transport-service',
    scope: 'INT-07',
    accessToken,
    accessTokenExp: verifiedAccess.exp,
    privateKeyPem: bookingKeys.privateKey,
    kid: 'bkg-k1',
    nowSeconds: now
  });

  const serviceJws = signServiceAssertion({
    caller: 'booking-service',
    audience: 'transport-service',
    scope: 'INT-07',
    method: 'POST',
    target: '/internal/v1/reservations/hold',
    rawBody,
    actorAssertion: actorJws,
    privateKeyPem: bookingKeys.privateKey,
    kid: 'bkg-k1',
    nowSeconds: now
  });

  // Valid service + actor assertions succeed
  const svcClaims = verifyServiceAssertion(serviceJws, {
    trustRegistry,
    expectedAudience: 'transport-service',
    expectedScope: 'INT-07',
    method: 'POST',
    target: '/internal/v1/reservations/hold',
    rawBody,
    actorAssertion: actorJws,
    nowSeconds: now + 5
  });
  assert.equal(svcClaims.caller, 'booking-service');

  const actorClaims = verifyActorAssertion(actorJws, {
    trustRegistry,
    expectedCaller: 'booking-service',
    expectedAudience: 'transport-service',
    expectedScope: 'INT-07',
    accessToken,
    verifiedAccessClaims: verifiedAccess,
    nowSeconds: now + 5
  });
  assert.equal(actorClaims.sub, userId);

  // Altered body fails binding (GW-T38)
  assert.throws(
    () => verifyServiceAssertion(serviceJws, {
      trustRegistry,
      expectedAudience: 'transport-service',
      expectedScope: 'INT-07',
      method: 'POST',
      target: '/internal/v1/reservations/hold',
      rawBody: Buffer.from('{"booking_id":"tampered"}', 'utf8'),
      actorAssertion: actorJws,
      nowSeconds: now + 5
    }),
    (err) => err.statusCode === 401
  );

  // Altered target/query or method fails binding (GW-T38)
  assert.throws(
    () => verifyServiceAssertion(serviceJws, {
      trustRegistry,
      expectedAudience: 'transport-service',
      expectedScope: 'INT-07',
      method: 'POST',
      target: '/internal/v1/reservations/hold?extra=1',
      rawBody,
      actorAssertion: actorJws,
      nowSeconds: now + 5
    }),
    (err) => err.statusCode === 401
  );

  // Unallowlisted scope fails 403 CALLER_NOT_ALLOWED (GW-T37)
  const unauthorizedScopeJws = signServiceAssertion({
    caller: 'booking-service',
    audience: 'transport-service',
    scope: 'INT-11',
    method: 'POST',
    target: '/internal/v1/reservations/release',
    rawBody,
    privateKeyPem: bookingKeys.privateKey,
    kid: 'bkg-k1',
    nowSeconds: now
  });
  assert.throws(
    () => verifyServiceAssertion(unauthorizedScopeJws, {
      trustRegistry,
      expectedAudience: 'transport-service',
      expectedScope: 'INT-11',
      method: 'POST',
      target: '/internal/v1/reservations/release',
      rawBody,
      nowSeconds: now + 5
    }),
    (err) => err.statusCode === 403 && err.code === 'CALLER_NOT_ALLOWED'
  );

  // Actor JWS with different access token fails ath binding (GW-T39)
  const otherAccessToken = signAccessJwt({
    sub: userId,
    role: 'CUSTOMER',
    privateKeyPem: accessKeys.privateKey,
    kid: 'auth-k1',
    nowSeconds: now + 1
  });
  assert.throws(
    () => verifyActorAssertion(actorJws, {
      trustRegistry,
      expectedCaller: 'booking-service',
      expectedAudience: 'transport-service',
      expectedScope: 'INT-07',
      accessToken: otherAccessToken,
      verifiedAccessClaims: verifiedAccess,
      nowSeconds: now + 5
    }),
    (err) => err.statusCode === 401
  );
});
