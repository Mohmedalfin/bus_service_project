const {
  AppError,
  MAX_JSON_DEPTH,
  MAX_JSON_KEYS,
  validateStrictJsonText,
  readBoundedRawBody
} = require('@travel-booking/shared-utils');

async function enforceBodyPolicy(req, route) {
  if (req.get('content-encoding')) {
    throw new AppError({
      code: 'UNSUPPORTED_MEDIA_TYPE',
      message: 'Content-Encoding terkompresi tidak didukung.',
      statusCode: 415,
      retryable: false
    });
  }

  const contentLengthHeader = req.get('content-length');
  if (contentLengthHeader !== undefined) {
    const declared = Number(contentLengthHeader);
    if (!Number.isInteger(declared) || declared < 0) {
      throw new AppError({
        code: 'INVALID_REQUEST',
        message: 'Header Content-Length tidak valid.',
        statusCode: 400,
        retryable: false
      });
    }
    if (route.bodyCapBytes === 0 && declared > 0) {
      throw new AppError({
        code: 'INVALID_REQUEST',
        message: 'Request ini tidak boleh memiliki body.',
        statusCode: 400,
        retryable: false
      });
    }
    if (declared > route.bodyCapBytes) {
      throw new AppError({
        code: 'BODY_TOO_LARGE',
        message: 'Ukuran body melebihi batas yang diizinkan.',
        statusCode: 413,
        retryable: false
      });
    }
  }

  if (route.bodyCapBytes === 0) {
    await readBoundedRawBody(req, 0);
    req.rawBody = Buffer.alloc(0);
    return;
  }

  const contentType = String(req.get('content-type') || '').toLowerCase();
  const mediaType = contentType.split(';')[0].trim();
  if (mediaType !== 'application/json') {
    throw new AppError({
      code: 'UNSUPPORTED_MEDIA_TYPE',
      message: 'Content-Type harus application/json.',
      statusCode: 415,
      retryable: false
    });
  }

  const rawBody = await readBoundedRawBody(req, route.bodyCapBytes);
  if (rawBody.length === 0) {
    throw new AppError({
      code: 'INVALID_JSON',
      message: 'Body JSON wajib diisi.',
      statusCode: 400,
      retryable: false
    });
  }

  validateStrictJsonText(rawBody.toString('utf8'));
  req.rawBody = rawBody;
}

module.exports = {
  MAX_JSON_DEPTH,
  MAX_JSON_KEYS,
  validateStrictJsonText,
  enforceBodyPolicy
};
