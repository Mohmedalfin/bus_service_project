const { AppError } = require('@travel-booking/shared-utils');
const bookingRepo = require('../repositories/booking.repository');
const eventRepo = require('../repositories/event.repository');

const ALLOWED_TRANSITIONS = Object.freeze({
  CREATING: new Set(['PENDING_PAYMENT', 'FAILED', 'CLOSING']),
  PENDING_PAYMENT: new Set(['CONFIRMING', 'CLOSING']),
  CLOSING: new Set(['CONFIRMING', 'EXPIRED', 'CANCELLED', 'FAILED', 'PAYMENT_EXCEPTION']),
  CONFIRMING: new Set(['CONFIRMED', 'PAYMENT_EXCEPTION']),
  CONFIRMED: new Set([]),
  EXPIRED: new Set(['PAYMENT_EXCEPTION']),
  CANCELLED: new Set(['PAYMENT_EXCEPTION']),
  FAILED: new Set(['PAYMENT_EXCEPTION']),
  PAYMENT_EXCEPTION: new Set([])
});

function canTransition(fromStatus, toStatus) {
  const allowed = ALLOWED_TRANSITIONS[fromStatus];
  return Boolean(allowed && allowed.has(toStatus));
}

async function applyBookingTransition(conn, {
  booking,
  toStatus,
  extraSets = [],
  extraParams = [],
  eventType,
  operationId = null,
  actorUserId = null,
  actorService = 'booking-service',
  requestId = 'system',
  details = null,
  nowUtc
}) {
  if (!canTransition(booking.status, toStatus)) {
    throw new AppError({
      code: 'INVALID_STATE',
      message: `Transisi booking dari ${booking.status} ke ${toStatus} tidak diizinkan.`,
      statusCode: 409,
      retryable: false
    });
  }

  const expectedVersion = Number(booking.state_version);
  const ok = await bookingRepo.updateBookingWithVersion(conn, {
    id: booking.id,
    expectedVersion,
    sets: ['status = ?', ...extraSets],
    params: [toStatus, ...extraParams],
    nowUtc
  });
  if (!ok) {
    throw new AppError({
      code: 'CONFLICT',
      message: 'State booking berubah secara konkuren.',
      statusCode: 409,
      retryable: true
    });
  }

  await eventRepo.insertEvent(conn, {
    bookingId: booking.id,
    eventType,
    fromStatus: booking.status,
    toStatus,
    stateVersion: expectedVersion + 1,
    operationId,
    actorUserId,
    actorService,
    requestId,
    details,
    createdAt: nowUtc
  });

  return bookingRepo.findById(conn, booking.id);
}

module.exports = {
  ALLOWED_TRANSITIONS,
  canTransition,
  applyBookingTransition
};
