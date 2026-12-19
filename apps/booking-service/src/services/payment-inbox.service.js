const crypto = require('node:crypto');
const { AppError, formatUtcTimestamp, parseMoneyBigInt } = require('@travel-booking/shared-utils');
const bookingRepo = require('../repositories/booking.repository');
const opRepo = require('../repositories/operation.repository');
const inboxRepo = require('../repositories/payment-inbox.repository');
const jobRepo = require('../repositories/recovery-job.repository');
const { applyBookingTransition } = require('./booking-state.service');
const { mysqlUtcToEpochMicros } = require('../utils/time');

function computeDeliveryFingerprint(delivery) {
  return crypto.createHash('sha256').update(JSON.stringify({
    v: 1,
    event_id: delivery.eventId,
    fact: delivery.fact,
    payment_case_id: delivery.paymentCaseId,
    reason_code: delivery.reasonCode
  }), 'utf8').digest();
}

function buffersEqual(a, b) {
  if (!Buffer.isBuffer(a) || !Buffer.isBuffer(b) || a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

function createPaymentInboxService({ db }) {
  async function processPaymentDelivery({ delivery, caller, context = null }) {
    const fingerprint = computeDeliveryFingerprint(delivery);

    // Fast path idempotency replay check.
    const existingPre = await db.withConnection((conn) => inboxRepo.findByEventId(conn, delivery.eventId));
    if (existingPre) {
      if (!buffersEqual(existingPre.fingerprint, fingerprint)) {
        throw new AppError({
          code: 'IDEMPOTENCY_CONFLICT',
          message: 'event_id sudah diproses dengan payload berbeda.',
          statusCode: 409,
          retryable: false
        });
      }
      return inboxRepo.toInboxReceiptDto(existingPre);
    }

    try {
      return await db.withTransaction(async (conn) => {
        const nowUtc = await bookingRepo.getDbUtcNow(conn);
        const booking = await bookingRepo.findByIdForUpdate(conn, delivery.fact.booking_id);

        const existingInTx = await inboxRepo.findByEventId(conn, delivery.eventId);
        if (existingInTx) {
          if (!buffersEqual(existingInTx.fingerprint, fingerprint)) {
            throw new AppError({
              code: 'IDEMPOTENCY_CONFLICT',
              message: 'event_id sudah diproses dengan payload berbeda.',
              statusCode: 409,
              retryable: false
            });
          }
          return inboxRepo.toInboxReceiptDto(existingInTx);
        }

        const recordAndReturn = async ({ matchedBookingId, outcome, resultCode }) => {
          const row = await inboxRepo.insertInboxEvent(conn, {
            eventId: delivery.eventId,
            claimedBookingId: delivery.fact.booking_id,
            bookingId: matchedBookingId,
            paymentId: delivery.fact.payment_id,
            fingerprint,
            outcome,
            resultCode,
            receivedAt: nowUtc,
            evidence: {
              fact: delivery.fact,
              payment_case_id: delivery.paymentCaseId,
              reason_code: delivery.reasonCode
            }
          });
          return inboxRepo.toInboxReceiptDto(row);
        };

        if (!booking) {
          return recordAndReturn({ matchedBookingId: null, outcome: 'NEEDS_REVIEW', resultCode: 'BOOKING_NOT_FOUND' });
        }

        const fact = delivery.fact;
        const expectedTotal = booking.total_amount === null ? null : parseMoneyBigInt(booking.total_amount, 'total_amount');
        if (
          fact.reservation_id !== booking.reservation_id ||
          fact.currency !== booking.currency ||
          expectedTotal === null ||
          fact.amount !== expectedTotal ||
          (booking.payment_id && booking.payment_id !== fact.payment_id)
        ) {
          return recordAndReturn({ matchedBookingId: booking.id, outcome: 'NEEDS_REVIEW', resultCode: 'FACT_MISMATCH' });
        }

        // Check monotonic fact_version against previously applied inbox events for this booking.
        const appliedEvents = await inboxRepo.listAppliedForBooking(conn, booking.id);
        let maxVersion = 0;
        for (const ev of appliedEvents) {
          const parsed = bookingRepo.parseJsonColumn(ev.evidence);
          const v = parsed && parsed.fact ? Number(parsed.fact.fact_version || 0) : 0;
          if (v > maxVersion) {
            maxVersion = v;
          }
        }
        if (fact.fact_version < maxVersion) {
          return recordAndReturn({ matchedBookingId: booking.id, outcome: 'IGNORED_STALE', resultCode: 'STALE_FACT_VERSION' });
        }

        // Non-terminal statuses (INITIATING, PENDING, UNKNOWN) do not confirm booking.
        if (fact.status === 'INITIATING' || fact.status === 'PENDING' || fact.status === 'UNKNOWN') {
          return recordAndReturn({ matchedBookingId: booking.id, outcome: 'APPLIED', resultCode: `RECORDED_${fact.status}` });
        }

        // Definitive non-success (FAILED / EXPIRED / CANCELLED): begin CLOSING if PENDING_PAYMENT.
        if (fact.status === 'FAILED' || fact.status === 'EXPIRED' || fact.status === 'CANCELLED') {
          if (booking.status === 'PENDING_PAYMENT') {
            const existingCloseOp = await opRepo.findByBookingAndType(conn, {
              bookingId: booking.id,
              operationType: 'PAYMENT_CLOSE'
            });
            const closeOpId = existingCloseOp ? existingCloseOp.id : crypto.randomUUID();
            if (!existingCloseOp) {
              const closePayload = { schema_version: 1, operation_id: closeOpId, reason: 'PAYMENT_FAILED' };
              await opRepo.insertPlanned(conn, {
                id: closeOpId,
                bookingId: booking.id,
                operationType: 'PAYMENT_CLOSE',
                requestFingerprint: crypto.createHash('sha256').update(JSON.stringify(closePayload)).digest(),
                requestPayload: closePayload,
                nowUtc
              });
            }
            await applyBookingTransition(conn, {
              booking,
              toStatus: 'CLOSING',
              extraSets: ['close_reason = ?'],
              extraParams: ['PAYMENT_FAILED'],
              eventType: 'PAYMENT_FAILED_CLOSING',
              operationId: closeOpId,
              actorService: caller,
              requestId: context ? context.requestId : 'inbox',
              details: { payment_status: fact.status },
              nowUtc
            });
            await jobRepo.insertJobIfAbsent(conn, {
              jobType: 'CLOSE_BOOKING',
              resourceId: booking.id,
              operationId: closeOpId,
              dedupeKey: jobRepo.computeDedupeKey(['CLOSE_BOOKING', booking.id, closeOpId]),
              payload: { booking_id: booking.id, operation_id: closeOpId },
              nowUtc
            });
          }
          return recordAndReturn({ matchedBookingId: booking.id, outcome: 'APPLIED', resultCode: `RECORDED_${fact.status}` });
        }

        // Verified SUCCESS path
        if (fact.status === 'SUCCESS') {
          if (booking.status === 'CONFIRMED') {
            return recordAndReturn({ matchedBookingId: booking.id, outcome: 'IGNORED_STALE', resultCode: 'ALREADY_CONFIRMED' });
          }

          if (!fact.verified_at || !fact.paid_at) {
            return recordAndReturn({ matchedBookingId: booking.id, outcome: 'NEEDS_REVIEW', resultCode: 'PAYMENT_TIME_UNVERIFIED' });
          }

          const paidLate = mysqlUtcToEpochMicros(fact.paid_at) > mysqlUtcToEpochMicros(booking.expires_at);
          const tripDeparted = mysqlUtcToEpochMicros(nowUtc) >= mysqlUtcToEpochMicros(booking.departure_at);

          if (
            booking.status === 'EXPIRED' ||
            booking.status === 'CANCELLED' ||
            booking.status === 'FAILED' ||
            paidLate ||
            tripDeparted
          ) {
            const exceptionReason = paidLate
              ? 'LATE_PAYMENT'
              : (tripDeparted ? 'TRIP_DEPARTED' : 'SEAT_OWNERSHIP_LOST');
            if (booking.status !== 'PAYMENT_EXCEPTION') {
              await applyBookingTransition(conn, {
                booking,
                toStatus: 'PAYMENT_EXCEPTION',
                extraSets: ['payment_id = COALESCE(payment_id, ?)', 'verified_paid_at = ?', 'exception_reason = ?', 'payment_case_id = COALESCE(payment_case_id, ?)'],
                extraParams: [fact.payment_id, fact.paid_at, exceptionReason, delivery.paymentCaseId],
                eventType: 'PAYMENT_EXCEPTION_RECORDED',
                actorService: caller,
                requestId: context ? context.requestId : 'inbox',
                details: { exception_reason: exceptionReason },
                nowUtc
              });
            }
            return recordAndReturn({ matchedBookingId: booking.id, outcome: 'APPLIED', resultCode: exceptionReason });
          }

          if (booking.status === 'PENDING_PAYMENT' || booking.status === 'CLOSING') {
            const existingFin = await opRepo.findByBookingAndType(conn, {
              bookingId: booking.id,
              operationType: 'FINALIZE'
            });
            const finOpId = existingFin ? existingFin.id : crypto.randomUUID();
            const wireFact = {
              ...fact,
              verified_at: formatUtcTimestamp(fact.verified_at),
              paid_at: formatUtcTimestamp(fact.paid_at)
            };
            if (!existingFin) {
              const finalizeCommand = {
                schema_version: 1,
                operation_id: finOpId,
                booking_id: booking.id,
                schedule_id: booking.schedule_id,
                payment_fact: wireFact
              };
              await opRepo.insertPlanned(conn, {
                id: finOpId,
                bookingId: booking.id,
                operationType: 'FINALIZE',
                requestFingerprint: crypto.createHash('sha256').update(JSON.stringify(finalizeCommand)).digest(),
                requestPayload: finalizeCommand,
                nowUtc
              });
            }
            await applyBookingTransition(conn, {
              booking,
              toStatus: 'CONFIRMING',
              extraSets: ['payment_id = ?', 'verified_paid_at = ?'],
              extraParams: [fact.payment_id, fact.paid_at],
              eventType: 'PAYMENT_SUCCESS_CONFIRMING',
              operationId: finOpId,
              actorService: caller,
              requestId: context ? context.requestId : 'inbox',
              details: { payment_id: fact.payment_id },
              nowUtc
            });
            await jobRepo.insertJobIfAbsent(conn, {
              jobType: 'FINALIZE_SEATS',
              resourceId: booking.id,
              operationId: finOpId,
              dedupeKey: jobRepo.computeDedupeKey(['FINALIZE_SEATS', booking.id, finOpId]),
              payload: { booking_id: booking.id, operation_id: finOpId },
              nowUtc
            });
            return recordAndReturn({ matchedBookingId: booking.id, outcome: 'APPLIED', resultCode: 'CONFIRMING_SCHEDULED' });
          }

          return recordAndReturn({ matchedBookingId: booking.id, outcome: 'IGNORED_STALE', resultCode: 'NO_OP_STATE' });
        }

        return recordAndReturn({ matchedBookingId: booking.id, outcome: 'NEEDS_REVIEW', resultCode: 'UNHANDLED_STATUS' });
      });
    } catch (err) {
      if (err && err.code === 'ER_DUP_ENTRY') {
        const raced = await db.withConnection((conn) => inboxRepo.findByEventId(conn, delivery.eventId));
        if (raced) {
          if (!buffersEqual(raced.fingerprint, fingerprint)) {
            throw new AppError({
              code: 'IDEMPOTENCY_CONFLICT',
              message: 'event_id sudah diproses dengan payload berbeda.',
              statusCode: 409,
              retryable: false
            });
          }
          return inboxRepo.toInboxReceiptDto(raced);
        }
      }
      throw err;
    }
  }

  return Object.freeze({ processPaymentDelivery });
}

module.exports = { createPaymentInboxService };
