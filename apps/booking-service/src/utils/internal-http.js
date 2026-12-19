const http = require('node:http');
const https = require('node:https');
const { AppError, signServiceAssertion, signActorAssertion } = require('@travel-booking/shared-utils');

const MAX_RESPONSE_BYTES = 128 * 1024;

function sendSignedInternalRequest({
  origin,
  audience,
  scope,
  method = 'GET',
  targetPath,
  bodyObject = null,
  serviceSigningKey,
  serviceAssertionTtlSeconds = 60,
  timeoutMs = 3000,
  accessToken = null,
  actorClaims = null,
  context = null
}) {
  if (!serviceSigningKey) {
    return Promise.reject(new AppError({
      code: 'UPSTREAM_UNAVAILABLE',
      message: 'Kredensial layanan internal Booking Service belum siap.',
      statusCode: 503,
      retryable: false
    }));
  }

  const rawBody = bodyObject === null ? Buffer.alloc(0) : Buffer.from(JSON.stringify(bodyObject), 'utf8');
  let actorAssertion = null;
  if (accessToken && actorClaims) {
    actorAssertion = signActorAssertion({
      caller: 'booking-service',
      sub: actorClaims.sub,
      role: actorClaims.role,
      audience,
      scope,
      accessToken,
      accessTokenExp: actorClaims.exp,
      privateKeyPem: serviceSigningKey.privateKeyPem,
      kid: serviceSigningKey.kid,
      ttlSeconds: serviceAssertionTtlSeconds
    });
  }

  const svcAssertion = signServiceAssertion({
    caller: 'booking-service',
    audience,
    scope,
    method,
    target: targetPath,
    rawBody,
    actorAssertion,
    privateKeyPem: serviceSigningKey.privateKeyPem,
    kid: serviceSigningKey.kid,
    ttlSeconds: serviceAssertionTtlSeconds
  });

  const headers = {
    accept: 'application/json',
    'x-service-authorization': `Bearer ${svcAssertion}`
  };
  if (bodyObject !== null) {
    headers['content-type'] = 'application/json; charset=utf-8';
    headers['content-length'] = String(rawBody.length);
  }
  if (actorAssertion) {
    headers['x-actor-assertion'] = actorAssertion;
    headers.authorization = `Bearer ${accessToken}`;
  }
  if (context && context.requestId) {
    headers['x-request-id'] = context.requestId;
  }
  if (context && context.correlationId) {
    headers['x-correlation-id'] = context.correlationId;
  }

  return new Promise((resolve, reject) => {
    const url = new URL(targetPath, origin);
    const transport = url.protocol === 'https:' ? https : http;
    let settled = false;

    const finish = (err, val) => {
      if (settled) {
        return;
      }
      settled = true;
      if (err) {
        reject(err);
      } else {
        resolve(val);
      }
    };

    const req = transport.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port,
        method,
        path: `${url.pathname}${url.search}`,
        headers
      },
      (res) => {
        const chunks = [];
        let total = 0;
        res.on('data', (chunk) => {
          total += chunk.length;
          if (total > MAX_RESPONSE_BYTES) {
            req.destroy();
            finish(new AppError({
              code: 'UPSTREAM_INVALID_RESPONSE',
              message: 'Respons layanan upstream melebihi batas ukuran.',
              statusCode: 502,
              retryable: false
            }));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          const statusCode = res.statusCode || 502;
          if (statusCode >= 300 && statusCode < 400) {
            finish(new AppError({
              code: 'UPSTREAM_INVALID_RESPONSE',
              message: 'Redirect dari layanan upstream tidak diizinkan.',
              statusCode: 502,
              retryable: false
            }));
            return;
          }
          const bodyText = Buffer.concat(chunks, total).toString('utf8');
          let json = null;
          try {
            json = JSON.parse(bodyText);
          } catch (_err) {
            finish(new AppError({
              code: 'UPSTREAM_INVALID_RESPONSE',
              message: 'Respons JSON dari layanan upstream tidak valid.',
              statusCode: 502,
              retryable: false
            }));
            return;
          }
          finish(null, { statusCode, json });
        });
        res.on('error', () => {
          finish(new AppError({
            code: 'UPSTREAM_UNAVAILABLE',
            message: 'Koneksi ke layanan upstream terputus.',
            statusCode: 503,
            retryable: true
          }));
        });
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy();
      finish(new AppError({
        code: 'UPSTREAM_TIMEOUT',
        message: 'Batas waktu komunikasi ke layanan upstream terlampaui.',
        statusCode: 504,
        retryable: true
      }));
    });

    req.on('error', () => {
      finish(new AppError({
        code: 'UPSTREAM_UNAVAILABLE',
        message: 'Layanan upstream tidak tersedia.',
        statusCode: 503,
        retryable: true
      }));
    });

    if (rawBody.length > 0) {
      req.write(rawBody);
    }
    req.end();
  });
}

module.exports = { sendSignedInternalRequest };
