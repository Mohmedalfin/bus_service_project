const { AppError } = require('@travel-booking/shared-utils');
const { sendSignedInternalRequest } = require('../utils/internal-http');

function createPaymentClient({
  paymentServiceUrl,
  paymentEnabled = false,
  timeoutMs = 3000,
  serviceSigningKey,
  serviceAssertionTtlSeconds = 60
}) {
  function assertEnabled() {
    if (!paymentEnabled) {
      throw new AppError({
        code: 'DEPENDENCY_NOT_ACTIVATED',
        message: 'Payment Service belum diaktifkan (Phase 06).',
        statusCode: 503,
        retryable: true
      });
    }
  }

  async function closeBookingFence(bookingId, command, context) {
    assertEnabled();
    const res = await sendSignedInternalRequest({
      origin: paymentServiceUrl,
      audience: 'payment-service',
      scope: 'INT-21',
      method: 'POST',
      targetPath: `/internal/v1/bookings/${bookingId}/close`,
      bodyObject: command,
      serviceSigningKey,
      serviceAssertionTtlSeconds,
      timeoutMs,
      context
    });
    if ((res.statusCode === 200 || res.statusCode === 202) && res.json && res.json.data) {
      return res.json.data;
    }
    throw new AppError({ code: 'UPSTREAM_UNAVAILABLE', message: 'Gagal memasang payment fence.', statusCode: 503, retryable: true });
  }

  async function getCloseEvidence(bookingId, operationId, context) {
    assertEnabled();
    const res = await sendSignedInternalRequest({
      origin: paymentServiceUrl,
      audience: 'payment-service',
      scope: 'INT-22',
      method: 'GET',
      targetPath: `/internal/v1/bookings/${bookingId}/close?operation_id=${operationId}`,
      serviceSigningKey,
      serviceAssertionTtlSeconds,
      timeoutMs,
      context
    });
    if (res.statusCode === 200 && res.json && res.json.data) {
      return res.json.data;
    }
    throw new AppError({ code: 'UPSTREAM_UNAVAILABLE', message: 'Gagal membaca bukti penutupan pembayaran.', statusCode: 503, retryable: true });
  }

  async function createReconciliationCase(bookingId, command, context) {
    assertEnabled();
    const res = await sendSignedInternalRequest({
      origin: paymentServiceUrl,
      audience: 'payment-service',
      scope: 'INT-33',
      method: 'POST',
      targetPath: `/internal/v1/bookings/${bookingId}/reconciliation-cases`,
      bodyObject: command,
      serviceSigningKey,
      serviceAssertionTtlSeconds,
      timeoutMs,
      context
    });
    if ((res.statusCode === 200 || res.statusCode === 201) && res.json && res.json.data) {
      return res.json.data;
    }
    if ([400, 404, 409, 422].includes(res.statusCode)) {
      throw new AppError({ code: 'CASE_REJECTED', message: 'Payment Service menolak kasus pembayaran.', statusCode: 409, retryable: false });
    }
    throw new AppError({ code: 'UPSTREAM_UNAVAILABLE', message: 'Gagal mencatat kasus pembayaran.', statusCode: 503, retryable: true });
  }

  return Object.freeze({
    isEnabled: () => Boolean(paymentEnabled),
    closeBookingFence,
    getCloseEvidence,
    createReconciliationCase
  });
}

function createTicketClient({
  ticketServiceUrl,
  ticketEnabled = false,
  timeoutMs = 3000,
  serviceSigningKey,
  serviceAssertionTtlSeconds = 60
}) {
  function assertEnabled() {
    if (!ticketEnabled) {
      throw new AppError({
        code: 'DEPENDENCY_NOT_ACTIVATED',
        message: 'Ticket Service belum diaktifkan (Phase 07).',
        statusCode: 503,
        retryable: true
      });
    }
  }

  async function issueTickets(command, context) {
    assertEnabled();
    const res = await sendSignedInternalRequest({
      origin: ticketServiceUrl,
      audience: 'ticket-service',
      scope: 'INT-26',
      method: 'POST',
      targetPath: '/internal/v1/issuances',
      bodyObject: command,
      serviceSigningKey,
      serviceAssertionTtlSeconds,
      timeoutMs,
      context
    });
    if ((res.statusCode === 200 || res.statusCode === 201) && res.json && res.json.data) {
      return res.json.data;
    }
    throw new AppError({ code: 'UPSTREAM_UNAVAILABLE', message: 'Gagal menerbitkan tiket.', statusCode: 503, retryable: true });
  }

  async function lookupIssuanceReceipt({ operationId, bookingId, context }) {
    assertEnabled();
    const res = await sendSignedInternalRequest({
      origin: ticketServiceUrl,
      audience: 'ticket-service',
      scope: 'INT-27',
      method: 'GET',
      targetPath: `/internal/v1/issuances/${operationId}?booking_id=${bookingId}`,
      serviceSigningKey,
      serviceAssertionTtlSeconds,
      timeoutMs,
      context
    });
    if (res.statusCode === 200 && res.json && res.json.data) {
      return res.json.data;
    }
    if (res.statusCode === 404) {
      return null;
    }
    throw new AppError({ code: 'UPSTREAM_UNAVAILABLE', message: 'Gagal membaca tanda terima penerbitan tiket.', statusCode: 503, retryable: true });
  }

  return Object.freeze({
    isEnabled: () => Boolean(ticketEnabled),
    issueTickets,
    lookupIssuanceReceipt
  });
}

module.exports = {
  createPaymentClient,
  createTicketClient
};
