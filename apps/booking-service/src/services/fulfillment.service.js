const crypto = require('node:crypto');
const { AppError } = require('@travel-booking/shared-utils');
const bookingRepo = require('../repositories/booking.repository');
const opRepo = require('../repositories/operation.repository');
const jobRepo = require('../repositories/recovery-job.repository');
const { applyBookingTransition } = require('./booking-state.service');
const { parseIsoTimestampToMysqlUtc, mysqlUtcToEpochMicros, addMsToMysqlUtc } = require('../utils/time');

function createFulfillmentService({
  db,
  transportClient,
  ticketClient,
  maxAutoAttempts = 8,
  backoffBaseMs = 1000,
  backoffMaxMs = 60000
}) {
  function computeBackoffMs(attemptCount) {
    const exp = Math.min(backoffMaxMs, backoffBaseMs * (2 ** Math.max(0, attemptCount - 1)));
    return Math.min(backoffMaxMs, exp + Math.floor(Math.random() * 250));
  }

  async function executeFinalizeJob({ job, context = null }) {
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
      if (!booking || !op || booking.status !== 'CONFIRMING') {
        await jobRepo.completeJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          evidence: { status: 'NOT_CONFIRMING' },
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
    let finErr = null;
    try {
      if (prep.wasDispatched) {
        receipt = await transportClient.lookupSeatOperation({ operationId, bookingId, context });
      }
      if (!receipt) {
        receipt = await transportClient.finalizeReservation(prep.reservationId, prep.command, context);
      }
    } catch (err) {
      finErr = err;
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
      if (!booking || booking.status !== 'CONFIRMING') {
        await jobRepo.completeJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          evidence: { status: 'ALREADY_RESOLVED' },
          nowUtc
        });
        return { outcome: 'ALREADY_RESOLVED' };
      }

      if (finErr) {
        const errCode = finErr instanceof AppError ? finErr.code : 'UPSTREAM_UNAVAILABLE';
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

      if (receipt.outcome === 'APPLIED' && receipt.evidence && receipt.evidence.status === 'SOLD' && receipt.evidence.finalized_at) {
        const finalizedAt = parseIsoTimestampToMysqlUtc(receipt.evidence.finalized_at, 'finalized_at');
        await opRepo.markResult(conn, { id: op.id, status: 'APPLIED', resultCode: 'SOLD', resultEvidence: receipt, nowUtc });

        const updated = await applyBookingTransition(conn, {
          booking,
          toStatus: 'CONFIRMED',
          extraSets: ['finalized_at = ?', 'confirmed_at = ?', 'issuance_status = ?'],
          extraParams: [finalizedAt, nowUtc, 'PENDING'],
          eventType: 'BOOKING_CONFIRMED',
          operationId: op.id,
          requestId: context ? context.requestId : 'recovery',
          details: { finalized_at: receipt.evidence.finalized_at },
          nowUtc
        });

        const existingIssue = await opRepo.findByBookingAndType(conn, {
          bookingId: booking.id,
          operationType: 'ISSUE_TICKETS'
        });
        const issueOpId = existingIssue ? existingIssue.id : crypto.randomUUID();
        if (!existingIssue) {
          const issueCmd = { schema_version: 1, operation_id: issueOpId, booking_id: booking.id };
          await opRepo.insertPlanned(conn, {
            id: issueOpId,
            bookingId: booking.id,
            operationType: 'ISSUE_TICKETS',
            requestFingerprint: crypto.createHash('sha256').update(JSON.stringify(issueCmd)).digest(),
            requestPayload: issueCmd,
            nowUtc
          });
        }

        await jobRepo.insertJobIfAbsent(conn, {
          jobType: 'ISSUE_TICKETS',
          resourceId: booking.id,
          operationId: issueOpId,
          dedupeKey: jobRepo.computeDedupeKey(['ISSUE_TICKETS', booking.id, issueOpId]),
          payload: { booking_id: booking.id, operation_id: issueOpId },
          nowUtc
        });

        await jobRepo.completeJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          evidence: { outcome: 'CONFIRMED', issue_operation_id: issueOpId },
          nowUtc
        });
        return { outcome: 'CONFIRMED', booking: updated };
      }

      const reason = receipt.result_code || 'FINALIZE_REJECTED';
      await opRepo.markResult(conn, { id: op.id, status: 'REJECTED', resultCode: reason, resultEvidence: receipt, nowUtc });
      await applyBookingTransition(conn, {
        booking,
        toStatus: 'PAYMENT_EXCEPTION',
        extraSets: ['exception_reason = ?'],
        extraParams: [reason],
        eventType: 'FINALIZE_REJECTED_EXCEPTION',
        operationId: op.id,
        requestId: context ? context.requestId : 'recovery',
        details: { result_code: reason },
        nowUtc
      });
      await jobRepo.completeJobConditional(conn, {
        jobId: job.id,
        leaseToken: job.lease_token,
        evidence: { outcome: 'PAYMENT_EXCEPTION', result_code: reason },
        nowUtc
      });
      return { outcome: 'PAYMENT_EXCEPTION', resultCode: reason };
    });
  }

  async function executeIssueTicketsJob({ job, context = null }) {
    if (!ticketClient.isEnabled()) {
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
      return { outcome: 'DEFERRED_TICKET_DISABLED' };
    }

    const bookingId = job.resource_id;
    const op = await db.withConnection((conn) => opRepo.findByBookingAndType(conn, { bookingId, operationType: 'ISSUE_TICKETS' }));
    if (!op) {
      return { outcome: 'SKIPPED' };
    }

    let receipt = null;
    let issueErr = null;
    try {
      receipt = await ticketClient.issueTickets(bookingRepo.parseJsonColumn(op.request_payload), context);
    } catch (err) {
      issueErr = err;
      if (typeof ticketClient.lookupIssuanceReceipt === 'function') {
        try {
          const recovered = await ticketClient.lookupIssuanceReceipt({
            operationId: op.id,
            bookingId,
            context
          });
          if (recovered) {
            receipt = recovered;
            issueErr = null;
          }
        } catch (_lookupErr) {
          // Keep original issueErr for retry scheduling.
        }
      }
    }

    return db.withTransaction(async (conn) => {
      const booking = await bookingRepo.findByIdForUpdate(conn, bookingId);
      const lockedJob = await jobRepo.findByIdForUpdate(conn, job.id);
      const nowUtc = await bookingRepo.getDbUtcNow(conn);
      if (!lockedJob || lockedJob.status !== 'RUNNING' || lockedJob.lease_token !== job.lease_token) {
        return { outcome: 'STALE_LEASE' };
      }
      if (!booking || booking.status !== 'CONFIRMED') {
        await jobRepo.completeJobConditional(conn, { jobId: job.id, leaseToken: job.lease_token, evidence: { status: 'NOT_CONFIRMED' }, nowUtc });
        return { outcome: 'SKIPPED' };
      }

      const items = await bookingRepo.listItemsByBookingId(conn, booking.id);
      const expectedItemIds = new Set(items.map((item) => item.id));
      const validReceipt = Boolean(
        !issueErr
        && receipt
        && receipt.outcome === 'ISSUED'
        && receipt.operation_id === op.id
        && receipt.booking_id === booking.id
        && Array.isArray(receipt.tickets)
        && receipt.tickets.length === expectedItemIds.size
        && receipt.tickets.every((t) => t && expectedItemIds.has(t.booking_item_id))
      );

      if (!validReceipt) {
        const errCode = issueErr instanceof AppError ? issueErr.code : 'ISSUANCE_RETRY';
        const exhausted = Number(lockedJob.attempt_count) >= maxAutoAttempts;
        if (exhausted) {
          await bookingRepo.updateBookingWithVersion(conn, {
            id: booking.id,
            expectedVersion: Number(booking.state_version),
            sets: ['issuance_status = ?'],
            params: ['RETRY_REQUIRED'],
            nowUtc
          });
        }
        await jobRepo.rescheduleJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          nextStatus: exhausted ? 'NEEDS_REVIEW' : 'RETRY',
          nextRunAt: addMsToMysqlUtc(nowUtc, computeBackoffMs(Number(lockedJob.attempt_count))),
          lastErrorCode: errCode,
          nowUtc
        });
        return { outcome: 'RETRY' };
      }

      await opRepo.markResult(conn, { id: op.id, status: 'APPLIED', resultCode: 'ISSUED', resultEvidence: receipt, nowUtc });
      await bookingRepo.updateBookingWithVersion(conn, {
        id: booking.id,
        expectedVersion: Number(booking.state_version),
        sets: ['issuance_status = ?'],
        params: ['ISSUED'],
        nowUtc
      });
      await jobRepo.completeJobConditional(conn, {
        jobId: job.id,
        leaseToken: job.lease_token,
        evidence: { outcome: 'ISSUED' },
        nowUtc
      });
      return { outcome: 'ISSUED' };
    });
  }

  return Object.freeze({
    executeFinalizeJob,
    executeIssueTicketsJob
  });
}

module.exports = { createFulfillmentService };
