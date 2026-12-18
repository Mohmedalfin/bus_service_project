const crypto = require('node:crypto');
const http = require('node:http');
const https = require('node:https');
const { AppError, MAX_SAFE_IDR } = require('@travel-booking/shared-utils');
const { formatMysqlUtcToMidtransWib } = require('../utils/time');

const MAX_PROVIDER_RESPONSE_BYTES = 128 * 1024;
const ALLOWED_CHECKOUT_HOSTS = new Set([
  'app.sandbox.midtrans.com',
  '127.0.0.1',
  'localhost'
]);

function parseExactIntegerIdr(raw) {
  if (typeof raw === 'number') {
    if (!Number.isSafeInteger(raw) || raw <= 0 || raw > MAX_SAFE_IDR) {
      return null;
    }
    return raw;
  }
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  const match = /^(\d+)(?:\.(0+))?$/.exec(trimmed);
  if (!match) {
    return null;
  }
  const big = BigInt(match[1]);
  if (big <= 0n || big > BigInt(MAX_SAFE_IDR)) {
    return null;
  }
  return Number(big);
}

function verifyMidtransSignature({ orderId, statusCode, grossAmount, signatureKey, signatureSecretKey }) {
  if (!signatureSecretKey) {
    return false;
  }
  if (
    typeof orderId !== 'string' ||
    typeof statusCode !== 'string' ||
    typeof grossAmount !== 'string' ||
    typeof signatureKey !== 'string' ||
    !/^[0-9a-f]{128}$/i.test(signatureKey)
  ) {
    return false;
  }
  const expectedBuf = crypto
    .createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}${signatureSecretKey}`, 'utf8')
    .digest();
  const providedBuf = Buffer.from(signatureKey.toLowerCase(), 'hex');
  if (providedBuf.length !== 64 || expectedBuf.length !== 64) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

function validateCheckoutUrl(rawUrl, nodeEnv) {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0 || rawUrl.length > 2048) {
    return null;
  }
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch (_err) {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_CHECKOUT_HOSTS.has(host)) {
    return null;
  }
  if ((host === '127.0.0.1' || host === 'localhost') && nodeEnv !== 'test') {
    return null;
  }
  if (host.endsWith('.midtrans.com') && parsed.protocol !== 'https:') {
    return null;
  }
  return rawUrl;
}

function sendProviderHttp({ origin, method, targetPath, serverKey, bodyObject = null, timeoutMs = 10000 }) {
  const rawBody = bodyObject === null ? Buffer.alloc(0) : Buffer.from(JSON.stringify(bodyObject), 'utf8');
  const basicAuth = Buffer.from(`${serverKey}:`, 'utf8').toString('base64');
  const headers = {
    accept: 'application/json',
    authorization: `Basic ${basicAuth}`
  };
  if (bodyObject !== null) {
    headers['content-type'] = 'application/json; charset=utf-8';
    headers['content-length'] = String(rawBody.length);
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
          if (total > MAX_PROVIDER_RESPONSE_BYTES) {
            req.destroy();
            finish(new AppError({ code: 'UPSTREAM_INVALID_RESPONSE', message: 'Respons Midtrans melebihi batas.', statusCode: 502, retryable: false }));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          const statusCode = res.statusCode || 502;
          if (statusCode >= 300 && statusCode < 400) {
            finish(new AppError({ code: 'UPSTREAM_INVALID_RESPONSE', message: 'Redirect Midtrans tidak diizinkan.', statusCode: 502, retryable: false }));
            return;
          }
          const bodyText = Buffer.concat(chunks, total).toString('utf8');
          let json = null;
          try {
            json = JSON.parse(bodyText);
          } catch (_err) {
            json = null;
          }
          finish(null, { statusCode, json });
        });
        res.on('error', () => {
          finish(new AppError({ code: 'UPSTREAM_UNAVAILABLE', message: 'Koneksi Midtrans terputus.', statusCode: 503, retryable: true }));
        });
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy();
      finish(new AppError({ code: 'UPSTREAM_TIMEOUT', message: 'Batas waktu Midtrans terlampaui.', statusCode: 504, retryable: true }));
    });
    req.on('error', () => {
      finish(new AppError({ code: 'UPSTREAM_UNAVAILABLE', message: 'Midtrans tidak tersedia.', statusCode: 503, retryable: true }));
    });

    if (rawBody.length > 0) {
      req.write(rawBody);
    }
    req.end();
  });
}

function createMidtransClient({
  snapOrigin,
  apiOrigin,
  serverKey,
  signatureSecretKey,
  enabledPayments = [],
  timeoutMs = 10000,
  nodeEnv = 'development'
}) {
  async function createCheckout({ orderId, grossAmount, startTimeMysqlUtc, durationMinutes }) {
    if (!serverKey) {
      throw new AppError({ code: 'UPSTREAM_UNAVAILABLE', message: 'MIDTRANS_SERVER_KEY belum dikonfigurasi.', statusCode: 503, retryable: false });
    }
    if (!Array.isArray(enabledPayments) || enabledPayments.length === 0) {
      throw new AppError({
        code: 'PAYMENT_METHOD_UNSUPPORTED',
        message: 'Belum ada metode pembayaran Midtrans yang diaktifkan.',
        statusCode: 503,
        retryable: false
      });
    }

    const payload = {
      transaction_details: {
        order_id: orderId,
        gross_amount: grossAmount
      },
      enabled_payments: [...enabledPayments],
      expiry: {
        start_time: formatMysqlUtcToMidtransWib(startTimeMysqlUtc),
        unit: 'minutes',
        duration: durationMinutes
      }
    };

    const res = await sendProviderHttp({
      origin: snapOrigin,
      method: 'POST',
      targetPath: '/snap/v1/transactions',
      serverKey,
      bodyObject: payload,
      timeoutMs
    });

    if ((res.statusCode === 200 || res.statusCode === 201) && res.json) {
      const token = typeof res.json.token === 'string' && res.json.token.trim().length > 0 && res.json.token.length <= 512
        ? res.json.token.trim()
        : null;
      const redirectUrl = validateCheckoutUrl(res.json.redirect_url, nodeEnv);
      if (!token || !redirectUrl) {
        throw new AppError({
          code: 'UPSTREAM_INVALID_RESPONSE',
          message: 'Token atau URL checkout Midtrans tidak valid.',
          statusCode: 502,
          retryable: false
        });
      }
      return { token, redirectUrl };
    }

    throw new AppError({
      code: res.statusCode >= 500 ? 'UPSTREAM_UNAVAILABLE' : 'UPSTREAM_INVALID_RESPONSE',
      message: 'Gagal membuat transaksi Snap di Midtrans.',
      statusCode: res.statusCode >= 500 ? 503 : 502,
      retryable: res.statusCode >= 500
    });
  }

  async function queryStatus(orderId) {
    if (!serverKey) {
      throw new AppError({ code: 'UPSTREAM_UNAVAILABLE', message: 'MIDTRANS_SERVER_KEY belum dikonfigurasi.', statusCode: 503, retryable: false });
    }
    const encodedOrderId = encodeURIComponent(orderId);
    const res = await sendProviderHttp({
      origin: apiOrigin,
      method: 'GET',
      targetPath: `/v2/${encodedOrderId}/status`,
      serverKey,
      timeoutMs
    });

    if (res.statusCode === 404 || (res.json && String(res.json.status_code) === '404')) {
      return { found: false, raw: res.json || null };
    }
    if (res.statusCode === 200 && res.json && typeof res.json === 'object') {
      return { found: true, raw: res.json };
    }
    throw new AppError({
      code: 'UPSTREAM_UNAVAILABLE',
      message: 'Gagal membaca status transaksi dari Midtrans.',
      statusCode: 503,
      retryable: true
    });
  }

  async function closeCheckout({ orderId }) {
    if (!serverKey) {
      throw new AppError({ code: 'UPSTREAM_UNAVAILABLE', message: 'MIDTRANS_SERVER_KEY belum dikonfigurasi.', statusCode: 503, retryable: false });
    }
    const encodedOrderId = encodeURIComponent(orderId);
    try {
      await sendProviderHttp({
        origin: apiOrigin,
        method: 'POST',
        targetPath: `/v2/${encodedOrderId}/cancel`,
        serverKey,
        bodyObject: {},
        timeoutMs
      });
    } catch (_err) {
      // Never treat cancel HTTP response alone as proof; always query authoritative status next.
    }
    return queryStatus(orderId);
  }

  function verifyNotification(payload) {
    return verifyMidtransSignature({
      orderId: payload.order_id,
      statusCode: payload.status_code,
      grossAmount: payload.gross_amount,
      signatureKey: payload.signature_key,
      signatureSecretKey
    });
  }

  return Object.freeze({
    createCheckout,
    queryStatus,
    closeCheckout,
    verifyNotification
  });
}

module.exports = {
  parseExactIntegerIdr,
  verifyMidtransSignature,
  validateCheckoutUrl,
  createMidtransClient
};
