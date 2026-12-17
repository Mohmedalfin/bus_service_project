const { AppError } = require('@travel-booking/shared-utils');

const MAX_JSON_DEPTH = 16;
const MAX_JSON_KEYS = 512;
const FORBIDDEN_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// Strict recursive-descent JSON validator checking duplicate keys, prototype keys, depth, key count, and safe integers.
function validateStrictJsonText(text) {
  let index = 0;
  let totalKeys = 0;
  const len = text.length;

  function skipWs() {
    while (index < len) {
      const ch = text[index];
      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
        index += 1;
      } else {
        break;
      }
    }
  }

  function invalidJson(message = 'Payload JSON tidak valid.', statusCode = 400, code = 'INVALID_JSON') {
    throw new AppError({ code, message, statusCode, retryable: false });
  }

  function parseString() {
    if (text[index] !== '"') {
      invalidJson();
    }
    const start = index;
    index += 1;
    while (index < len) {
      const ch = text[index];
      if (ch === '"') {
        index += 1;
        try {
          return JSON.parse(text.slice(start, index));
        } catch (_err) {
          invalidJson();
        }
      }
      if (ch === '\\') {
        index += 2;
        continue;
      }
      if (ch.charCodeAt(0) < 0x20) {
        invalidJson();
      }
      index += 1;
    }
    invalidJson();
  }

  function parseNumber() {
    const start = index;
    if (text[index] === '-') {
      index += 1;
    }
    if (text[index] === '0') {
      index += 1;
    } else if (text[index] >= '1' && text[index] <= '9') {
      while (index < len && text[index] >= '0' && text[index] <= '9') {
        index += 1;
      }
    } else {
      invalidJson();
    }

    let isFloat = false;
    if (text[index] === '.') {
      isFloat = true;
      index += 1;
      if (!(text[index] >= '0' && text[index] <= '9')) {
        invalidJson();
      }
      while (index < len && text[index] >= '0' && text[index] <= '9') {
        index += 1;
      }
    }
    if (text[index] === 'e' || text[index] === 'E') {
      isFloat = true;
      index += 1;
      if (text[index] === '+' || text[index] === '-') {
        index += 1;
      }
      if (!(text[index] >= '0' && text[index] <= '9')) {
        invalidJson();
      }
      while (index < len && text[index] >= '0' && text[index] <= '9') {
        index += 1;
      }
    }

    const token = text.slice(start, index);
    const num = Number(token);
    if (!Number.isFinite(num)) {
      invalidJson('Nilai numerik di luar batas aman.', 400, 'INVALID_JSON');
    }
    if (!isFloat) {
      const big = BigInt(token);
      if (big > BigInt(Number.MAX_SAFE_INTEGER) || big < BigInt(Number.MIN_SAFE_INTEGER)) {
        invalidJson('Nilai integer melebihi batas aman.', 400, 'INVALID_JSON');
      }
    }
  }

  function parseObject(depth) {
    if (depth > MAX_JSON_DEPTH) {
      invalidJson('Kedalaman objek JSON melebihi batas.', 400, 'INVALID_JSON');
    }
    index += 1; // skip '{'
    skipWs();
    const keys = new Set();
    if (text[index] === '}') {
      index += 1;
      return;
    }
    while (index < len) {
      skipWs();
      const key = parseString();
      if (FORBIDDEN_OBJECT_KEYS.has(key)) {
        invalidJson('Nama properti objek tidak diizinkan.', 400, 'INVALID_JSON');
      }
      if (keys.has(key)) {
        invalidJson('Duplicate JSON key tidak diizinkan.', 400, 'INVALID_JSON');
      }
      keys.add(key);
      totalKeys += 1;
      if (totalKeys > MAX_JSON_KEYS) {
        invalidJson('Jumlah properti JSON melebihi batas.', 400, 'INVALID_JSON');
      }
      skipWs();
      if (text[index] !== ':') {
        invalidJson();
      }
      index += 1;
      skipWs();
      parseValue(depth + 1);
      skipWs();
      if (text[index] === ',') {
        index += 1;
        continue;
      }
      if (text[index] === '}') {
        index += 1;
        return;
      }
      invalidJson();
    }
    invalidJson();
  }

  function parseArray(depth) {
    if (depth > MAX_JSON_DEPTH) {
      invalidJson('Kedalaman array JSON melebihi batas.', 400, 'INVALID_JSON');
    }
    index += 1; // skip '['
    skipWs();
    if (text[index] === ']') {
      index += 1;
      return;
    }
    while (index < len) {
      skipWs();
      parseValue(depth + 1);
      skipWs();
      if (text[index] === ',') {
        index += 1;
        continue;
      }
      if (text[index] === ']') {
        index += 1;
        return;
      }
      invalidJson();
    }
    invalidJson();
  }

  function parseValue(depth) {
    skipWs();
    if (index >= len) {
      invalidJson();
    }
    const ch = text[index];
    if (ch === '{') {
      parseObject(depth);
    } else if (ch === '[') {
      parseArray(depth);
    } else if (ch === '"') {
      parseString();
    } else if (ch === '-' || (ch >= '0' && ch <= '9')) {
      parseNumber();
    } else if (text.startsWith('true', index)) {
      index += 4;
    } else if (text.startsWith('false', index)) {
      index += 5;
    } else if (text.startsWith('null', index)) {
      index += 4;
    } else {
      invalidJson();
    }
  }

  skipWs();
  if (text[index] !== '{') {
    invalidJson('Payload JSON harus berupa objek.');
  }
  parseObject(1);
  skipWs();
  if (index !== len) {
    invalidJson();
  }
}

function readBoundedRawBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let received = 0;
    let settled = false;

    function finishErr(err) {
      if (settled) {
        return;
      }
      settled = true;
      req.removeListener('data', onData);
      req.removeListener('end', onEnd);
      req.removeListener('error', onError);
      req.resume();
      reject(err);
    }

    function onData(chunk) {
      received += chunk.length;
      if (received > maxBytes) {
        finishErr(new AppError({
          code: maxBytes === 0 ? 'INVALID_REQUEST' : 'BODY_TOO_LARGE',
          message: maxBytes === 0 ? 'Request ini tidak boleh memiliki body.' : 'Ukuran body melebihi batas yang diizinkan.',
          statusCode: maxBytes === 0 ? 400 : 413,
          retryable: false
        }));
        return;
      }
      chunks.push(chunk);
    }

    function onEnd() {
      if (settled) {
        return;
      }
      settled = true;
      resolve(Buffer.concat(chunks, received));
    }

    function onError() {
      finishErr(new AppError({
        code: 'INVALID_REQUEST',
        message: 'Gagal membaca request body.',
        statusCode: 400,
        retryable: false
      }));
    }

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
  });
}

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
