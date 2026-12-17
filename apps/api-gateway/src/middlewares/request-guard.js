const { AppError } = require('@travel-booking/shared-utils');

const MAX_QUERY_BYTES = 4096;
const SINGLETON_HEADERS = new Set([
  'authorization',
  'host',
  'content-type',
  'content-length',
  'transfer-encoding',
  'idempotency-key'
]);
const FORBIDDEN_METHOD_OVERRIDE_HEADERS = new Set([
  'x-http-method-override',
  'x-method-override',
  'x-original-method'
]);

function hasControlChars(str) {
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function validateRawTarget(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.startsWith('/') || rawUrl.startsWith('//')) {
    throw new AppError({
      code: 'INVALID_REQUEST',
      message: 'Target request tidak valid.',
      statusCode: 400,
      retryable: false
    });
  }

  if (hasControlChars(rawUrl) || rawUrl.includes('\\')) {
    throw new AppError({
      code: 'INVALID_REQUEST',
      message: 'Target request mengandung karakter tidak valid.',
      statusCode: 400,
      retryable: false
    });
  }

  const qIndex = rawUrl.indexOf('?');
  const rawPath = qIndex === -1 ? rawUrl : rawUrl.slice(0, qIndex);
  const rawQuery = qIndex === -1 ? '' : rawUrl.slice(qIndex + 1);

  if (rawPath.includes('//') || /%2f|%5c|%2e/i.test(rawPath)) {
    throw new AppError({
      code: 'INVALID_REQUEST',
      message: 'Format path request tidak diizinkan.',
      statusCode: 400,
      retryable: false
    });
  }

  // Reject malformed percent escapes anywhere in path
  if (/%(?![0-9A-Fa-f]{2})/.test(rawPath)) {
    throw new AppError({
      code: 'INVALID_REQUEST',
      message: 'Encoding path request tidak valid.',
      statusCode: 400,
      retryable: false
    });
  }

  const segments = rawPath.split('/');
  if (segments.some((seg) => seg === '.' || seg === '..')) {
    throw new AppError({
      code: 'INVALID_REQUEST',
      message: 'Path traversal tidak diizinkan.',
      statusCode: 400,
      retryable: false
    });
  }

  if (rawQuery.length > 0) {
    if (Buffer.byteLength(rawQuery, 'utf8') > MAX_QUERY_BYTES) {
      throw new AppError({
        code: 'INVALID_QUERY',
        message: 'Query string melebihi batas ukuran.',
        statusCode: 400,
        retryable: false
      });
    }
    if (/%(?![0-9A-Fa-f]{2})/.test(rawQuery)) {
      throw new AppError({
        code: 'INVALID_QUERY',
        message: 'Encoding query string tidak valid.',
        statusCode: 400,
        retryable: false
      });
    }
    const seenKeys = new Set();
    for (const pair of rawQuery.split('&')) {
      if (pair.length === 0) {
        continue;
      }
      const eqIdx = pair.indexOf('=');
      const rawKey = eqIdx === -1 ? pair : pair.slice(0, eqIdx);
      let decodedKey;
      try {
        decodedKey = decodeURIComponent(rawKey.replace(/\+/g, ' '));
      } catch (_err) {
        throw new AppError({
          code: 'INVALID_QUERY',
          message: 'Query parameter tidak valid.',
          statusCode: 400,
          retryable: false
        });
      }
      if (seenKeys.has(decodedKey)) {
        throw new AppError({
          code: 'INVALID_QUERY',
          message: 'Duplicate query parameter tidak diizinkan.',
          statusCode: 400,
          retryable: false
        });
      }
      seenKeys.add(decodedKey);
    }
  }

  return { rawPath, rawQuery };
}

function validateRawHeaders(rawHeaders = []) {
  const counts = Object.create(null);
  let hasContentLength = false;
  let hasTransferEncoding = false;

  for (let i = 0; i < rawHeaders.length; i += 2) {
    const name = String(rawHeaders[i] || '').toLowerCase();
    if (FORBIDDEN_METHOD_OVERRIDE_HEADERS.has(name)) {
      throw new AppError({
        code: 'INVALID_REQUEST',
        message: 'Header method override tidak diizinkan.',
        statusCode: 400,
        retryable: false
      });
    }
    if (SINGLETON_HEADERS.has(name)) {
      counts[name] = (counts[name] || 0) + 1;
      if (counts[name] > 1) {
        throw new AppError({
          code: 'INVALID_REQUEST',
          message: 'Header keamanan duplikat tidak diizinkan.',
          statusCode: 400,
          retryable: false
        });
      }
    }
    if (name === 'content-length') {
      hasContentLength = true;
    }
    if (name === 'transfer-encoding') {
      hasTransferEncoding = true;
    }
  }

  if (hasContentLength && hasTransferEncoding) {
    throw new AppError({
      code: 'INVALID_REQUEST',
      message: 'Kombinasi framing header tidak valid.',
      statusCode: 400,
      retryable: false
    });
  }
}

function requestGuardMiddleware(req, _res, next) {
  try {
    validateRawHeaders(req.rawHeaders);
    const { rawPath, rawQuery } = validateRawTarget(req.url);
    req.gatewayTarget = Object.freeze({ rawPath, rawQuery });
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = {
  MAX_QUERY_BYTES,
  validateRawTarget,
  validateRawHeaders,
  requestGuardMiddleware
};
