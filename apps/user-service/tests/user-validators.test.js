const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeEmail,
  validatePassword,
  validateRegisterInput,
  validateProfilePatchInput,
  validateOperatorListQuery,
  validateUuidParam
} = require('../src/validators/user.validator');
const { needsRehash } = require('../src/services/credentials.service');

test('AU-T02/AU-T10: email normalization and strict password length/byte boundaries', () => {
  assert.equal(normalizeEmail('  User.Test@Example.COM  '), 'user.test@example.com');

  // Password must NOT be trimmed or normalized.
  const padded = '  1234567890  ';
  assert.equal(validatePassword(padded, { strictPolicy: true }), padded);

  // Too short (< 12 code points)
  assert.throws(() => validatePassword('short123456', { strictPolicy: true }), {
    code: 'VALIDATION_FAILED',
    statusCode: 422
  });

  // 12 emoji code points (each 4 UTF-8 bytes => 48 bytes <= 512) must succeed.
  const emoji12 = '\u{1F68C}'.repeat(12);
  assert.equal(validatePassword(emoji12, { strictPolicy: true }), emoji12);

  // 129 code points rejected (> 128)
  assert.throws(() => validatePassword('a'.repeat(129), { strictPolicy: true }), {
    code: 'VALIDATION_FAILED',
    statusCode: 422
  });

  // 128 4-byte emoji => 512 UTF-8 bytes exact max passes; 129 or >512 bytes fails.
  const emoji128 = '\u{1F68C}'.repeat(128);
  assert.equal(Buffer.byteLength(emoji128, 'utf8'), 512);
  assert.equal(validatePassword(emoji128, { strictPolicy: true }), emoji128);

  // Login accepts >128 code points only up to 512 bytes; >512 bytes rejected.
  assert.throws(() => validatePassword('x'.repeat(513), { strictPolicy: false }), {
    code: 'VALIDATION_FAILED',
    statusCode: 422
  });
});

test('AU-T11: lone UTF-16 surrogates rejected in password and full_name', () => {
  const withHighSurrogate = `validPass123${String.fromCharCode(0xd800)}xyz`;
  assert.throws(() => validatePassword(withHighSurrogate, { strictPolicy: true }), {
    code: 'VALIDATION_FAILED',
    statusCode: 422
  });

  const withLowSurrogate = `Valid Name ${String.fromCharCode(0xdc00)}`;
  assert.throws(() => validateRegisterInput({
    full_name: withLowSurrogate,
    email: 'surrogate@example.test',
    password: 'StrongPassword123!'
  }), {
    code: 'VALIDATION_FAILED',
    statusCode: 422
  });
});

test('AU-T02/AU-T28: strict field allowlists block role/status/email privilege injection', () => {
  assert.throws(() => validateRegisterInput({
    full_name: 'Attacker',
    email: 'attacker@example.test',
    password: 'StrongPassword123!',
    role: 'ADMIN'
  }), {
    code: 'VALIDATION_FAILED',
    statusCode: 422
  });

  assert.throws(() => validateProfilePatchInput({
    full_name: 'Valid Name',
    role: 'ADMIN'
  }), {
    code: 'VALIDATION_FAILED',
    statusCode: 422
  });

  assert.throws(() => validateProfilePatchInput({}), {
    code: 'VALIDATION_FAILED',
    statusCode: 422
  });
});

test('Operator list query and UUID validation reject invalid inputs', () => {
  assert.deepEqual(validateOperatorListQuery({ page: '2', limit: '10', status: 'ACTIVE' }), {
    page: 2,
    limit: 10,
    offset: 10,
    status: 'ACTIVE'
  });

  assert.throws(() => validateOperatorListQuery({ sort: 'email' }), {
    code: 'INVALID_QUERY',
    statusCode: 400
  });
  assert.throws(() => validateOperatorListQuery({ limit: '101' }), {
    code: 'INVALID_QUERY',
    statusCode: 400
  });
  assert.throws(() => validateUuidParam('not-a-uuid', 'id'), {
    code: 'INVALID_ID',
    statusCode: 400
  });
});

test('Argon2id cost policy helper detects lower-cost PHC hashes', () => {
  assert.equal(needsRehash('$argon2id$v=19$m=8192,t=1,p=1$c2FsdA$aGFzaA'), true);
  assert.equal(needsRehash('$argon2id$v=19$m=19456,t=2,p=1$c2FsdA$aGFzaA'), false);
});
