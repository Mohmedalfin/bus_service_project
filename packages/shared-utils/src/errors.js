class AppError extends Error {
  constructor({ code, message, statusCode = 500, retryable = false, details = undefined, retryAfterSeconds = undefined }) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode;
    this.retryable = Boolean(retryable);
    this.details = details;
    if (Number.isInteger(retryAfterSeconds) && retryAfterSeconds > 0) {
      this.retryAfterSeconds = retryAfterSeconds;
    }
  }
}

function notFoundHandler(_req, _res, next) {
  next(new AppError({
    code: 'NOT_FOUND',
    message: 'Resource tidak ditemukan.',
    statusCode: 404,
    retryable: false
  }));
}

function createErrorHandler(logger) {
  return function errorHandler(err, req, res, _next) {
    const requestId = req.context ? req.context.requestId : null;
    const correlationId = req.context ? req.context.correlationId : null;

    const isKnownAppError = err instanceof AppError;
    const statusCode = isKnownAppError ? err.statusCode : 500;
    const errorCode = isKnownAppError ? err.code : 'INTERNAL_ERROR';
    const message = isKnownAppError ? err.message : 'Terjadi kesalahan internal pada server.';
    const retryable = isKnownAppError ? err.retryable : false;

    if (statusCode >= 500 && logger) {
      logger.error({
        event: 'http_request_error',
        request_id: requestId,
        correlation_id: correlationId,
        method: req.method,
        path: req.path,
        status_code: statusCode,
        error_code: errorCode
      });
    }

    const errorPayload = {
      code: errorCode,
      message,
      retryable
    };

    if (isKnownAppError && Array.isArray(err.details) && err.details.length > 0) {
      errorPayload.details = err.details;
    }

    if (isKnownAppError && Number.isInteger(err.retryAfterSeconds) && err.retryAfterSeconds > 0) {
      res.setHeader('Retry-After', String(err.retryAfterSeconds));
    }

    res.status(statusCode).json({
      error: errorPayload,
      meta: {
        request_id: requestId,
        correlation_id: correlationId
      }
    });
  };
}

module.exports = {
  AppError,
  notFoundHandler,
  createErrorHandler
};
