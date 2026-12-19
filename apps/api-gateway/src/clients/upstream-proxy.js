const { AppError } = require('@travel-booking/shared-utils');

const MAX_UPSTREAM_RESPONSE_BYTES = 1024 * 1024; // 1 MiB
const RELATIVE_PUBLIC_LOCATION_REGEX = /^\/api\/v1\/[A-Za-z0-9/_-]+$/;

function badGatewayError() {
  return new AppError({
    code: 'UPSTREAM_INVALID_RESPONSE',
    message: 'Respons layanan internal tidak valid.',
    statusCode: 502,
    retryable: false
  });
}

function unavailableError() {
  return new AppError({
    code: 'UPSTREAM_UNAVAILABLE',
    message: 'Layanan tujuan saat ini tidak tersedia.',
    statusCode: 503,
    retryable: true
  });
}

function timeoutError(route) {
  return new AppError({
    code: 'UPSTREAM_TIMEOUT',
    message: 'Batas waktu permintaan ke layanan tujuan terlampaui.',
    statusCode: 504,
    retryable: route.method === 'GET' || Boolean(route.idempotencyKey)
  });
}

function buildOutboundHeaders(req, route) {
  const headers = {
    accept: 'application/json',
    'x-request-id': req.context.requestId,
    'x-correlation-id': req.context.correlationId
  };

  if (route.bodyCapBytes > 0) {
    headers['content-type'] = 'application/json';
  }
  if (req.verifiedBearer && route.authPolicy !== 'GUEST' && route.authPolicy !== 'PROVIDER') {
    headers.authorization = req.verifiedBearer;
  }
  if (route.idempotencyKey) {
    const idemp = req.get('idempotency-key');
    if (idemp) {
      headers['idempotency-key'] = String(idemp).trim();
    }
  }
  return headers;
}

async function readBoundedResponseBuffer(response, maxBytes) {
  if (!response.body) {
    return Buffer.alloc(0);
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;

  try {
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw badGatewayError();
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks, total);
}

function validateUpstreamPayload(route, statusCode, parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw badGatewayError();
  }
  // Provider webhook ACK exception per PRD-05 §14.3
  if (route.id === 'PUB-38' && statusCode === 200 && parsed.received === true) {
    return;
  }
  if (statusCode >= 200 && statusCode < 300) {
    if (!Object.prototype.hasOwnProperty.call(parsed, 'data')) {
      throw badGatewayError();
    }
    return;
  }
  if (!parsed.error || typeof parsed.error.code !== 'string' || typeof parsed.error.message !== 'string') {
    throw badGatewayError();
  }
}

function createUpstreamProxy({ config, logger, fetchImpl = fetch }) {
  return async function forwardRequest(req, res, route) {
    if (!config.enabledOwners.has(route.owner)) {
      throw unavailableError();
    }

    const origin = config.upstreams[route.owner];
    if (!origin) {
      throw unavailableError();
    }

    const { rawPath, rawQuery } = req.gatewayTarget;
    const targetUrl = `${origin}${rawPath}${rawQuery ? `?${rawQuery}` : ''}`;
    if (new URL(targetUrl).origin !== origin) {
      throw badGatewayError();
    }

    const timeoutMs = config.timeouts[route.timeoutClass] || config.timeouts.read;
    const controller = new AbortController();
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    timer.unref();

    const onClientClose = () => {
      if (!res.writableEnded) {
        controller.abort();
      }
    };
    res.once('close', onClientClose);

    const startNs = process.hrtime.bigint();
    let upstreamRes;

    try {
      const fetchOptions = {
        method: route.method,
        headers: buildOutboundHeaders(req, route),
        redirect: 'manual',
        signal: controller.signal
      };
      if (route.bodyCapBytes > 0 && req.rawBody && req.rawBody.length > 0) {
        fetchOptions.body = req.rawBody;
      }

      upstreamRes = await fetchImpl(targetUrl, fetchOptions);
    } catch (_err) {
      clearTimeout(timer);
      res.removeListener('close', onClientClose);
      if (timedOut) {
        logger.warn({
          event: 'gateway_upstream_timeout',
          request_id: req.context.requestId,
          correlation_id: req.context.correlationId,
          method: route.method,
          path: route.path,
          error_code: 'UPSTREAM_TIMEOUT',
          duration_ms: Math.round((Number(process.hrtime.bigint() - startNs) / 1e6) * 100) / 100
        });
        throw timeoutError(route);
      }
      if (res.writableEnded || controller.signal.aborted) {
        return;
      }
      throw unavailableError();
    }

    try {
      const status = upstreamRes.status;
      if (status >= 300 && status < 400) {
        throw badGatewayError();
      }

      const contentType = String(upstreamRes.headers.get('content-type') || '').toLowerCase();
      if (!contentType.split(';')[0].trim().endsWith('application/json')) {
        throw badGatewayError();
      }

      const rawResp = await readBoundedResponseBuffer(upstreamRes, MAX_UPSTREAM_RESPONSE_BYTES);
      let parsed;
      try {
        parsed = JSON.parse(rawResp.toString('utf8'));
      } catch (_err) {
        throw badGatewayError();
      }

      validateUpstreamPayload(route, status, parsed);

      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (route.sensitiveResponse) {
        res.setHeader('Cache-Control', 'no-store');
      } else {
        const upstreamCache = upstreamRes.headers.get('cache-control');
        if (upstreamCache) {
          res.setHeader('Cache-Control', upstreamCache);
        }
      }

      const retryAfter = upstreamRes.headers.get('retry-after');
      if (retryAfter && /^\d+$/.test(retryAfter.trim())) {
        res.setHeader('Retry-After', retryAfter.trim());
      }

      const location = upstreamRes.headers.get('location');
      if (location) {
        if (!RELATIVE_PUBLIC_LOCATION_REGEX.test(location)) {
          throw badGatewayError();
        }
        res.setHeader('Location', location);
      }

      res.status(status).send(rawResp);
    } finally {
      clearTimeout(timer);
      res.removeListener('close', onClientClose);
    }
  };
}

module.exports = {
  MAX_UPSTREAM_RESPONSE_BYTES,
  createUpstreamProxy
};
