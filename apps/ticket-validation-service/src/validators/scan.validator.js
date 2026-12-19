const { AppError, UUID_V4_REGEX } = require('@travel-booking/shared-utils');

const CANONICAL_QR_REGEX = /^[A-Za-z0-9_-]{43}$/;

function requirePlainObject(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: 'Body permintaan harus berupa objek JSON.',
      statusCode: 422,
      retryable: false
    });
  }
}

function validateScanBody(body, { strictQr = false } = {}) {
  requirePlainObject(body);
  const allowed = new Set(['schedule_id', 'qr_code']);
  const unknown = Object.keys(body).filter((k) => !allowed.has(k));
  if (unknown.length > 0) {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: `Field tidak dikenal: ${unknown.join(', ')}.`,
      statusCode: 422,
      retryable: false
    });
  }
  if (typeof body.schedule_id !== 'string' || !UUID_V4_REGEX.test(body.schedule_id)) {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: 'schedule_id harus berupa UUID v4 yang valid.',
      statusCode: 422,
      retryable: false
    });
  }
  if (typeof body.qr_code !== 'string' || body.qr_code.length === 0 || body.qr_code.length > 128) {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: 'qr_code wajib berupa string non-kosong.',
      statusCode: 422,
      retryable: false
    });
  }
  if (strictQr) {
    if (!CANONICAL_QR_REGEX.test(body.qr_code)) {
      throw new AppError({
        code: 'VALIDATION_FAILED',
        message: 'Format qr_code tidak valid.',
        statusCode: 422,
        retryable: false
      });
    }
    const decoded = Buffer.from(body.qr_code, 'base64url');
    if (decoded.length !== 32 || decoded.toString('base64url') !== body.qr_code) {
      throw new AppError({
        code: 'VALIDATION_FAILED',
        message: 'Format qr_code tidak valid.',
        statusCode: 422,
        retryable: false
      });
    }
  }
  return { scheduleId: body.schedule_id, qrCode: body.qr_code };
}

function extractIdempotencyKey(req) {
  const raw = req.headers['idempotency-key'];
  if (Array.isArray(raw)) {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: 'Header Idempotency-Key tidak boleh duplikat.',
      statusCode: 422,
      retryable: false
    });
  }
  if (typeof raw !== 'string' || !UUID_V4_REGEX.test(raw.trim())) {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: 'Header Idempotency-Key wajib berupa UUID v4 yang valid.',
      statusCode: 422,
      retryable: false
    });
  }
  return raw.trim();
}

module.exports = {
  validateScanBody,
  extractIdempotencyKey
};
