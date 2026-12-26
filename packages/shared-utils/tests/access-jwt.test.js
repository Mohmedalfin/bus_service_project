const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { ACCESS_JWT_TTL_SECONDS, createPublicKeyRing, signAccessJwt, verifyAccessJwt } = require('../src');

test('masa berlaku access JWT: sampai 8 jam diterima, lebih lama atau sudah lewat ditolak', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });
  const keyRing = createPublicKeyRing({ k1: publicKey });
  const now = 1_800_000_000;
  const sign = (ttlSeconds) => signAccessJwt({ sub: crypto.randomUUID(), role: 'ADMIN', privateKeyPem: privateKey, kid: 'k1', ttlSeconds, nowSeconds: now });
  const verify = (token, at = now) => verifyAccessJwt(token, { keyRing, nowSeconds: at });
  const rejected = { code: 'INVALID_TOKEN', statusCode: 401 };

  assert.equal(ACCESS_JWT_TTL_SECONDS, 28800);
  const full = sign(undefined);
  assert.equal(verify(full, now + 28799).exp, now + 28800);
  assert.throws(() => verify(full, now + 28800 + 6), rejected);
  assert.equal(verify(sign(900)).exp, now + 900);
  assert.throws(() => verify(sign(28801)), rejected);
});
