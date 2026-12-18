const crypto = require('node:crypto');
const { formatUtcTimestamp, parseMoneyBigInt } = require('@travel-booking/shared-utils');
const { parseExactIntegerIdr } = require('../clients/midtrans.client');
const { parseProviderTimestampToMysqlUtc } = require('../utils/time');

function normalizeMidtransStatus(raw) {
  const providerStatus = typeof raw.transaction_status === 'string'
    ? raw.transaction_status.trim().toLowerCase()
    : '';
  const fraudStatus = typeof raw.fraud_status === 'string'
    ? raw.fraud_status.trim().toLowerCase()
    : null;
  const currency = typeof raw.currency === 'string' && raw.currency.trim() !== ''
    ? raw.currency.trim().toUpperCase()
    : 'IDR';
  const amount = parseExactIntegerIdr(raw.gross_amount);
  const transactionId = typeof raw.transaction_id === 'string' && raw.transaction_id.trim() !== ''
    ? raw.transaction_id.trim().slice(0, 128)
    : null;

  // Never treat transaction_time automatically as paid_at; require settlement_time (or explicit paid_at).
  const paidAt = parseProviderTimestampToMysqlUtc(raw.settlement_time || null);

  let internalStatus = 'UNKNOWN';
  let isPostSuccessAnomaly = false;

  if (providerStatus === 'settlement') {
    internalStatus = fraudStatus && fraudStatus !== 'accept' ? 'UNKNOWN' : 'SUCCESS';
  } else if (providerStatus === 'capture') {
    internalStatus = fraudStatus === 'accept' ? 'SUCCESS' : 'UNKNOWN';
  } else if (providerStatus === 'pending') {
    internalStatus = 'PENDING';
  } else if (providerStatus === 'deny' || providerStatus === 'failure') {
    internalStatus = 'FAILED';
  } else if (providerStatus === 'expire') {
    internalStatus = 'EXPIRED';
  } else if (providerStatus === 'cancel') {
    internalStatus = 'CANCELLED';
  } else if (providerStatus === 'refund' || providerStatus === 'partial_refund' || providerStatus === 'chargeback') {
    internalStatus = 'UNKNOWN';
    isPostSuccessAnomaly = true;
  }

  return {
    providerOrderId: typeof raw.order_id === 'string' ? raw.order_id.trim() : '',
    providerStatus: providerStatus || 'unknown',
    fraudStatus,
    providerTransactionId: transactionId,
    amount,
    currency,
    paidAt,
    internalStatus,
    isPostSuccessAnomaly
  };
}

function computeObservationKey({ providerOrderId, providerTransactionId, providerStatus, amount, currency, paidAt }) {
  return crypto.createHash('sha256').update(JSON.stringify({
    v: 1,
    provider_order_id: providerOrderId,
    provider_transaction_id: providerTransactionId || null,
    provider_status: providerStatus,
    amount,
    currency,
    paid_at: paidAt || null
  }), 'utf8').digest();
}

function buildPaymentFactFromAttempt({ attempt, observationId, factVersion, status, paidAt, verifiedAt, providerStatus }) {
  return {
    schema_version: 1,
    payment_id: attempt.id,
    booking_id: attempt.booking_id,
    reservation_id: attempt.reservation_id,
    provider_order_id: attempt.provider_order_id,
    amount: parseMoneyBigInt(attempt.amount, 'amount'),
    currency: attempt.currency,
    status,
    fact_version: Number(factVersion),
    observation_id: observationId,
    verified_at: verifiedAt ? formatUtcTimestamp(verifiedAt) : null,
    paid_at: paidAt ? formatUtcTimestamp(paidAt) : null,
    provider_status: providerStatus || null
  };
}

function buildPaymentDelivery({ observationId, fact, paymentCaseId = null, reasonCode = null }) {
  return {
    schema_version: 1,
    event_id: observationId,
    fact,
    payment_case_id: paymentCaseId,
    reason_code: reasonCode
  };
}

module.exports = {
  normalizeMidtransStatus,
  computeObservationKey,
  buildPaymentFactFromAttempt,
  buildPaymentDelivery
};
