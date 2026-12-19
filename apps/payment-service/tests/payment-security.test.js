const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { loadConfig } = require('../src/config/env');
const {
  createCheckoutKeyRing,
  encryptCheckoutField,
  decryptCheckoutField
} = require('../src/security/checkout-crypto');
const {
  parseExactIntegerIdr,
  verifyMidtransSignature,
  validateCheckoutUrl
} = require('../src/clients/midtrans.client');
const { normalizeMidtransStatus } = require('../src/services/fact-normalizer.service');

test('P06-T02: production MIDTRANS_ENV or non-sandbox host refused at startup', () => {
  assert.throws(() => loadConfig({
    loadEnvFile: false,
    env: { NODE_ENV: 'development', HOST: '127.0.0.1', PORT: '3005', MIDTRANS_ENV: 'production' }
  }), { name: 'ConfigError' });

  assert.throws(() => loadConfig({
    loadEnvFile: false,
    env: { NODE_ENV: 'development', HOST: '127.0.0.1', PORT: '3005', MIDTRANS_SNAP_ORIGIN: 'https://app.midtrans.com' }
  }), { name: 'ConfigError' });
});

test('P06-T23 & P06-T63: AES-256-GCM checkout encryption supports rotation and rejects tamper/wrong AAD', () => {
  const k1 = crypto.randomBytes(32);
  const k2 = crypto.randomBytes(32);
  const ringV1 = createCheckoutKeyRing({ keysByKid: { k1 }, activeKeyId: 'k1' });
  const ringV2 = createCheckoutKeyRing({ keysByKid: { k1, k2 }, activeKeyId: 'k2' });

  const paymentId = crypto.randomUUID();
  const bookingId = crypto.randomUUID();
  const orderId = `BKG-${bookingId}`;
  const url = 'https://app.sandbox.midtrans.com/snap/v4/redirection/demo-token';

  const env1 = encryptCheckoutField({
    plaintext: url,
    paymentId,
    bookingId,
    providerOrderId: orderId,
    fieldName: 'checkout_url',
    keyRing: ringV1
  });

  // Decrypt succeeds with rotated ring containing old key k1
  assert.equal(decryptCheckoutField({
    envelope: env1,
    paymentId,
    bookingId,
    providerOrderId: orderId,
    fieldName: 'checkout_url',
    keyRing: ringV2
  }), url);

  // Wrong AAD (fieldName mismatch) fails closed
  assert.throws(() => decryptCheckoutField({
    envelope: env1,
    paymentId,
    bookingId,
    providerOrderId: orderId,
    fieldName: 'checkout_token',
    keyRing: ringV2
  }), { code: 'CHECKOUT_DECRYPT_FAILED' });

  // Tampered ciphertext byte fails closed
  const tampered = Buffer.from(env1);
  tampered[tampered.length - 1] ^= 0xff;
  assert.throws(() => decryptCheckoutField({
    envelope: tampered,
    paymentId,
    bookingId,
    providerOrderId: orderId,
    fieldName: 'checkout_url',
    keyRing: ringV2
  }), { code: 'CHECKOUT_DECRYPT_FAILED' });
});

test('P06-T22/T27/T28: Midtrans signature exact decimal string, non-fallback secret, IDR integer & URL allowlist', () => {
  const secret = 'test-signature-secret-only';
  const orderId = 'BKG-11111111-1111-4111-8111-111111111111';
  const sig = crypto.createHash('sha512').update(`${orderId}200250000.00${secret}`, 'utf8').digest('hex');

  assert.equal(verifyMidtransSignature({
    orderId,
    statusCode: '200',
    grossAmount: '250000.00',
    signatureKey: sig,
    signatureSecretKey: secret
  }), true);

  // Normalized "250000" does not match signature over "250000.00"
  assert.equal(verifyMidtransSignature({
    orderId,
    statusCode: '200',
    grossAmount: '250000',
    signatureKey: sig,
    signatureSecretKey: secret
  }), false);

  // Different key (e.g. Server Key) rejected
  assert.equal(verifyMidtransSignature({
    orderId,
    statusCode: '200',
    grossAmount: '250000.00',
    signatureKey: sig,
    signatureSecretKey: 'SB-Mid-server-wrong-key'
  }), false);

  assert.equal(parseExactIntegerIdr('250000.00'), 250000);
  assert.equal(parseExactIntegerIdr('250000.50'), null);
  assert.equal(validateCheckoutUrl('https://app.sandbox.midtrans.com/snap/v4/redirection/abc', 'development') !== null, true);
  assert.equal(validateCheckoutUrl('https://evil.example.com/phish', 'development'), null);
});

test('P06-T32/T38/T66: status normalizer handles fraud challenge, missing settlement_time, and post-success refund', () => {
  const challenge = normalizeMidtransStatus({
    order_id: 'BKG-1',
    transaction_status: 'capture',
    fraud_status: 'challenge',
    gross_amount: '150000.00'
  });
  assert.equal(challenge.internalStatus, 'UNKNOWN');

  const noPaidTime = normalizeMidtransStatus({
    order_id: 'BKG-1',
    transaction_status: 'settlement',
    gross_amount: '150000.00',
    transaction_time: '2026-12-20 08:00:00'
  });
  assert.equal(noPaidTime.internalStatus, 'SUCCESS');
  assert.equal(noPaidTime.paidAt, null);

  const refund = normalizeMidtransStatus({
    order_id: 'BKG-1',
    transaction_status: 'refund',
    gross_amount: '150000.00'
  });
  assert.equal(refund.isPostSuccessAnomaly, true);
});
