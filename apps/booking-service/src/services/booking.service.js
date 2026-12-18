const crypto = require('node:crypto');
const { AppError } = require('@travel-booking/shared-utils');
const bookingRepo = require('../repositories/booking.repository');
const opRepo = require('../repositories/operation.repository');
const eventRepo = require('../repositories/event.repository');
const jobRepo = require('../repositories/recovery-job.repository');
const { applyBookingTransition } = require('./booking-state.service');

function computeBookingFingerprint({ customerId, scheduleId, expectedUnitPrice, items, contact }) {
  const canonical = JSON.stringify({
    v: 1,
    customer_id: customerId,
    schedule_id: scheduleId,
    expected_unit_price: expectedUnitPrice,
    items: items.map((i) => ({
      schedule_seat_id: i.schedule_seat_id,
      seat_label: i.seat_label,
      passenger_name: i.passenger_name
    })),
    contact: {
      name: contact.name,
      email: contact.email,
      phone: contact.phone
    }
  });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest();
}

function buffersEqual(a, b) {
  if (!Buffer.isBuffer(a) || !Buffer.isBuffer(b) || a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

function mapHoldRejectionToHttpError(resultCode) {
  switch (resultCode) {
    case 'PRICE_CHANGED':
      return new AppError({ code: 'PRICE_CHANGED', message: 'Harga jadwal telah berubah.', statusCode: 409, retryable: false });
    case 'SEAT_UNAVAILABLE':
      return new AppError({ code: 'SEAT_UNAVAILABLE', message: 'Satu atau lebih kursi tidak tersedia.', statusCode: 409, retryable: false });
    case 'SCHEDULE_NOT_BOOKABLE':
    case 'BOOKING_CUTOFF_PASSED':
      return new AppError({ code: resultCode, message: 'Jadwal tidak dapat dipesan.', statusCode: 409, retryable: false });
    case 'SCHEDULE_NOT_FOUND':
      return new AppError({ code: 'NOT_FOUND', message: 'Jadwal tidak ditemukan.', statusCode: 404, retryable: false });
    case 'SEAT_INVALID':
      return new AppError({ code: 'VALIDATION_FAILED', message: 'Kursi tidak sesuai dengan jadwal.', statusCode: 422, retryable: false });
    default:
      return new AppError({ code: resultCode || 'HOLD_REJECTED', message: 'Reservasi kursi ditolak.', statusCode: 409, retryable: false });
  }
}

function createBookingService({ db, holdService, recoveryLeaseSeconds = 60 }) {
  async function resolveReplayResponse(existingBooking, fingerprint) {
    if (!buffersEqual(existingBooking.request_fingerprint, fingerprint)) {
      throw new AppError({
        code: 'IDEMPOTENCY_CONFLICT',
        message: 'Idempotency-Key sudah digunakan untuk payload pemesanan yang berbeda.',
        statusCode: 409,
        retryable: false
      });
    }

    if (existingBooking.status === 'FAILED') {
      const holdOp = await db.withConnection((conn) =>
        opRepo.findByBookingAndType(conn, { bookingId: existingBooking.id, operationType: 'HOLD' })
      );
      if (holdOp && holdOp.status === 'REJECTED') {
        throw mapHoldRejectionToHttpError(holdOp.result_code);
      }
    }

    const statusCode = existingBooking.status === 'CREATING' || existingBooking.status === 'CLOSING' ? 202 : 200;
    return {
      statusCode,
      booking: bookingRepo.toBookingStatusDto(existingBooking)
    };
  }

  async function createBooking({ input, actor, context }) {
    const fingerprint = computeBookingFingerprint({
      customerId: actor.id,
      scheduleId: input.scheduleId,
      expectedUnitPrice: input.expectedUnitPrice,
      items: input.items,
      contact: input.contact
    });

    // Fast path idempotency replay check.
    const existing = await db.withConnection((conn) =>
      bookingRepo.findByCustomerIdempotency(conn, {
        customerId: actor.id,
        idempotencyKey: input.idempotencyKey
      })
    );
    if (existing) {
      return resolveReplayResponse(existing, fingerprint);
    }

    const bookingId = crypto.randomUUID();
    const reservationId = crypto.randomUUID();
    const holdOpId = crypto.randomUUID();
    const itemsWithIds = input.items.map((i) => ({ id: crypto.randomUUID(), ...i }));
    const holdCommand = {
      schema_version: 1,
      operation_id: holdOpId,
      booking_id: bookingId,
      reservation_id: reservationId,
      schedule_id: input.scheduleId,
      items: input.items.map((i) => ({
        schedule_seat_id: i.schedule_seat_id,
        seat_label: i.seat_label
      }))
    };
    if (input.expectedUnitPrice !== null) {
      holdCommand.expected_unit_price = input.expectedUnitPrice;
    }

    let createdJob = null;
    try {
      await db.withTransaction(async (conn) => {
        const nowUtc = await bookingRepo.getDbUtcNow(conn);
        await bookingRepo.insertCreatingBooking(conn, {
          id: bookingId,
          customerId: actor.id,
          scheduleId: input.scheduleId,
          reservationId,
          idempotencyKey: input.idempotencyKey,
          requestFingerprint: fingerprint,
          seatCount: itemsWithIds.length,
          contact: input.contact,
          nowUtc
        });
        await bookingRepo.insertBookingItems(conn, {
          bookingId,
          items: itemsWithIds,
          nowUtc
        });
        await opRepo.insertPlanned(conn, {
          id: holdOpId,
          bookingId,
          operationType: 'HOLD',
          requestFingerprint: crypto.createHash('sha256').update(JSON.stringify(holdCommand)).digest(),
          requestPayload: holdCommand,
          nowUtc
        });
        await eventRepo.insertEvent(conn, {
          bookingId,
          eventType: 'BOOKING_CREATED',
          fromStatus: null,
          toStatus: 'CREATING',
          stateVersion: 0,
          operationId: holdOpId,
          actorUserId: actor.id,
          requestId: context ? context.requestId : 'http',
          details: { schedule_id: input.scheduleId, seat_count: itemsWithIds.length },
          createdAt: nowUtc
        });
        createdJob = await jobRepo.insertJobIfAbsent(conn, {
          jobType: 'HOLD_SEATS',
          resourceId: bookingId,
          operationId: holdOpId,
          dedupeKey: jobRepo.computeDedupeKey(['HOLD_SEATS', bookingId, holdOpId]),
          payload: { booking_id: bookingId, operation_id: holdOpId },
          nowUtc
        });
      });
    } catch (err) {
      if (err && err.code === 'ER_DUP_ENTRY') {
        const raced = await db.withConnection((conn) =>
          bookingRepo.findByCustomerIdempotency(conn, {
            customerId: actor.id,
            idempotencyKey: input.idempotencyKey
          })
        );
        if (raced) {
          return resolveReplayResponse(raced, fingerprint);
        }
      }
      throw err;
    }

    // Claim HOLD_SEATS job for request-path execution (avoids racing with background worker).
    const claimedJob = await db.withTransaction(async (conn) => {
      const nowUtc = await bookingRepo.getDbUtcNow(conn);
      return jobRepo.claimSpecificJob(conn, {
        jobId: createdJob.id,
        workerId: `http:${context ? context.requestId : crypto.randomUUID()}`,
        leaseSeconds: recoveryLeaseSeconds,
        nowUtc
      });
    });

    if (!claimedJob) {
      const current = await db.withConnection((conn) => bookingRepo.findById(conn, bookingId));
      return {
        statusCode: current && current.status === 'PENDING_PAYMENT' ? 201 : 202,
        location: `/api/v1/bookings/${bookingId}/status`,
        booking: bookingRepo.toBookingStatusDto(current)
      };
    }

    const holdResult = await holdService.executeHoldJob({ job: claimedJob, context });
    if (holdResult.outcome === 'REJECTED') {
      throw mapHoldRejectionToHttpError(holdResult.resultCode);
    }

    const finalBooking = holdResult.booking || await db.withConnection((conn) => bookingRepo.findById(conn, bookingId));
    const statusCode = finalBooking.status === 'PENDING_PAYMENT' ? 201 : 202;
    return {
      statusCode,
      location: `/api/v1/bookings/${bookingId}/status`,
      booking: bookingRepo.toBookingStatusDto(finalBooking)
    };
  }

  async function getBookingStatus({ bookingId, actor }) {
    const row = await db.withConnection((conn) => bookingRepo.findById(conn, bookingId));
    if (!row) {
      throw new AppError({ code: 'NOT_FOUND', message: 'Pemesanan tidak ditemukan.', statusCode: 404, retryable: false });
    }
    if (actor.role !== 'ADMIN' && row.customer_id !== actor.id) {
      throw new AppError({ code: 'NOT_FOUND', message: 'Pemesanan tidak ditemukan.', statusCode: 404, retryable: false });
    }
    return bookingRepo.toBookingStatusDto(row);
  }

  async function cancelBooking({ bookingId, actor, context }) {
    return db.withTransaction(async (conn) => {
      const booking = await bookingRepo.findByIdForUpdate(conn, bookingId);
      if (!booking || booking.customer_id !== actor.id) {
        throw new AppError({ code: 'NOT_FOUND', message: 'Pemesanan tidak ditemukan.', statusCode: 404, retryable: false });
      }

      if (booking.status === 'CANCELLED' || booking.status === 'EXPIRED' || booking.status === 'FAILED') {
        return { statusCode: 200, booking: bookingRepo.toBookingStatusDto(booking) };
      }
      if (booking.status === 'CLOSING') {
        return { statusCode: 202, booking: bookingRepo.toBookingStatusDto(booking) };
      }
      if (booking.status === 'CONFIRMED' || booking.status === 'CONFIRMING' || booking.status === 'PAYMENT_EXCEPTION') {
        throw new AppError({
          code: 'INVALID_STATE',
          message: 'Pemesanan yang sudah dibayar atau sedang dikonfirmasi tidak dapat dibatalkan.',
          statusCode: 409,
          retryable: false
        });
      }

      const nowUtc = await bookingRepo.getDbUtcNow(conn);
      const closeReason = booking.status === 'CREATING' ? 'CREATE_FAILURE' : 'CUSTOMER_CANCEL';
      const existingCloseOp = await opRepo.findByBookingAndType(conn, {
        bookingId: booking.id,
        operationType: 'PAYMENT_CLOSE'
      });

      const closeOpId = existingCloseOp ? existingCloseOp.id : crypto.randomUUID();
      if (!existingCloseOp) {
        const closePayload = { schema_version: 1, operation_id: closeOpId, reason: closeReason };
        await opRepo.insertPlanned(conn, {
          id: closeOpId,
          bookingId: booking.id,
          operationType: 'PAYMENT_CLOSE',
          requestFingerprint: crypto.createHash('sha256').update(JSON.stringify(closePayload)).digest(),
          requestPayload: closePayload,
          nowUtc
        });
      }

      const updated = await applyBookingTransition(conn, {
        booking,
        toStatus: 'CLOSING',
        extraSets: ['close_reason = ?'],
        extraParams: [closeReason],
        eventType: 'BOOKING_CANCEL_REQUESTED',
        operationId: closeOpId,
        actorUserId: actor.id,
        requestId: context ? context.requestId : 'http',
        details: { close_reason: closeReason },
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

      return { statusCode: 202, booking: bookingRepo.toBookingStatusDto(updated) };
    });
  }

  return Object.freeze({
    computeBookingFingerprint,
    createBooking,
    getBookingStatus,
    cancelBooking
  });
}

module.exports = {
  computeBookingFingerprint,
  createBookingService
};
