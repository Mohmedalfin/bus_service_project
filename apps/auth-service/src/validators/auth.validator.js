const { AppError } = require('@travel-booking/shared-utils');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[+0-9][0-9\s()-]{5,31}$/;
const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9_-]{16,128}$/;

function validationError(field, reason, message = 'Input tidak valid.') {
  return new AppError({
    code: 'VALIDATION_FAILED',
    message,
    statusCode: 422,
    retryable: false,
    details: [{ field, reason }]
  });
}

function assertAllowedKeys(obj, allowedKeys) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new AppError({
      code: 'INVALID_REQUEST',
      message: 'Body harus berupa objek JSON.',
      statusCode: 400,
      retryable: false
    });
  }
  const allowed = new Set(allowedKeys);
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      throw validationError(key, 'UNKNOWN_FIELD', `Field ${key} tidak diizinkan.`);
    }
  }
}

function hasLoneSurrogate(str) {
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = str.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) {
        return true;
      }
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function validateIdempotencyKey(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw new AppError({
      code: 'IDEMPOTENCY_KEY_REQUIRED',
      message: 'Header Idempotency-Key wajib disertakan.',
      statusCode: 400,
      retryable: false
    });
  }
  const key = raw.trim();
  if (!IDEMPOTENCY_KEY_REGEX.test(key)) {
    throw new AppError({
      code: 'INVALID_REQUEST',
      message: 'Format Idempotency-Key tidak valid.',
      statusCode: 400,
      retryable: false
    });
  }
  return key;
}

function normalizeEmail(raw) {
  if (typeof raw !== 'string') {
    throw validationError('email', 'INVALID_EMAIL');
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized.length === 0 || normalized.length > 254 || !EMAIL_REGEX.test(normalized)) {
    throw validationError('email', 'INVALID_EMAIL');
  }
  return normalized;
}

function validatePassword(raw, { strictPolicy = true } = {}) {
  // Never trim, normalize, or truncate password.
  if (typeof raw !== 'string' || hasLoneSurrogate(raw)) {
    throw validationError('password', 'INVALID_PASSWORD');
  }
  const byteLen = Buffer.byteLength(raw, 'utf8');
  const codePoints = Array.from(raw).length;
  if (byteLen === 0 || byteLen > 512) {
    throw validationError('password', 'INVALID_PASSWORD_LENGTH');
  }
  if (strictPolicy && (codePoints < 12 || codePoints > 128)) {
    throw validationError('password', 'INVALID_PASSWORD_LENGTH', 'Password harus 12–128 karakter.');
  }
  return raw;
}

function validateRegisterRequest(body, rawIdempotencyKey) {
  const idempotencyKey = validateIdempotencyKey(rawIdempotencyKey);
  assertAllowedKeys(body, ['full_name', 'email', 'password', 'phone']);

  if (typeof body.full_name !== 'string') {
    throw validationError('full_name', 'INVALID_FULL_NAME');
  }
  const fullName = body.full_name.trim();
  if (fullName.length === 0 || fullName.length > 120 || hasLoneSurrogate(fullName)) {
    throw validationError('full_name', 'INVALID_FULL_NAME');
  }

  const email = normalizeEmail(body.email);
  const password = validatePassword(body.password, { strictPolicy: true });

  let phone = null;
  if (body.phone !== undefined && body.phone !== null) {
    if (typeof body.phone !== 'string') {
      throw validationError('phone', 'INVALID_PHONE');
    }
    const trimmedPhone = body.phone.trim();
    if (trimmedPhone.length === 0 || trimmedPhone.length > 32 || !PHONE_REGEX.test(trimmedPhone)) {
      throw validationError('phone', 'INVALID_PHONE');
    }
    phone = trimmedPhone;
  }

  return {
    idempotencyKey,
    full_name: fullName,
    email,
    password,
    phone
  };
}

function validateLoginRequest(body) {
  assertAllowedKeys(body, ['email', 'password']);
  return {
    email: normalizeEmail(body.email),
    password: validatePassword(body.password, { strictPolicy: false })
  };
}

module.exports = {
  validateIdempotencyKey,
  validateRegisterRequest,
  validateLoginRequest
};
