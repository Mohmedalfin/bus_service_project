const { AppError, UUID_V4_REGEX } = require('@travel-booking/shared-utils');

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

function assertAllowedQueryKeys(query, allowedKeys) {
  const allowed = new Set(allowedKeys);
  for (const key of Object.keys(query || {})) {
    if (!allowed.has(key)) {
      throw new AppError({
        code: 'INVALID_QUERY',
        message: `Query parameter ${key} tidak diizinkan.`,
        statusCode: 400,
        retryable: false
      });
    }
  }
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

function validateUuidField(raw, fieldName) {
  if (typeof raw !== 'string' || !UUID_V4_REGEX.test(raw)) {
    throw validationError(fieldName, 'INVALID_UUID', `Field ${fieldName} harus berupa UUID v4 kanonik.`);
  }
  return raw;
}

function validateTrimmedString(raw, fieldName, { min = 1, max = 100 } = {}) {
  if (typeof raw !== 'string') {
    throw validationError(fieldName, 'INVALID_STRING');
  }
  const trimmed = raw.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw validationError(fieldName, 'INVALID_LENGTH');
  }
  return trimmed;
}

function validatePaginationQuery(query = {}, { defaultLimit = 20, maxLimit = 100 } = {}) {
  const parseBounded = (raw, defVal, min, max, field) => {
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

  const page = parseBounded(query.page, 1, 1, 10000, 'page');
  const limit = parseBounded(query.limit, defaultLimit, 1, maxLimit, 'limit');
  return { page, limit, offset: (page - 1) * limit };
}

module.exports = {
  validationError,
  assertAllowedKeys,
  assertAllowedQueryKeys,
  validateUuidParam,
  validateUuidField,
  validateTrimmedString,
  validatePaginationQuery
};
