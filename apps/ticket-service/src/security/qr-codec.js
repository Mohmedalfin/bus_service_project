const crypto = require('node:crypto');

const CANONICAL_QR_REGEX = /^[A-Za-z0-9_-]{43}$/;
const TICKET_NUMBER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateQrBytes() {
  return crypto.randomBytes(32);
}

function encodeQr(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length !== 32) {
    throw new RangeError('QR identifier must be exactly 32 bytes');
  }
  return buffer.toString('base64url');
}

// Strict canonical base64url decoder: rejects non-canonical tail bits, padding, trimming, or wrong length.
function decodeCanonicalQr(raw) {
  if (typeof raw !== 'string' || !CANONICAL_QR_REGEX.test(raw)) {
    return null;
  }
  const buf = Buffer.from(raw, 'base64url');
  if (buf.length !== 32) {
    return null;
  }
  if (buf.toString('base64url') !== raw) {
    return null;
  }
  return buf;
}

function generateTicketNumber() {
  const bytes = crypto.randomBytes(12);
  let suffix = '';
  for (let i = 0; i < bytes.length; i += 1) {
    suffix += TICKET_NUMBER_ALPHABET[bytes[i] % TICKET_NUMBER_ALPHABET.length];
  }
  return `TKT-${suffix}`;
}

module.exports = {
  CANONICAL_QR_REGEX,
  generateQrBytes,
  encodeQr,
  decodeCanonicalQr,
  generateTicketNumber
};
