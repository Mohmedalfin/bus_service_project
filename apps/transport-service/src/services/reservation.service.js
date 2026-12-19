const crypto = require('node:crypto');
const { AppError, MAX_SAFE_IDR, formatUtcTimestamp, parseMoneyBigInt } = require('@travel-booking/shared-utils');
const fleetRepo = require('../repositories/fleet.repository');
const scheduleRepo = require('../repositories/schedule.repository');
const reservationRepo = require('../repositories/reservation.repository');
const seatOpRepo = require('../repositories/seat-operation.repository');
const {
  mysqlUtcToEpochMicros,
  addSecondsToMysqlUtc,
  withDeadlockRetry
} = require('../utils/time');

function computeOperationFingerprint({
  caller,
  operationType,
  operationId,
  bookingId,
  reservationId,
  scheduleId,
  schemaVersion,
  semanticPayload
}) {
  const canonical = JSON.stringify({
    v: 1,
    caller,
    operation_type: operationType,
    operation_id: operationId,
    booking_id: bookingId,
    reservation_id: reservationId,
    schedule_id: scheduleId,
    schema_version: schemaVersion,
    payload: semanticPayload
  });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest();
}

function fingerprintsEqual(storedBuf, computedBuf) {
  if (!Buffer.isBuffer(storedBuf) || !Buffer.isBuffer(computedBuf) || storedBuf.length !== computedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(storedBuf, computedBuf);
}

function assertOperationReplayMatches(existingOp, expected) {
  const matches =
    existingOp.operation_type === expected.operationType &&
    existingOp.booking_id === expected.bookingId &&
    existingOp.schedule_id === expected.scheduleId &&
    existingOp.requested_reservation_id === expected.reservationId &&
    fingerprintsEqual(existingOp.request_fingerprint, expected.fingerprint);

  if (!matches) {
    throw new AppError({
      code: 'IDEMPOTENCY_CONFLICT',
      message: 'operation_id sudah digunakan untuk payload atau referensi yang berbeda.',
      statusCode: 409,
      retryable: false
    });
  }
  return seatOpRepo.toReceiptDto(existingOp);
}

function buildTripSnapshotV1({ schedule, reservationId, heldAt, expiresAt, unitPrice, items }) {
  return {
    schema_version: 1,
    schedule_id: schedule.id,
    route_id: schedule.route_id,
    fleet_id: schedule.fleet_id,
    origin_city: schedule.origin_city,
    destination_city: schedule.destination_city,
    boarding_point: schedule.boarding_point,
    dropping_point: schedule.dropping_point,
    departure_at: formatUtcTimestamp(schedule.departure_at),
    arrival_at: formatUtcTimestamp(schedule.arrival_at),
    fleet_code: schedule.fleet_code,
    fleet_name: schedule.fleet_name,
    vehicle_type: schedule.vehicle_type,
    unit_price: unitPrice,
    currency: schedule.currency,
    reservation_id: reservationId,
    held_at: formatUtcTimestamp(heldAt),
    expires_at: formatUtcTimestamp(expiresAt),
    seats: items.map((i) => ({
      schedule_seat_id: i.schedule_seat_id,
      seat_label: i.seat_label
    }))
  };
}

function createReservationService({ db, holdTtlSeconds = 900, bookingCutoffSeconds = 900 }) {
  async function persistRejectedReceipt(conn, {
    operationId,
    operationType,
    bookingId,
    scheduleId,
    requestedReservationId,
    reservationId = null,
    fingerprint,
    reasonCode,
    nowUtc
  }) {
    const opRow = await seatOpRepo.insertOperation(conn, {
      id: operationId,
      operationType,
      bookingId,
      scheduleId,
      requestedReservationId,
      reservationId,
      requestFingerprint: fingerprint,
      outcome: 'REJECTED',
      resultCode: reasonCode,
      resultEvidence: { reason_code: reasonCode },
      createdAt: nowUtc
    });
    return seatOpRepo.toReceiptDto(opRow);
  }

  async function holdSeats({ caller, command }) {
    const fingerprint = computeOperationFingerprint({
      caller,
      operationType: 'HOLD',
      operationId: command.operationId,
      bookingId: command.bookingId,
      reservationId: command.reservationId,
      scheduleId: command.scheduleId,
      schemaVersion: command.schemaVersion,
      semanticPayload: {
        items: command.items,
        expected_unit_price: command.expectedUnitPrice
      }
    });

    const expectedReplay = {
      operationType: 'HOLD',
      bookingId: command.bookingId,
      scheduleId: command.scheduleId,
      reservationId: command.reservationId,
      fingerprint
    };

    // Fast path replay check before opening write transaction.
    const preExisting = await db.withConnection((conn) => seatOpRepo.findById(conn, command.operationId));
    if (preExisting) {
      return assertOperationReplayMatches(preExisting, expectedReplay);
    }

    try {
      return await withDeadlockRetry(() =>
        db.withTransaction(async (conn) => {
          // Lock schedule first (PRD-04 lock order).
          const schedule = await scheduleRepo.findByIdForUpdate(conn, command.scheduleId);
          const existingOp = await seatOpRepo.findById(conn, command.operationId);
          if (existingOp) {
            return assertOperationReplayMatches(existingOp, expectedReplay);
          }

          const nowUtc = await fleetRepo.getDbUtcNow(conn);

          if (!schedule) {
            return persistRejectedReceipt(conn, {
              operationId: command.operationId,
              operationType: 'HOLD',
              bookingId: command.bookingId,
              scheduleId: command.scheduleId,
              requestedReservationId: command.reservationId,
              fingerprint,
              reasonCode: 'SCHEDULE_NOT_FOUND',
              nowUtc
            });
          }

          if (schedule.status !== 'PUBLISHED') {
            return persistRejectedReceipt(conn, {
              operationId: command.operationId,
              operationType: 'HOLD',
              bookingId: command.bookingId,
              scheduleId: command.scheduleId,
              requestedReservationId: command.reservationId,
              fingerprint,
              reasonCode: 'SCHEDULE_NOT_BOOKABLE',
              nowUtc
            });
          }

          const nowMicros = mysqlUtcToEpochMicros(nowUtc);
          const depMicros = mysqlUtcToEpochMicros(schedule.departure_at);
          if (nowMicros >= depMicros - BigInt(bookingCutoffSeconds) * 1_000_000n) {
            return persistRejectedReceipt(conn, {
              operationId: command.operationId,
              operationType: 'HOLD',
              bookingId: command.bookingId,
              scheduleId: command.scheduleId,
              requestedReservationId: command.reservationId,
              fingerprint,
              reasonCode: 'BOOKING_CUTOFF_PASSED',
              nowUtc
            });
          }

          const existingBookingRes = await reservationRepo.findByBookingIdForUpdate(conn, command.bookingId);
          if (existingBookingRes) {
            return persistRejectedReceipt(conn, {
              operationId: command.operationId,
              operationType: 'HOLD',
              bookingId: command.bookingId,
              scheduleId: command.scheduleId,
              requestedReservationId: command.reservationId,
              fingerprint,
              reasonCode: 'BOOKING_ALREADY_HAS_RESERVATION',
              nowUtc
            });
          }

          const existingResId = await reservationRepo.findByIdForUpdate(conn, command.reservationId);
          if (existingResId) {
            return persistRejectedReceipt(conn, {
              operationId: command.operationId,
              operationType: 'HOLD',
              bookingId: command.bookingId,
              scheduleId: command.scheduleId,
              requestedReservationId: command.reservationId,
              fingerprint,
              reasonCode: 'RESERVATION_ID_CONFLICT',
              nowUtc
            });
          }

          const unitPrice = parseMoneyBigInt(schedule.unit_price, 'unit_price');
          if (command.expectedUnitPrice !== null && command.expectedUnitPrice !== unitPrice) {
            return persistRejectedReceipt(conn, {
              operationId: command.operationId,
              operationType: 'HOLD',
              bookingId: command.bookingId,
              scheduleId: command.scheduleId,
              requestedReservationId: command.reservationId,
              fingerprint,
              reasonCode: 'PRICE_CHANGED',
              nowUtc
            });
          }

          // Lock all requested seats in ascending sorted ID order.
          const seatIds = command.items.map((i) => i.schedule_seat_id);
          const lockedSeats = await reservationRepo.lockScheduleSeatsSorted(conn, seatIds);

          for (const item of command.items) {
            const seat = lockedSeats.get(item.schedule_seat_id);
            if (!seat || seat.schedule_id !== command.scheduleId || seat.seat_label !== item.seat_label) {
              return persistRejectedReceipt(conn, {
                operationId: command.operationId,
                operationType: 'HOLD',
                bookingId: command.bookingId,
                scheduleId: command.scheduleId,
                requestedReservationId: command.reservationId,
                fingerprint,
                reasonCode: 'SEAT_INVALID',
                nowUtc
              });
            }
          }

          for (const item of command.items) {
            const seat = lockedSeats.get(item.schedule_seat_id);
            if (seat.status !== 'AVAILABLE') {
              return persistRejectedReceipt(conn, {
                operationId: command.operationId,
                operationType: 'HOLD',
                bookingId: command.bookingId,
                scheduleId: command.scheduleId,
                requestedReservationId: command.reservationId,
                fingerprint,
                reasonCode: 'SEAT_UNAVAILABLE',
                nowUtc
              });
            }
          }

          const heldAt = await fleetRepo.getDbUtcNow(conn);
          const expiresAt = addSecondsToMysqlUtc(heldAt, holdTtlSeconds);
          if (mysqlUtcToEpochMicros(expiresAt) > depMicros) {
            return persistRejectedReceipt(conn, {
              operationId: command.operationId,
              operationType: 'HOLD',
              bookingId: command.bookingId,
              scheduleId: command.scheduleId,
              requestedReservationId: command.reservationId,
              fingerprint,
              reasonCode: 'BOOKING_CUTOFF_PASSED',
              nowUtc: heldAt
            });
          }

          const totalBig = BigInt(unitPrice) * BigInt(command.items.length);
          if (totalBig > BigInt(MAX_SAFE_IDR)) {
            throw new AppError({
              code: 'INTEGRITY_VIOLATION',
              message: 'Total harga melebihi batas integer aman.',
              statusCode: 500,
              retryable: false
            });
          }
          const totalAmount = Number(totalBig);

          const tripSnapshot = buildTripSnapshotV1({
            schedule,
            reservationId: command.reservationId,
            heldAt,
            expiresAt,
            unitPrice,
            items: command.items
          });

          await reservationRepo.insertReservation(conn, {
            id: command.reservationId,
            bookingId: command.bookingId,
            scheduleId: command.scheduleId,
            seatCount: command.items.length,
            heldAt,
            expiresAt,
            unitPrice,
            totalAmount,
            tripSnapshot,
            nowUtc: heldAt
          });

          await reservationRepo.insertReservationItems(conn, {
            reservationId: command.reservationId,
            scheduleId: command.scheduleId,
            items: command.items,
            nowUtc: heldAt
          });

          for (const item of command.items) {
            const updated = await reservationRepo.holdScheduleSeatConditional(conn, {
              seatId: item.schedule_seat_id,
              scheduleId: command.scheduleId,
              reservationId: command.reservationId,
              bookingId: command.bookingId,
              expiresAt,
              nowUtc: heldAt
            });
            if (!updated) {
              throw new AppError({
                code: 'INTEGRITY_VIOLATION',
                message: 'Kondisi update kursi gagal secara tak terduga.',
                statusCode: 500,
                retryable: false
              });
            }
          }

          const opRow = await seatOpRepo.insertOperation(conn, {
            id: command.operationId,
            operationType: 'HOLD',
            bookingId: command.bookingId,
            scheduleId: command.scheduleId,
            requestedReservationId: command.reservationId,
            reservationId: command.reservationId,
            requestFingerprint: fingerprint,
            outcome: 'APPLIED',
            resultCode: 'HELD',
            resultEvidence: {
              status: 'HELD',
              seat_count: command.items.length,
              unit_price: unitPrice,
              total_amount: totalAmount,
              currency: 'IDR',
              held_at: formatUtcTimestamp(heldAt),
              expires_at: formatUtcTimestamp(expiresAt),
              trip_snapshot: tripSnapshot
            },
            createdAt: heldAt
          });

          return seatOpRepo.toReceiptDto(opRow);
        })
      );
    } catch (err) {
      if (err && err.code === 'ER_DUP_ENTRY') {
        const racedOp = await db.withConnection((conn) => seatOpRepo.findById(conn, command.operationId));
        if (racedOp) {
          return assertOperationReplayMatches(racedOp, expectedReplay);
        }
        throw new AppError({
          code: 'CONFLICT',
          message: 'Konflik reservasi konkuren pada booking atau reservation_id.',
          statusCode: 409,
          retryable: false
        });
      }
      throw err;
    }
  }

  async function finalizeReservation({ caller, command }) {
    const fingerprint = computeOperationFingerprint({
      caller,
      operationType: 'FINALIZE',
      operationId: command.operationId,
      bookingId: command.bookingId,
      reservationId: command.reservationId,
      scheduleId: command.scheduleId,
      schemaVersion: command.schemaVersion,
      semanticPayload: {
        payment_fact: command.paymentFact
      }
    });

    const expectedReplay = {
      operationType: 'FINALIZE',
      bookingId: command.bookingId,
      scheduleId: command.scheduleId,
      reservationId: command.reservationId,
      fingerprint
    };

    const preExisting = await db.withConnection((conn) => seatOpRepo.findById(conn, command.operationId));
    if (preExisting) {
      return assertOperationReplayMatches(preExisting, expectedReplay);
    }

    try {
      return await withDeadlockRetry(() =>
        db.withTransaction(async (conn) => {
          const schedule = await scheduleRepo.findByIdForUpdate(conn, command.scheduleId);
          const existingOp = await seatOpRepo.findById(conn, command.operationId);
          if (existingOp) {
            return assertOperationReplayMatches(existingOp, expectedReplay);
          }

          const reservation = await reservationRepo.findByIdForUpdate(conn, command.reservationId);
          const nowUtc = await fleetRepo.getDbUtcNow(conn);

          if (!reservation || reservation.booking_id !== command.bookingId || reservation.schedule_id !== command.scheduleId) {
            return persistRejectedReceipt(conn, {
              operationId: command.operationId,
              operationType: 'FINALIZE',
              bookingId: command.bookingId,
              scheduleId: command.scheduleId,
              requestedReservationId: command.reservationId,
              fingerprint,
              reasonCode: 'RESERVATION_NOT_FOUND',
              nowUtc
            });
          }

          if (reservation.status === 'SOLD') {
            return persistRejectedReceipt(conn, {
              operationId: command.operationId,
              operationType: 'FINALIZE',
              bookingId: command.bookingId,
              scheduleId: command.scheduleId,
              requestedReservationId: command.reservationId,
              reservationId: reservation.id,
              fingerprint,
              reasonCode: 'ALREADY_FINALIZED',
              nowUtc
            });
          }

          if (reservation.status !== 'HELD') {
            return persistRejectedReceipt(conn, {
              operationId: command.operationId,
              operationType: 'FINALIZE',
              bookingId: command.bookingId,
              scheduleId: command.scheduleId,
              requestedReservationId: command.reservationId,
              reservationId: reservation.id,
              fingerprint,
              reasonCode: 'RESERVATION_NOT_HELD',
              nowUtc
            });
          }

          if (
            !schedule ||
            schedule.status !== 'PUBLISHED' ||
            mysqlUtcToEpochMicros(nowUtc) >= mysqlUtcToEpochMicros(schedule.departure_at)
          ) {
            return persistRejectedReceipt(conn, {
              operationId: command.operationId,
              operationType: 'FINALIZE',
              bookingId: command.bookingId,
              scheduleId: command.scheduleId,
              requestedReservationId: command.reservationId,
              reservationId: reservation.id,
              fingerprint,
              reasonCode: 'TRIP_DEPARTED',
              nowUtc
            });
          }

          const fact = command.paymentFact;
          const expectedTotal = parseMoneyBigInt(reservation.total_amount, 'total_amount');
          if (
            fact.status !== 'SUCCESS' ||
            fact.booking_id !== command.bookingId ||
            fact.reservation_id !== command.reservationId ||
            fact.currency !== reservation.currency ||
            fact.amount !== expectedTotal ||
            !fact.verified_at ||
            !fact.paid_at
          ) {
            return persistRejectedReceipt(conn, {
              operationId: command.operationId,
              operationType: 'FINALIZE',
              bookingId: command.bookingId,
              scheduleId: command.scheduleId,
              requestedReservationId: command.reservationId,
              reservationId: reservation.id,
              fingerprint,
              reasonCode: 'PAYMENT_FACT_INVALID',
              nowUtc
            });
          }

          if (mysqlUtcToEpochMicros(fact.paid_at) > mysqlUtcToEpochMicros(reservation.expires_at)) {
            return persistRejectedReceipt(conn, {
              operationId: command.operationId,
              operationType: 'FINALIZE',
              bookingId: command.bookingId,
              scheduleId: command.scheduleId,
              requestedReservationId: command.reservationId,
              reservationId: reservation.id,
              fingerprint,
              reasonCode: 'LATE_PAYMENT',
              nowUtc
            });
          }

          const items = await reservationRepo.listReservationItems(conn, reservation.id);
          if (items.length !== Number(reservation.seat_count)) {
            throw new AppError({
              code: 'INTEGRITY_VIOLATION',
              message: 'Jumlah item reservasi tidak konsisten.',
              statusCode: 500,
              retryable: false
            });
          }

          const lockedSeats = await reservationRepo.lockScheduleSeatsSorted(
            conn,
            items.map((i) => i.schedule_seat_id)
          );
          for (const item of items) {
            const seat = lockedSeats.get(item.schedule_seat_id);
            if (
              !seat ||
              seat.status !== 'HELD' ||
              seat.schedule_id !== command.scheduleId ||
              seat.reservation_id !== command.reservationId ||
              seat.booking_id !== command.bookingId
            ) {
              return persistRejectedReceipt(conn, {
                operationId: command.operationId,
                operationType: 'FINALIZE',
                bookingId: command.bookingId,
                scheduleId: command.scheduleId,
                requestedReservationId: command.reservationId,
                reservationId: reservation.id,
                fingerprint,
                reasonCode: 'SEAT_OWNERSHIP_MISMATCH',
                nowUtc
              });
            }
          }

          const finalizedAt = await fleetRepo.getDbUtcNow(conn);
          for (const item of items) {
            const ok = await reservationRepo.finalizeScheduleSeatConditional(conn, {
              seatId: item.schedule_seat_id,
              scheduleId: command.scheduleId,
              reservationId: command.reservationId,
              bookingId: command.bookingId,
              nowUtc: finalizedAt
            });
            if (!ok) {
              throw new AppError({
                code: 'INTEGRITY_VIOLATION',
                message: 'Finalisasi kursi gagal secara tak terduga.',
                statusCode: 500,
                retryable: false
              });
            }
          }

          const resUpdated = await reservationRepo.markReservationSoldConditional(conn, {
            reservationId: command.reservationId,
            bookingId: command.bookingId,
            scheduleId: command.scheduleId,
            nowUtc: finalizedAt
          });
          if (!resUpdated) {
            throw new AppError({
              code: 'INTEGRITY_VIOLATION',
              message: 'Finalisasi reservasi gagal secara tak terduga.',
              statusCode: 500,
              retryable: false
            });
          }

          const opRow = await seatOpRepo.insertOperation(conn, {
            id: command.operationId,
            operationType: 'FINALIZE',
            bookingId: command.bookingId,
            scheduleId: command.scheduleId,
            requestedReservationId: command.reservationId,
            reservationId: command.reservationId,
            requestFingerprint: fingerprint,
            outcome: 'APPLIED',
            resultCode: 'SOLD',
            resultEvidence: {
              status: 'SOLD',
              finalized_at: formatUtcTimestamp(finalizedAt),
              seats: items.map((i) => ({
                schedule_seat_id: i.schedule_seat_id,
                seat_label: i.seat_label
              }))
            },
            createdAt: finalizedAt
          });

          return seatOpRepo.toReceiptDto(opRow);
        })
      );
    } catch (err) {
      if (err && err.code === 'ER_DUP_ENTRY') {
        const racedOp = await db.withConnection((conn) => seatOpRepo.findById(conn, command.operationId));
        if (racedOp) {
          return assertOperationReplayMatches(racedOp, expectedReplay);
        }
      }
      throw err;
    }
  }

  async function releaseReservation({ caller, command }) {
    const fingerprint = computeOperationFingerprint({
      caller,
      operationType: 'RELEASE',
      operationId: command.operationId,
      bookingId: command.bookingId,
      reservationId: command.reservationId,
      scheduleId: command.scheduleId,
      schemaVersion: command.schemaVersion,
      semanticPayload: {
        close_evidence: command.closeEvidence,
        exception_reason: command.exceptionReason
      }
    });

    const expectedReplay = {
      operationType: 'RELEASE',
      bookingId: command.bookingId,
      scheduleId: command.scheduleId,
      reservationId: command.reservationId,
      fingerprint
    };

    const preExisting = await db.withConnection((conn) => seatOpRepo.findById(conn, command.operationId));
    if (preExisting) {
      return assertOperationReplayMatches(preExisting, expectedReplay);
    }

    try {
      return await withDeadlockRetry(() =>
        db.withTransaction(async (conn) => {
          await scheduleRepo.findByIdForUpdate(conn, command.scheduleId);
          const existingOp = await seatOpRepo.findById(conn, command.operationId);
          if (existingOp) {
            return assertOperationReplayMatches(existingOp, expectedReplay);
          }

          const reservation = await reservationRepo.findByIdForUpdate(conn, command.reservationId);
          const nowUtc = await fleetRepo.getDbUtcNow(conn);

          if (!reservation || reservation.booking_id !== command.bookingId || reservation.schedule_id !== command.scheduleId) {
            return persistRejectedReceipt(conn, {
              operationId: command.operationId,
              operationType: 'RELEASE',
              bookingId: command.bookingId,
              scheduleId: command.scheduleId,
              requestedReservationId: command.reservationId,
              fingerprint,
              reasonCode: 'RESERVATION_NOT_FOUND',
              nowUtc
            });
          }

          if (reservation.status === 'SOLD') {
            return persistRejectedReceipt(conn, {
              operationId: command.operationId,
              operationType: 'RELEASE',
              bookingId: command.bookingId,
              scheduleId: command.scheduleId,
              requestedReservationId: command.reservationId,
              reservationId: reservation.id,
              fingerprint,
              reasonCode: 'RESERVATION_ALREADY_SOLD',
              nowUtc
            });
          }

          if (reservation.status !== 'HELD') {
            return persistRejectedReceipt(conn, {
              operationId: command.operationId,
              operationType: 'RELEASE',
              bookingId: command.bookingId,
              scheduleId: command.scheduleId,
              requestedReservationId: command.reservationId,
              reservationId: reservation.id,
              fingerprint,
              reasonCode: 'ALREADY_RELEASED',
              nowUtc
            });
          }

          const ev = command.closeEvidence;
          const isNormalSafeRelease =
            ev.booking_id === command.bookingId &&
            ev.fence_status === 'CLOSED' &&
            ev.outcome === 'SAFE_TO_RELEASE';

          const isControlledPaidException =
            ev.booking_id === command.bookingId &&
            ev.fence_status === 'CLOSED' &&
            ev.outcome === 'PAYMENT_SUCCESS' &&
            Boolean(command.exceptionReason) &&
            Boolean(ev.payment_fact) &&
            ev.payment_fact.status === 'SUCCESS' &&
            ev.payment_fact.booking_id === command.bookingId &&
            ev.payment_fact.reservation_id === command.reservationId &&
            Boolean(ev.payment_fact.verified_at);

          if (!isNormalSafeRelease && !isControlledPaidException) {
            return persistRejectedReceipt(conn, {
              operationId: command.operationId,
              operationType: 'RELEASE',
              bookingId: command.bookingId,
              scheduleId: command.scheduleId,
              requestedReservationId: command.reservationId,
              reservationId: reservation.id,
              fingerprint,
              reasonCode: 'RELEASE_EVIDENCE_INVALID',
              nowUtc
            });
          }

          const items = await reservationRepo.listReservationItems(conn, reservation.id);
          if (items.length !== Number(reservation.seat_count)) {
            throw new AppError({
              code: 'INTEGRITY_VIOLATION',
              message: 'Jumlah item reservasi tidak konsisten.',
              statusCode: 500,
              retryable: false
            });
          }

          const lockedSeats = await reservationRepo.lockScheduleSeatsSorted(
            conn,
            items.map((i) => i.schedule_seat_id)
          );
          for (const item of items) {
            const seat = lockedSeats.get(item.schedule_seat_id);
            if (
              !seat ||
              seat.status !== 'HELD' ||
              seat.schedule_id !== command.scheduleId ||
              seat.reservation_id !== command.reservationId ||
              seat.booking_id !== command.bookingId
            ) {
              return persistRejectedReceipt(conn, {
                operationId: command.operationId,
                operationType: 'RELEASE',
                bookingId: command.bookingId,
                scheduleId: command.scheduleId,
                requestedReservationId: command.reservationId,
                reservationId: reservation.id,
                fingerprint,
                reasonCode: 'SEAT_OWNERSHIP_MISMATCH',
                nowUtc
              });
            }
          }

          const releasedAt = await fleetRepo.getDbUtcNow(conn);
          for (const item of items) {
            const ok = await reservationRepo.releaseScheduleSeatConditional(conn, {
              seatId: item.schedule_seat_id,
              scheduleId: command.scheduleId,
              reservationId: command.reservationId,
              bookingId: command.bookingId,
              nowUtc: releasedAt
            });
            if (!ok) {
              throw new AppError({
                code: 'INTEGRITY_VIOLATION',
                message: 'Release kursi gagal secara tak terduga.',
                statusCode: 500,
                retryable: false
              });
            }
          }

          const resUpdated = await reservationRepo.markReservationReleasedConditional(conn, {
            reservationId: command.reservationId,
            bookingId: command.bookingId,
            scheduleId: command.scheduleId,
            nowUtc: releasedAt
          });
          if (!resUpdated) {
            throw new AppError({
              code: 'INTEGRITY_VIOLATION',
              message: 'Release reservasi gagal secara tak terduga.',
              statusCode: 500,
              retryable: false
            });
          }

          const opRow = await seatOpRepo.insertOperation(conn, {
            id: command.operationId,
            operationType: 'RELEASE',
            bookingId: command.bookingId,
            scheduleId: command.scheduleId,
            requestedReservationId: command.reservationId,
            reservationId: command.reservationId,
            requestFingerprint: fingerprint,
            outcome: 'APPLIED',
            resultCode: 'RELEASED',
            resultEvidence: {
              status: 'RELEASED',
              released_at: formatUtcTimestamp(releasedAt),
              seats: items.map((i) => ({
                schedule_seat_id: i.schedule_seat_id,
                seat_label: i.seat_label
              }))
            },
            createdAt: releasedAt
          });

          return seatOpRepo.toReceiptDto(opRow);
        })
      );
    } catch (err) {
      if (err && err.code === 'ER_DUP_ENTRY') {
        const racedOp = await db.withConnection((conn) => seatOpRepo.findById(conn, command.operationId));
        if (racedOp) {
          return assertOperationReplayMatches(racedOp, expectedReplay);
        }
      }
      throw err;
    }
  }

  async function getSeatOperationReceipt({ operationId, bookingId }) {
    return db.withConnection(async (conn) => {
      const row = await seatOpRepo.findById(conn, operationId);
      if (!row || row.booking_id !== bookingId) {
        throw new AppError({
          code: 'NOT_FOUND',
          message: 'Bukti operasi kursi tidak ditemukan.',
          statusCode: 404,
          retryable: false
        });
      }
      return seatOpRepo.toReceiptDto(row);
    });
  }

  async function getReservationEvidence({ reservationId, bookingId }) {
    return db.withConnection(async (conn) => {
      const row = await reservationRepo.findById(conn, reservationId);
      if (!row || row.booking_id !== bookingId) {
        throw new AppError({
          code: 'NOT_FOUND',
          message: 'Bukti reservasi tidak ditemukan.',
          statusCode: 404,
          retryable: false
        });
      }
      return reservationRepo.toReservationEvidenceDto(row);
    });
  }

  return Object.freeze({
    computeOperationFingerprint,
    holdSeats,
    finalizeReservation,
    releaseReservation,
    getSeatOperationReceipt,
    getReservationEvidence
  });
}

module.exports = {
  computeOperationFingerprint,
  createReservationService
};
