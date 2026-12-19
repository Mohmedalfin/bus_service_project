const { AppError, UUID_V4_REGEX, verifyAccessJwt } = require('@travel-booking/shared-utils');

const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9_-]{16,128}$/;

function extractBearerToken(authHeader) {
  if (authHeader === undefined) {
    return { present: false, token: null };
  }
  const value = String(authHeader);
  if (!value.startsWith('Bearer ')) {
    throw new AppError({
      code: 'INVALID_TOKEN',
      message: 'Format header Authorization harus Bearer.',
      statusCode: 401,
      retryable: false
    });
  }
  const token = value.slice('Bearer '.length).trim();
  if (token.length === 0 || /\s/.test(token)) {
    throw new AppError({
      code: 'INVALID_TOKEN',
      message: 'Token autentikasi tidak valid.',
      statusCode: 401,
      retryable: false
    });
  }
  return { present: true, token };
}

function isRolePermitted(authPolicy, role) {
  switch (authPolicy) {
    case 'AUTHENTICATED':
    case 'OPTIONAL':
      return role === 'CUSTOMER' || role === 'ADMIN' || role === 'OPERATOR';
    case 'CUSTOMER':
      return role === 'CUSTOMER';
    case 'ADMIN':
      return role === 'ADMIN';
    case 'OPERATOR':
      return role === 'OPERATOR';
    case 'CUSTOMER_OR_ADMIN':
      return role === 'CUSTOMER' || role === 'ADMIN';
    default:
      return false;
  }
}

function enforceIdempotencyHeader(req, route) {
  if (!route.idempotencyKey) {
    return;
  }
  const rawKey = req.get('idempotency-key');
  if (!rawKey || String(rawKey).trim() === '') {
    throw new AppError({
      code: 'IDEMPOTENCY_KEY_REQUIRED',
      message: 'Header Idempotency-Key wajib disertakan.',
      statusCode: 400,
      retryable: false
    });
  }
  const key = String(rawKey).trim();
  if (route.idempotencyKey === 'UUID_V4') {
    if (!UUID_V4_REGEX.test(key)) {
      throw new AppError({
        code: 'INVALID_REQUEST',
        message: 'Header Idempotency-Key harus berupa UUID v4 kanonik.',
        statusCode: 400,
        retryable: false
      });
    }
    return;
  }
  if (!IDEMPOTENCY_KEY_REGEX.test(key)) {
    throw new AppError({
      code: 'INVALID_REQUEST',
      message: 'Format header Idempotency-Key tidak valid.',
      statusCode: 400,
      retryable: false
    });
  }
}

function enforceAccessAuth(req, route, { keyRing, nowSeconds }) {
  req.auth = null;
  req.verifiedBearer = null;

  if (route.authPolicy === 'GUEST' || route.authPolicy === 'PROVIDER') {
    enforceIdempotencyHeader(req, route);
    return;
  }

  const { present, token } = extractBearerToken(req.get('authorization'));
  if (!present) {
    if (route.authPolicy === 'OPTIONAL') {
      enforceIdempotencyHeader(req, route);
      return;
    }
    throw new AppError({
      code: 'AUTH_REQUIRED',
      message: 'Autentikasi diperlukan untuk mengakses endpoint ini.',
      statusCode: 401,
      retryable: false
    });
  }

  const claims = verifyAccessJwt(token, {
    keyRing,
    nowSeconds: typeof nowSeconds === 'function' ? nowSeconds() : nowSeconds
  });

  if (!isRolePermitted(route.authPolicy, claims.role)) {
    throw new AppError({
      code: 'FORBIDDEN',
      message: 'Anda tidak memiliki hak akses untuk endpoint ini.',
      statusCode: 403,
      retryable: false
    });
  }

  req.auth = claims;
  req.verifiedBearer = `Bearer ${token}`;
  enforceIdempotencyHeader(req, route);
}

module.exports = {
  IDEMPOTENCY_KEY_REGEX,
  enforceAccessAuth,
  enforceIdempotencyHeader
};
