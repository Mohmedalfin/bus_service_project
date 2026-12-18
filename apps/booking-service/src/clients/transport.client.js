const { AppError } = require('@travel-booking/shared-utils');
const { sendSignedInternalRequest } = require('../utils/internal-http');

function createTransportClient({ transportServiceUrl, timeoutMs = 3000, serviceSigningKey, serviceAssertionTtlSeconds = 60 }) {
  async function holdSeats(command, context) {
    const res = await sendSignedInternalRequest({
      origin: transportServiceUrl,
      audience: 'transport-service',
      scope: 'INT-07',
      method: 'POST',
      targetPath: '/internal/v1/reservations/hold',
      bodyObject: command,
      serviceSigningKey,
      serviceAssertionTtlSeconds,
      timeoutMs,
      context
    });
    if (res.statusCode === 200 && res.json && res.json.data) {
      return res.json.data;
    }
    if (res.statusCode === 409 && res.json && res.json.error && res.json.error.code === 'IDEMPOTENCY_CONFLICT') {
      throw new AppError({ code: 'IDEMPOTENCY_CONFLICT', message: 'Konflik idempotency operasi hold.', statusCode: 409, retryable: false });
    }
    throw new AppError({
      code: res.statusCode >= 500 ? 'UPSTREAM_UNAVAILABLE' : 'UPSTREAM_INVALID_RESPONSE',
      message: 'Respons hold dari Transport Service tidak valid.',
      statusCode: res.statusCode >= 500 ? 503 : 502,
      retryable: res.statusCode >= 500
    });
  }

  async function lookupSeatOperation({ operationId, bookingId, context }) {
    const res = await sendSignedInternalRequest({
      origin: transportServiceUrl,
      audience: 'transport-service',
      scope: 'INT-08',
      method: 'GET',
      targetPath: `/internal/v1/seat-operations/${operationId}?booking_id=${bookingId}`,
      serviceSigningKey,
      serviceAssertionTtlSeconds,
      timeoutMs,
      context
    });
    if (res.statusCode === 404) {
      return null;
    }
    if (res.statusCode === 200 && res.json && res.json.data) {
      return res.json.data;
    }
    throw new AppError({
      code: 'UPSTREAM_UNAVAILABLE',
      message: 'Gagal membaca bukti operasi kursi dari Transport Service.',
      statusCode: 503,
      retryable: true
    });
  }

  async function lookupReservation({ reservationId, bookingId, context }) {
    const res = await sendSignedInternalRequest({
      origin: transportServiceUrl,
      audience: 'transport-service',
      scope: 'INT-09',
      method: 'GET',
      targetPath: `/internal/v1/reservations/${reservationId}?booking_id=${bookingId}`,
      serviceSigningKey,
      serviceAssertionTtlSeconds,
      timeoutMs,
      context
    });
    if (res.statusCode === 404) {
      return null;
    }
    if (res.statusCode === 200 && res.json && res.json.data) {
      return res.json.data;
    }
    throw new AppError({
      code: 'UPSTREAM_UNAVAILABLE',
      message: 'Gagal membaca bukti reservasi dari Transport Service.',
      statusCode: 503,
      retryable: true
    });
  }

  async function finalizeReservation(reservationId, command, context) {
    const res = await sendSignedInternalRequest({
      origin: transportServiceUrl,
      audience: 'transport-service',
      scope: 'INT-10',
      method: 'POST',
      targetPath: `/internal/v1/reservations/${reservationId}/finalize`,
      bodyObject: command,
      serviceSigningKey,
      serviceAssertionTtlSeconds,
      timeoutMs,
      context
    });
    if (res.statusCode === 200 && res.json && res.json.data) {
      return res.json.data;
    }
    throw new AppError({
      code: res.statusCode >= 500 ? 'UPSTREAM_UNAVAILABLE' : 'UPSTREAM_INVALID_RESPONSE',
      message: 'Respons finalisasi dari Transport Service tidak valid.',
      statusCode: res.statusCode >= 500 ? 503 : 502,
      retryable: res.statusCode >= 500
    });
  }

  async function releaseReservation(reservationId, command, context) {
    const res = await sendSignedInternalRequest({
      origin: transportServiceUrl,
      audience: 'transport-service',
      scope: 'INT-11',
      method: 'POST',
      targetPath: `/internal/v1/reservations/${reservationId}/release`,
      bodyObject: command,
      serviceSigningKey,
      serviceAssertionTtlSeconds,
      timeoutMs,
      context
    });
    if (res.statusCode === 200 && res.json && res.json.data) {
      return res.json.data;
    }
    throw new AppError({
      code: res.statusCode >= 500 ? 'UPSTREAM_UNAVAILABLE' : 'UPSTREAM_INVALID_RESPONSE',
      message: 'Respons release dari Transport Service tidak valid.',
      statusCode: res.statusCode >= 500 ? 503 : 502,
      retryable: res.statusCode >= 500
    });
  }

  return Object.freeze({
    holdSeats,
    lookupSeatOperation,
    lookupReservation,
    finalizeReservation,
    releaseReservation
  });
}

module.exports = { createTransportClient };
