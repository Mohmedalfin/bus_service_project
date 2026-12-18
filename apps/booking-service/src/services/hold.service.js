const crypto = require('node:crypto');
const { AppError, parseMoneyBigInt } = require('@travel-booking/shared-utils');
const bookingRepo = require('../repositories/booking.repository');
const opRepo = require('../repositories/operation.repository');
const jobRepo = require('../repositories/recovery-job.repository');
const { applyBookingTransition } = require('./booking-state.service');
const { parseIsoTimestampToMysqlUtc, mysqlUtcToEpochMicros, addMsToMysqlUtc } = require('../utils/time');

function validateAppliedHoldReceipt(receipt, { booking, items, operationId }) {
  if (
    !receipt ||
    receipt.schema_version !== 1 ||
    receipt.operation_id !== operationId ||
    receipt.operation_type !== 'HOLD' ||
    receipt.booking_id !== booking.id ||
    receipt.schedule_id !== booking.schedule_id ||
    receipt.reservation_id !== booking.reservation_id ||
    receipt.outcome !== 'APPLIED'
  ) {
    return null;
  }

  const ev = receipt.evidence;
  if (!ev || ev.status !== 'HELD' || ev.currency !== 'IDR' || Number(ev.seat_count) !== items.length) {
    return null;
  }
  const snap = ev.trip_snapshot;
  if (!snap || snap.schema_version !== 1 || snap.schedule_id !== booking.schedule_id || snap.reservation_id !== booking.reservation_id) {
    return null;
  }
  if (!Array.isArray(snap.seats) || snap.seats.length !== items.length) {
    return null;
  }

  const expectedBySeat = new Map(items.map((i) => [i.schedule_seat_id, i.seat_label]));
  for (const s of snap.seats) {
    if (expectedBySeat.get(s.schedule_seat_id) !== s.seat_label) {
      return null;
    }
  }

  let unitPrice;
  let totalAmount;
  let heldAt;
  let expiresAt;
  let departureAt;
  try {
    unitPrice = parseMoneyBigInt(ev.unit_price, 'unit_price');
    totalAmount = parseMoneyBigInt(ev.total_amount, 'total_amount');
    if (BigInt(unitPrice) * BigInt(items.length) !== BigInt(totalAmount)) {
      return null;
    }
    heldAt = parseIsoTimestampToMysqlUtc(ev.held_at, 'held_at');
    expiresAt = parseIsoTimestampToMysqlUtc(ev.expires_at, 'expires_at');
    departureAt = parseIsoTimestampToMysqlUtc(snap.departure_at, 'departure_at');
    if (mysqlUtcToEpochMicros(expiresAt) <= mysqlUtcToEpochMicros(heldAt)) {
      return null;
    }
  } catch (_err) {
    return null;
  }

  return { unitPrice, totalAmount, heldAt, expiresAt, departureAt, tripSnapshot: snap };
}

function createHoldService({
  db,
  transportClient,
  maxAutoAttempts = 8,
  backoffBaseMs = 1000,
  backoffMaxMs = 60000
}) {
  function computeBackoffMs(attemptCount) {
    const exp = Math.min(backoffMaxMs, backoffBaseMs * (2 ** Math.max(0, attemptCount - 1)));
    return Math.min(backoffMaxMs, exp + Math.floor(Math.random() * 250));
  }

  async function executeHoldJob({ job, context = null }) {
    const bookingId = job.resource_id;
    const operationId = job.operation_id;

    // Step 1: Mark operation DISPATCHED & read immutable HoldCommand before external HTTP.
    const prep = await db.withTransaction(async (conn) => {
      const booking = await bookingRepo.findByIdForUpdate(conn, bookingId);
      const op = await opRepo.findByIdForUpdate(conn, operationId);
      const lockedJob = await jobRepo.findByIdForUpdate(conn, job.id);
      const nowUtc = await bookingRepo.getDbUtcNow(conn);

      if (!lockedJob || lockedJob.status !== 'RUNNING' || lockedJob.lease_token !== job.lease_token) {
        return { skip: true };
      }
      if (!booking || !op) {
        await jobRepo.completeJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          evidence: { status: 'MISSING_ROOT' },
          nowUtc
        });
        return { skip: true };
      }
      if (booking.status !== 'CREATING') {
        await jobRepo.completeJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          evidence: { status: 'ALREADY_RESOLVED', booking_status: booking.status },
          nowUtc
        });
        return { skip: true, booking };
      }

      const wasDispatched = op.status === 'DISPATCHED' || op.status === 'UNCERTAIN';
      await opRepo.markDispatched(conn, { id: op.id, nowUtc });
      const items = await bookingRepo.listItemsByBookingId(conn, booking.id);
      return {
        skip: false,
        wasDispatched,
        command: bookingRepo.parseJsonColumn(op.request_payload),
        items
      };
    });

    if (prep.skip) {
      return { outcome: 'SKIPPED', booking: prep.booking || null };
    }

    // Step 2: Execute external Transport call OUTSIDE SQL transaction.
    let receipt = null;
    let transportError = null;
    try {
      if (prep.wasDispatched) {
        receipt = await transportClient.lookupSeatOperation({
          operationId,
          bookingId,
          context
        });
      }
      if (!receipt) {
        receipt = await transportClient.holdSeats(prep.command, context);
      }
    } catch (err) {
      transportError = err;
    }

    // Step 3: Commit result under root -> operation -> job lock with strict lease fencing.
    return db.withTransaction(async (conn) => {
      const booking = await bookingRepo.findByIdForUpdate(conn, bookingId);
      const op = await opRepo.findByIdForUpdate(conn, operationId);
      const lockedJob = await jobRepo.findByIdForUpdate(conn, job.id);
      const nowUtc = await bookingRepo.getDbUtcNow(conn);

      if (
        !lockedJob ||
        lockedJob.status !== 'RUNNING' ||
        lockedJob.lease_token !== job.lease_token ||
        mysqlUtcToEpochMicros(lockedJob.lease_until) <= mysqlUtcToEpochMicros(nowUtc)
      ) {
        return { outcome: 'STALE_LEASE', booking };
      }

      if (!booking || booking.status !== 'CREATING') {
        await jobRepo.completeJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          evidence: { status: 'ALREADY_RESOLVED', booking_status: booking ? booking.status : null },
          nowUtc
        });
        return { outcome: 'ALREADY_RESOLVED', booking };
      }

      if (transportError) {
        const errCode = transportError instanceof AppError ? transportError.code : 'UPSTREAM_UNAVAILABLE';
        await opRepo.markResult(conn, {
          id: op.id,
          status: 'UNCERTAIN',
          resultCode: errCode,
          resultEvidence: { error_code: errCode },
          nowUtc
        });
        const exhausted = Number(lockedJob.attempt_count) >= maxAutoAttempts;
        const nextStatus = exhausted ? 'NEEDS_REVIEW' : 'RETRY';
        const nextRunAt = addMsToMysqlUtc(nowUtc, computeBackoffMs(Number(lockedJob.attempt_count)));
        await jobRepo.rescheduleJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          nextStatus,
          nextRunAt,
          lastErrorCode: errCode,
          nowUtc
        });
        return { outcome: 'PENDING', booking, errorCode: errCode };
      }

      if (receipt.outcome === 'REJECTED') {
        const reasonCode = receipt.result_code || 'HOLD_REJECTED';
        await opRepo.markResult(conn, {
          id: op.id,
          status: 'REJECTED',
          resultCode: reasonCode,
          resultEvidence: receipt,
          nowUtc
        });
        const updated = await applyBookingTransition(conn, {
          booking,
          toStatus: 'FAILED',
          extraSets: ['close_reason = ?', 'closed_at = ?'],
          extraParams: ['CREATE_FAILURE', nowUtc],
          eventType: 'HOLD_REJECTED',
          operationId: op.id,
          requestId: context ? context.requestId : 'recovery',
          details: { result_code: reasonCode },
          nowUtc
        });
        await jobRepo.completeJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          evidence: { outcome: 'REJECTED', result_code: reasonCode },
          nowUtc
        });
        return { outcome: 'REJECTED', booking: updated, resultCode: reasonCode };
      }

      const validated = validateAppliedHoldReceipt(receipt, {
        booking,
        items: prep.items,
        operationId
      });

      if (!validated) {
        // Incompatible APPLIED receipt -> fail closed into CLOSING + NEEDS_REVIEW.
        await opRepo.markResult(conn, {
          id: op.id,
          status: 'UNCERTAIN',
          resultCode: 'RECEIPT_MISMATCH',
          resultEvidence: { error_code: 'RECEIPT_MISMATCH' },
          nowUtc
        });
        const updated = await applyBookingTransition(conn, {
          booking,
          toStatus: 'CLOSING',
          extraSets: ['close_reason = ?'],
          extraParams: ['CREATE_FAILURE'],
          eventType: 'HOLD_RECEIPT_MISMATCH',
          operationId: op.id,
          requestId: context ? context.requestId : 'recovery',
          details: { reason: 'RECEIPT_MISMATCH' },
          nowUtc
        });
        await jobRepo.rescheduleJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          nextStatus: 'NEEDS_REVIEW',
          nextRunAt: nowUtc,
          lastErrorCode: 'RECEIPT_MISMATCH',
          nowUtc
        });
        return { outcome: 'NEEDS_REVIEW', booking: updated, resultCode: 'RECEIPT_MISMATCH' };
      }

      await opRepo.markResult(conn, {
        id: op.id,
        status: 'APPLIED',
        resultCode: 'HELD',
        resultEvidence: receipt,
        nowUtc
      });

      const alreadyExpired = mysqlUtcToEpochMicros(validated.expiresAt) <= mysqlUtcToEpochMicros(nowUtc);
      let updated;
      if (alreadyExpired) {
        updated = await applyBookingTransition(conn, {
          booking,
          toStatus: 'CLOSING',
          extraSets: [
            'unit_price = ?',
            'total_amount = ?',
            'trip_snapshot = ?',
            'held_at = ?',
            'expires_at = ?',
            'departure_at = ?',
            'close_reason = ?'
          ],
          extraParams: [
            validated.unitPrice,
            validated.totalAmount,
            JSON.stringify(validated.tripSnapshot),
            validated.heldAt,
            validated.expiresAt,
            validated.departureAt,
            'EXPIRY'
          ],
          eventType: 'HOLD_EXPIRED_ON_COMMIT',
          operationId: op.id,
          requestId: context ? context.requestId : 'recovery',
          details: { reservation_id: booking.reservation_id },
          nowUtc
        });
        const closeOpId = crypto.randomUUID();
        const closePayload = { schema_version: 1, operation_id: closeOpId, reason: 'EXPIRY' };
        const closeFp = crypto.createHash('sha256').update(JSON.stringify(closePayload)).digest();
        await opRepo.insertPlanned(conn, {
          id: closeOpId,
          bookingId: booking.id,
          operationType: 'PAYMENT_CLOSE',
          requestFingerprint: closeFp,
          requestPayload: closePayload,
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
      } else {
        updated = await applyBookingTransition(conn, {
          booking,
          toStatus: 'PENDING_PAYMENT',
          extraSets: [
            'unit_price = ?',
            'total_amount = ?',
            'trip_snapshot = ?',
            'held_at = ?',
            'expires_at = ?',
            'departure_at = ?'
          ],
          extraParams: [
            validated.unitPrice,
            validated.totalAmount,
            JSON.stringify(validated.tripSnapshot),
            validated.heldAt,
            validated.expiresAt,
            validated.departureAt
          ],
          eventType: 'HOLD_APPLIED',
          operationId: op.id,
          requestId: context ? context.requestId : 'recovery',
          details: { reservation_id: booking.reservation_id, total_amount: validated.totalAmount },
          nowUtc
        });
      }

      await jobRepo.completeJobConditional(conn, {
        jobId: job.id,
        leaseToken: job.lease_token,
        evidence: { outcome: 'APPLIED', booking_status: updated.status },
        nowUtc
      });

      return { outcome: 'APPLIED', booking: updated };
    });
  }

  return Object.freeze({
    validateAppliedHoldReceipt,
    executeHoldJob
  });
}

module.exports = {
  validateAppliedHoldReceipt,
  createHoldService
};
