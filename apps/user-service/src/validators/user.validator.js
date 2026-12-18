const { AppError, UUID_V4_REGEX } = require('@travel-booking/shared-utils');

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

function validateFullName(raw) {
  if (typeof raw !== 'string') {
    throw validationError('full_name', 'INVALID_FULL_NAME');
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 120 || hasLoneSurrogate(trimmed)) {
    throw validationError('full_name', 'INVALID_FULL_NAME');
  }
  return trimmed;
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

function validatePhone(raw, { allowNull = false } = {}) {
  if (raw === undefined) {
    return undefined;
  }
  if (raw === null) {
    if (allowNull) {
      return null;
    }
    throw validationError('phone', 'INVALID_PHONE');
  }
  if (typeof raw !== 'string') {
    throw validationError('phone', 'INVALID_PHONE');
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 32 || !PHONE_REGEX.test(trimmed)) {
    throw validationError('phone', 'INVALID_PHONE');
  }
  return trimmed;
}

function validateIdempotencyKey(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw new AppError({
      code: 'IDEMPOTENCY_KEY_REQUIRED',
      message: 'Idempotency-Key wajib disertakan.',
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

function validateRegisterInput(body, { requireBodyIdempotencyKey = false } = {}) {
  const allowed = requireBodyIdempotencyKey
    ? ['full_name', 'email', 'password', 'phone', 'idempotency_key']
    : ['full_name', 'email', 'password', 'phone'];
  assertAllowedKeys(body, allowed);

  const result = {
    fullName: validateFullName(body.full_name),
    email: normalizeEmail(body.email),
    password: validatePassword(body.password, { strictPolicy: true }),
    phone: body.phone === undefined || body.phone === null ? null : validatePhone(body.phone, { allowNull: true })
  };

  if (requireBodyIdempotencyKey) {
    result.idempotencyKey = validateIdempotencyKey(body.idempotency_key);
  }
  return result;
}

function validateLoginInput(body) {
  assertAllowedKeys(body, ['email', 'password']);
  return {
    email: normalizeEmail(body.email),
    password: validatePassword(body.password, { strictPolicy: false })
  };
}

function validateProfilePatchInput(body) {
  assertAllowedKeys(body, ['full_name', 'phone']);
  const hasFullName = Object.prototype.hasOwnProperty.call(body, 'full_name');
  const hasPhone = Object.prototype.hasOwnProperty.call(body, 'phone');
  if (!hasFullName && !hasPhone) {
    throw validationError('body', 'AT_LEAST_ONE_FIELD_REQUIRED', 'Minimal satu field profil harus diisi.');
  }
  const patch = {};
  if (hasFullName) {
    patch.fullName = validateFullName(body.full_name);
  }
  if (hasPhone) {
    patch.phone = validatePhone(body.phone, { allowNull: true });
  }
  return patch;
}

function validateStatusPatchInput(body) {
  assertAllowedKeys(body, ['status']);
  if (body.status !== 'ACTIVE' && body.status !== 'DISABLED') {
    throw validationError('status', 'INVALID_STATUS');
  }
  return { status: body.status };
}

function validateOperatorListQuery(query = {}) {
  const allowed = new Set(['page', 'limit', 'status']);
  for (const key of Object.keys(query)) {
    if (!allowed.has(key)) {
      throw new AppError({
        code: 'INVALID_QUERY',
        message: `Query parameter ${key} tidak diizinkan.`,
        statusCode: 400,
        retryable: false
      });
    }
  }

  const parseBoundedInt = (raw, defVal, min, max, field) => {
    if (raw === undefined) {
      return defVal;
    }
    const str = String(raw).trim();
    if (!/^\d+$/.test(str)) {
      throw new AppError({
        code: 'INVALID_QUERY',
        message: `Query parameter ${field} harus bilangan bulat.`,
        statusCode: 400,
        retryable: false
      });
    }
    const num = Number(str);
    if (!Number.isSafeInteger(num) || num < min || num > max) {
      throw new AppError({
        code: 'INVALID_QUERY',
        message: `Query parameter ${field} harus antara ${min} dan ${max}.`,
        statusCode: 400,
        retryable: false
      });
    }
    return num;
  };

  const page = parseBoundedInt(query.page, 1, 1, 10000, 'page');
  const limit = parseBoundedInt(query.limit, 20, 1, 100, 'limit');

  let status = null;
  if (query.status !== undefined) {
    const rawStatus = String(query.status).trim();
    if (rawStatus !== 'ACTIVE' && rawStatus !== 'DISABLED') {
      throw new AppError({
        code: 'INVALID_QUERY',
        message: 'Query parameter status harus ACTIVE atau DISABLED.',
        statusCode: 400,
        retryable: false
      });
    }
    status = rawStatus;
  }

  return { page, limit, offset: (page - 1) * limit, status };
}

function validateUuidParam(raw, paramName = 'id') {
  if (typeof raw !== 'string' || !UUID_V4_REGEX.test(raw)) {
    throw new AppError({
      code: 'INVALID_ID',
      message: `Parameter ${paramName} harus berupa UUID v4 kanonik.`,
      statusCode: 400,
      retryable: false
    });
  }
  return raw;
}

module.exports = {
  normalizeEmail,
  validateFullName,
  validatePassword,
  validatePhone,
  validateIdempotencyKey,
  validateRegisterInput,
  validateLoginInput,
  validateProfilePatchInput,
  validateStatusPatchInput,
  validateOperatorListQuery,
  validateUuidParam
};
