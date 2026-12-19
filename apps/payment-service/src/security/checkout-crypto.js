const fs = require('node:fs');
const crypto = require('node:crypto');
const { AppError } = require('@travel-booking/shared-utils');

const ENVELOPE_VERSION = 1;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;
const KID_REGEX = /^[A-Za-z0-9._-]{1,64}$/;

function createCheckoutKeyRing({ keysByKid, activeKeyId }) {
  if (!keysByKid || typeof keysByKid !== 'object' || Array.isArray(keysByKid)) {
    throw new Error('Checkout encryption key ring must be an object');
  }
  const map = new Map();
  for (const [kid, b64] of Object.entries(keysByKid)) {
    if (!KID_REGEX.test(kid)) {
      throw new Error(`Invalid checkout encryption kid: ${kid}`);
    }
    const buf = Buffer.isBuffer(b64) ? b64 : Buffer.from(String(b64), 'base64');
    if (buf.length !== KEY_BYTES) {
      throw new Error(`Checkout encryption key ${kid} must be exactly 32 bytes`);
    }
    map.set(kid, buf);
  }
  if (!activeKeyId || !map.has(activeKeyId)) {
    throw new Error('CHECKOUT_ACTIVE_KEY_ID must exist in checkout encryption key ring');
  }

  return Object.freeze({
    activeKeyId,
    getKey(kid) {
      return map.get(kid) || null;
    }
  });
}

function loadCheckoutKeyRingFromFile(filePath, activeKeyId) {
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const keysByKid = parsed && parsed.keys ? parsed.keys : parsed;
  return createCheckoutKeyRing({ keysByKid, activeKeyId });
}

function buildCheckoutAad({ paymentId, bookingId, providerOrderId, fieldName, keyId }) {
  return Buffer.from(
    JSON.stringify(['payment-checkout-v1', paymentId, bookingId, providerOrderId, fieldName, keyId]),
    'utf8'
  );
}

function encryptCheckoutField({ plaintext, paymentId, bookingId, providerOrderId, fieldName, keyRing }) {
  if (!keyRing) {
    throw new Error('Checkout key ring is required');
  }
  const keyId = keyRing.activeKeyId;
  const keyBuf = keyRing.getKey(keyId);
  const kidBuf = Buffer.from(keyId, 'ascii');
  const nonce = crypto.randomBytes(NONCE_BYTES);
  const aad = buildCheckoutAad({ paymentId, bookingId, providerOrderId, fieldName, keyId });

  const cipher = crypto.createCipheriv('aes-256-gcm', keyBuf, nonce, { authTagLength: TAG_BYTES });
  cipher.setAAD(aad);
  const ciphertext = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  const header = Buffer.alloc(2 + kidBuf.length);
  header[0] = ENVELOPE_VERSION;
  header[1] = kidBuf.length;
  kidBuf.copy(header, 2);

  const envelope = Buffer.concat([header, nonce, tag, ciphertext]);
  if (envelope.length > 4096) {
    throw new AppError({
      code: 'UPSTREAM_INVALID_RESPONSE',
      message: 'Ukuran ciphertext checkout melebihi batas penyimpanan.',
      statusCode: 502,
      retryable: false
    });
  }
  return envelope;
}

function decryptCheckoutField({ envelope, paymentId, bookingId, providerOrderId, fieldName, keyRing }) {
  if (!Buffer.isBuffer(envelope) || !keyRing || envelope.length < 2 + 1 + NONCE_BYTES + TAG_BYTES + 1) {
    throw new AppError({
      code: 'CHECKOUT_DECRYPT_FAILED',
      message: 'Gagal memverifikasi data checkout terenkripsi.',
      statusCode: 503,
      retryable: false
    });
  }

  const version = envelope[0];
  const kidLen = envelope[1];
  if (version !== ENVELOPE_VERSION || kidLen < 1 || kidLen > 64) {
    throw new AppError({
      code: 'CHECKOUT_DECRYPT_FAILED',
      message: 'Versi atau metadata envelope checkout tidak valid.',
      statusCode: 503,
      retryable: false
    });
  }

  const minLen = 2 + kidLen + NONCE_BYTES + TAG_BYTES + 1;
  if (envelope.length < minLen) {
    throw new AppError({
      code: 'CHECKOUT_DECRYPT_FAILED',
      message: 'Envelope checkout terpotong.',
      statusCode: 503,
      retryable: false
    });
  }

  const keyId = envelope.subarray(2, 2 + kidLen).toString('ascii');
  const keyBuf = keyRing.getKey(keyId);
  if (!keyBuf) {
    throw new AppError({
      code: 'CHECKOUT_DECRYPT_FAILED',
      message: 'Kunci dekripsi checkout tidak tersedia.',
      statusCode: 503,
      retryable: false
    });
  }

  const nonceStart = 2 + kidLen;
  const tagStart = nonceStart + NONCE_BYTES;
  const ctStart = tagStart + TAG_BYTES;
  const nonce = envelope.subarray(nonceStart, tagStart);
  const tag = envelope.subarray(tagStart, ctStart);
  const ciphertext = envelope.subarray(ctStart);

  try {
    const aad = buildCheckoutAad({ paymentId, bookingId, providerOrderId, fieldName, keyId });
    const decipher = crypto.createDecipheriv('aes-256-gcm', keyBuf, nonce, { authTagLength: TAG_BYTES });
    decipher.setAAD(aad);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch (_err) {
    throw new AppError({
      code: 'CHECKOUT_DECRYPT_FAILED',
      message: 'Autentikasi data checkout terenkripsi gagal.',
      statusCode: 503,
      retryable: false
    });
  }
}

module.exports = {
  ENVELOPE_VERSION,
  createCheckoutKeyRing,
  loadCheckoutKeyRingFromFile,
  encryptCheckoutField,
  decryptCheckoutField
};
