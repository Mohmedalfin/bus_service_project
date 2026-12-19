const crypto = require('node:crypto');
const { AppError } = require('@travel-booking/shared-utils');
const bookingRepo = require('../repositories/booking.repository');
const opRepo = require('../repositories/operation.repository');
const jobRepo = require('../repositories/recovery-job.repository');
const { applyBookingTransition } = require('./booking-state.service');
const { mysqlUtcToEpochMicros, addMsToMysqlUtc } = require('../utils/time');

function resolveTerminalStatusForCloseReason(closeReason) {
  if (closeReason === 'EXPIRY') {
    return 'EXPIRED';
  }
  if (closeReason === 'CREATE_FAILURE') {
    return 'FAILED';
  }
  return 'CANCELLED';
}

function createClosureService({
  db,
  paymentClient,
  transportClient,
  maxAutoAttempts = 8,
  backoffBaseMs = 1000,
  backoffMaxMs = 60000
}) {
  function computeBackoffMs(attemptCount) {
    const exp = Math.min(backoffMaxMs, backoffBaseMs * (2 ** Math.max(0, attemptCount - 1)));
    return Math.min(backoffMaxMs, exp + Math.floor(Math.random() * 250));
  }

  async function initiateExpiryForDueBookings({ batchSize = 10 } = {}) {
    const dueIds = await db.withConnection(async (conn) => {
      const nowUtc = await bookingRepo.getDbUtcNow(conn);
      return bookingRepo.findDuePendingPaymentIds(conn, { nowUtc, batchSize });
    });

    let transitioned = 0;
    for (const bookingId of dueIds) {
      const ok = await db.withTransaction(async (conn) => {
        const booking = await bookingRepo.findByIdForUpdate(conn, bookingId);
        const nowUtc = await bookingRepo.getDbUtcNow(conn);
        if (
          !booking ||
          booking.status !== 'PENDING_PAYMENT' ||
          !booking.expires_at ||
          mysqlUtcToEpochMicros(booking.expires_at) > mysqlUtcToEpochMicros(nowUtc)
        ) {
          return false;
        }

        const existingCloseOp = await opRepo.findByBookingAndType(conn, {
          bookingId: booking.id,
          operationType: 'PAYMENT_CLOSE'
        });
        const closeOpId = existingCloseOp ? existingCloseOp.id : crypto.randomUUID();
        if (!existingCloseOp) {
          const closePayload = { schema_version: 1, operation_id: closeOpId, reason: 'EXPIRY' };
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
          extraParams: ['EXPIRY'],
          eventType: 'BOOKING_EXPIRED_CLOSING',
          operationId: closeOpId,
          actorService: 'booking-deadline-scanner',
          requestId: 'deadline-scan',
          details: { close_reason: 'EXPIRY' },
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
        return true;
      });
      if (ok) {
        transitioned += 1;
      }
    }
    return { scanned: dueIds.length, transitioned };
  }

  async function executeCloseJob({ job, context = null }) {
    const bookingId = job.resource_id;
    const operationId = job.operation_id;

    // If Payment Service is not activated yet (Phase 05), defer durably without burning attempts or releasing seats.
    if (!paymentClient.isEnabled()) {
      await db.withTransaction(async (conn) => {
        const nowUtc = await bookingRepo.getDbUtcNow(conn);
        await jobRepo.rescheduleJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          nextStatus: 'RETRY',
          nextRunAt: addMsToMysqlUtc(nowUtc, backoffMaxMs),
          lastErrorCode: 'DEPENDENCY_NOT_ACTIVATED',
          decrementAttempt: true,
          nowUtc
        });
      });
      return { outcome: 'DEFERRED_PAYMENT_DISABLED' };
    }

    const prep = await db.withTransaction(async (conn) => {
      const booking = await bookingRepo.findByIdForUpdate(conn, bookingId);
      const op = await opRepo.findByIdForUpdate(conn, operationId);
      const lockedJob = await jobRepo.findByIdForUpdate(conn, job.id);
      const nowUtc = await bookingRepo.getDbUtcNow(conn);
      if (!lockedJob || lockedJob.status !== 'RUNNING' || lockedJob.lease_token !== job.lease_token) {
        return { skip: true };
      }
      if (!booking || !op || booking.status !== 'CLOSING') {
        await jobRepo.completeJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          evidence: { status: 'NOT_CLOSING' },
          nowUtc
        });
        return { skip: true };
      }
      const wasDispatched = op.status === 'DISPATCHED' || op.status === 'UNCERTAIN';
      await opRepo.markDispatched(conn, { id: op.id, nowUtc });
      return { skip: false, wasDispatched, command: bookingRepo.parseJsonColumn(op.request_payload) };
    });

    if (prep.skip) {
      return { outcome: 'SKIPPED' };
    }

    let closeEvidence = null;
    let closeErr = null;
    try {
      closeEvidence = prep.wasDispatched
        ? await paymentClient.getCloseEvidence(bookingId, operationId, context)
        : await paymentClient.closeBookingFence(bookingId, prep.command, context);
    } catch (err) {
      closeErr = err;
    }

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
        return { outcome: 'STALE_LEASE' };
      }
      if (!booking || booking.status !== 'CLOSING') {
        await jobRepo.completeJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          evidence: { status: 'ALREADY_RESOLVED' },
          nowUtc
        });
        return { outcome: 'ALREADY_RESOLVED' };
      }

      if (closeErr || !closeEvidence || closeEvidence.fence_status !== 'CLOSED' || closeEvidence.outcome === 'PENDING_RECONCILIATION') {
        const errCode = closeErr instanceof AppError ? closeErr.code : 'PENDING_RECONCILIATION';
        await opRepo.markResult(conn, {
          id: op.id,
          status: 'UNCERTAIN',
          resultCode: errCode,
          resultEvidence: closeEvidence || { error_code: errCode },
          nowUtc
        });
        const exhausted = Number(lockedJob.attempt_count) >= maxAutoAttempts;
        await jobRepo.rescheduleJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          nextStatus: exhausted ? 'NEEDS_REVIEW' : 'RETRY',
          nextRunAt: addMsToMysqlUtc(nowUtc, computeBackoffMs(Number(lockedJob.attempt_count))),
          lastErrorCode: errCode,
          nowUtc
        });
        return { outcome: 'PENDING' };
      }

      if (closeEvidence.outcome === 'SAFE_TO_RELEASE') {
        await opRepo.markResult(conn, {
          id: op.id,
          status: 'APPLIED',
          resultCode: 'SAFE_TO_RELEASE',
          resultEvidence: closeEvidence,
          nowUtc
        });
        const existingRel = await opRepo.findByBookingAndType(conn, { bookingId: booking.id, operationType: 'RELEASE' });
        const relOpId = existingRel ? existingRel.id : crypto.randomUUID();
        if (!existingRel) {
          const releaseCommand = {
            schema_version: 1,
            operation_id: relOpId,
            booking_id: booking.id,
            schedule_id: booking.schedule_id,
            close_evidence: closeEvidence
          };
          await opRepo.insertPlanned(conn, {
            id: relOpId,
            bookingId: booking.id,
            operationType: 'RELEASE',
            requestFingerprint: crypto.createHash('sha256').update(JSON.stringify(releaseCommand)).digest(),
            requestPayload: releaseCommand,
            nowUtc
          });
        }
        await jobRepo.insertJobIfAbsent(conn, {
          jobType: 'RELEASE_SEATS',
          resourceId: booking.id,
          operationId: relOpId,
          dedupeKey: jobRepo.computeDedupeKey(['RELEASE_SEATS', booking.id, relOpId]),
          payload: { booking_id: booking.id, operation_id: relOpId },
          nowUtc
        });
        await jobRepo.completeJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          evidence: { outcome: 'SAFE_TO_RELEASE', release_operation_id: relOpId },
          nowUtc
        });
        return { outcome: 'SAFE_TO_RELEASE' };
      }

      // PAYMENT_SUCCESS on close -> route to review/confirmation, never safe-release automatically.
      await opRepo.markResult(conn, {
        id: op.id,
        status: 'APPLIED',
        resultCode: 'PAYMENT_SUCCESS',
        resultEvidence: closeEvidence,
        nowUtc
      });
      await jobRepo.rescheduleJobConditional(conn, {
        jobId: job.id,
        leaseToken: job.lease_token,
        nextStatus: 'NEEDS_REVIEW',
        nextRunAt: nowUtc,
        lastErrorCode: 'PAYMENT_SUCCESS_DURING_CLOSE',
        nowUtc
      });
      return { outcome: 'PAYMENT_SUCCESS_DURING_CLOSE' };
    });
  }

  async function executeReleaseJob({ job, context = null }) {
    const bookingId = job.resource_id;
    const operationId = job.operation_id;

    const prep = await db.withTransaction(async (conn) => {
      const booking = await bookingRepo.findByIdForUpdate(conn, bookingId);
      const op = await opRepo.findByIdForUpdate(conn, operationId);
      const lockedJob = await jobRepo.findByIdForUpdate(conn, job.id);
      const nowUtc = await bookingRepo.getDbUtcNow(conn);

      if (!lockedJob || lockedJob.status !== 'RUNNING' || lockedJob.lease_token !== job.lease_token) {
        return { skip: true };
      }
      if (!booking || !op || booking.status !== 'CLOSING') {
        await jobRepo.completeJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          evidence: { status: 'NOT_CLOSING' },
          nowUtc
        });
        return { skip: true };
      }
      const wasDispatched = op.status === 'DISPATCHED' || op.status === 'UNCERTAIN';
      await opRepo.markDispatched(conn, { id: op.id, nowUtc });
      return {
        skip: false,
        wasDispatched,
        reservationId: booking.reservation_id,
        command: bookingRepo.parseJsonColumn(op.request_payload)
      };
    });

    if (prep.skip) {
      return { outcome: 'SKIPPED' };
    }

    let receipt = null;
    let relErr = null;
    try {
      if (prep.wasDispatched) {
        receipt = await transportClient.lookupSeatOperation({ operationId, bookingId, context });
      }
      if (!receipt) {
        receipt = await transportClient.releaseReservation(prep.reservationId, prep.command, context);
      }
    } catch (err) {
      relErr = err;
    }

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
        return { outcome: 'STALE_LEASE' };
      }
      if (!booking || booking.status !== 'CLOSING') {
        await jobRepo.completeJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          evidence: { status: 'ALREADY_RESOLVED' },
          nowUtc
        });
        return { outcome: 'ALREADY_RESOLVED' };
      }

      if (relErr) {
        const errCode = relErr instanceof AppError ? relErr.code : 'UPSTREAM_UNAVAILABLE';
        await opRepo.markResult(conn, { id: op.id, status: 'UNCERTAIN', resultCode: errCode, resultEvidence: { error_code: errCode }, nowUtc });
        const exhausted = Number(lockedJob.attempt_count) >= maxAutoAttempts;
        await jobRepo.rescheduleJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          nextStatus: exhausted ? 'NEEDS_REVIEW' : 'RETRY',
          nextRunAt: addMsToMysqlUtc(nowUtc, computeBackoffMs(Number(lockedJob.attempt_count))),
          lastErrorCode: errCode,
          nowUtc
        });
        return { outcome: 'PENDING' };
      }

      if (receipt.outcome === 'APPLIED' && receipt.evidence && receipt.evidence.status === 'RELEASED') {
        await opRepo.markResult(conn, { id: op.id, status: 'APPLIED', resultCode: 'RELEASED', resultEvidence: receipt, nowUtc });
        const terminalStatus = resolveTerminalStatusForCloseReason(booking.close_reason);
        await applyBookingTransition(conn, {
          booking,
          toStatus: terminalStatus,
          extraSets: ['closed_at = ?'],
          extraParams: [nowUtc],
          eventType: 'BOOKING_RELEASED_CLOSED',
          operationId: op.id,
          requestId: context ? context.requestId : 'recovery',
          details: { close_reason: booking.close_reason, terminal_status: terminalStatus },
          nowUtc
        });
        await jobRepo.completeJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          evidence: { outcome: 'RELEASED', terminal_status: terminalStatus },
          nowUtc
        });
        return { outcome: 'RELEASED', terminalStatus };
      }

      const reason = receipt.result_code || 'RELEASE_REJECTED';
      await opRepo.markResult(conn, { id: op.id, status: 'REJECTED', resultCode: reason, resultEvidence: receipt, nowUtc });
      await jobRepo.rescheduleJobConditional(conn, {
        jobId: job.id,
        leaseToken: job.lease_token,
        nextStatus: 'NEEDS_REVIEW',
        nextRunAt: nowUtc,
        lastErrorCode: reason,
        nowUtc
      });
      return { outcome: 'REJECTED', resultCode: reason };
    });
  }

  return Object.freeze({
    initiateExpiryForDueBookings,
    executeCloseJob,
    executeReleaseJob
  });
}

module.exports = { createClosureService };
