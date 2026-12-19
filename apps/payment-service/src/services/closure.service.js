const crypto = require('node:crypto');
const { AppError, formatUtcTimestamp } = require('@travel-booking/shared-utils');
const paymentRepo = require('../repositories/payment.repository');
const obsRepo = require('../repositories/observation.repository');
const jobRepo = require('../repositories/recovery-job.repository');
const { buildPaymentFactFromAttempt } = require('./fact-normalizer.service');
const { mysqlUtcToEpochMicros, addMsToMysqlUtc } = require('../utils/time');
const { decryptCheckoutField } = require('../security/checkout-crypto');

function computeCloseFingerprint({ bookingId, operationId, reason }) {
  return crypto.createHash('sha256').update(JSON.stringify({
    v: 1,
    booking_id: bookingId,
    operation_id: operationId,
    reason
  }), 'utf8').digest();
}

function buffersEqual(a, b) {
  if (!Buffer.isBuffer(a) || !Buffer.isBuffer(b) || a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

function createClosureService({
  db,
  midtransClient,
  notificationService,
  checkoutKeyRing,
  maxAutoAttempts = 8,
  backoffBaseMs = 1000,
  backoffMaxMs = 60000
}) {
  function computeBackoffMs(attemptCount) {
    const exp = Math.min(backoffMaxMs, backoffBaseMs * (2 ** Math.max(0, attemptCount - 1)));
    return Math.min(backoffMaxMs, exp + Math.floor(Math.random() * 250));
  }

  async function buildCloseEvidence(conn, fence) {
    const attempt = await paymentRepo.findAttemptByBooking(conn, fence.booking_id);
    let paymentFact = null;
    if (attempt && Number(attempt.fact_version) > 0) {
      const latestObs = await obsRepo.findLatestAcceptedByPayment(conn, attempt.id);
      if (latestObs) {
        paymentFact = buildPaymentFactFromAttempt({
          attempt,
          observationId: latestObs.id,
          factVersion: latestObs.accepted_fact_version,
          status: attempt.status,
          paidAt: attempt.paid_at,
          verifiedAt: attempt.verified_at,
          providerStatus: attempt.provider_status
        });
      }
    }
    const evObj = paymentRepo.parseJsonColumn(fence.outcome_evidence) || {};
    return {
      schema_version: 1,
      operation_id: fence.close_operation_id,
      booking_id: fence.booking_id,
      fence_status: fence.status,
      reason: fence.close_reason,
      outcome: fence.close_outcome,
      closed_at: formatUtcTimestamp(fence.closed_at),
      outcome_at: formatUtcTimestamp(fence.outcome_at || fence.closed_at),
      payment_fact: paymentFact,
      evidence_ref: evObj.evidence_ref || evObj.observation_id || null
    };
  }

  async function closeBookingPayment({ bookingId, command }) {
    const fingerprint = computeCloseFingerprint({
      bookingId,
      operationId: command.operationId,
      reason: command.reason
    });

    return db.withTransaction(async (conn) => {
      const nowUtc = await paymentRepo.getDbUtcNow(conn);
      const fence = await paymentRepo.ensureOpenFenceForUpdate(conn, { bookingId, nowUtc });
      const attempt = await paymentRepo.findAttemptByBookingForUpdate(conn, bookingId);

      if (fence.status === 'CLOSED') {
        if (fence.close_operation_id === command.operationId) {
          if (!buffersEqual(fence.close_fingerprint, fingerprint)) {
            throw new AppError({
              code: 'IDEMPOTENCY_CONFLICT',
              message: 'close operation_id sudah digunakan dengan payload berbeda.',
              statusCode: 409,
              retryable: false
            });
          }
          const evidence = await buildCloseEvidence(conn, fence);
          return { statusCode: fence.close_outcome === 'PENDING_RECONCILIATION' ? 202 : 200, evidence };
        }
        throw new AppError({
          code: 'IDEMPOTENCY_CONFLICT',
          message: 'Payment fence sudah ditutup oleh operasi penutupan lain.',
          statusCode: 409,
          retryable: false
        });
      }

      // Case 1: No attempt exists OR attempt was NOT_DISPATCHED -> immediate durable SAFE_TO_RELEASE.
      if (!attempt || attempt.dispatch_state === 'NOT_DISPATCHED') {
        if (attempt) {
          await paymentRepo.markAttemptLocalCancelled(conn, { paymentId: attempt.id, nowUtc });
          await obsRepo.insertObservation(conn, {
            paymentId: attempt.id,
            providerOrderId: attempt.provider_order_id,
            observationKey: crypto.createHash('sha256').update(`local-close:${attempt.id}`).digest(),
            source: 'LOCAL_CLOSE',
            verificationResult: 'LOCAL_NOT_SENT',
            resultCode: 'LOCAL_NOT_DISPATCHED',
            evidence: { close_operation_id: command.operationId },
            observedAt: nowUtc
          });
        }
        const closedFence = await paymentRepo.installClosedFence(conn, {
          bookingId,
          closeOperationId: command.operationId,
          closeFingerprint: fingerprint,
          closeReason: command.reason,
          closeOutcome: 'SAFE_TO_RELEASE',
          outcomeEvidence: { proof: attempt ? 'LOCAL_NOT_DISPATCHED' : 'NO_ATTEMPT', evidence_ref: command.operationId },
          nowUtc
        });
        const evidence = await buildCloseEvidence(conn, closedFence);
        return { statusCode: 200, evidence };
      }

      // Case 2: Already verified SUCCESS -> PAYMENT_SUCCESS.
      if (attempt.status === 'SUCCESS') {
        const closedFence = await paymentRepo.installClosedFence(conn, {
          bookingId,
          closeOperationId: command.operationId,
          closeFingerprint: fingerprint,
          closeReason: command.reason,
          closeOutcome: 'PAYMENT_SUCCESS',
          outcomeEvidence: { proof: 'ALREADY_SUCCESS', evidence_ref: attempt.id },
          nowUtc
        });
        const evidence = await buildCloseEvidence(conn, closedFence);
        return { statusCode: 200, evidence };
      }

      // A terminal transaction alone does not prove that the Snap session is closed.
      const closedFence = await paymentRepo.installClosedFence(conn, {
        bookingId,
        closeOperationId: command.operationId,
        closeFingerprint: fingerprint,
        closeReason: command.reason,
        closeOutcome: 'PENDING_RECONCILIATION',
        outcomeEvidence: { proof: 'AWAITING_PROVIDER_CLOSE' },
        nowUtc
      });

      await jobRepo.insertJobIfAbsent(conn, {
        jobType: 'RECONCILE_CLOSE',
        resourceId: bookingId,
        operationId: command.operationId,
        dedupeKey: jobRepo.computeDedupeKey(['RECONCILE_CLOSE', bookingId, command.operationId]),
        payload: { booking_id: bookingId, close_operation_id: command.operationId },
        nowUtc
      });

      const evidence = await buildCloseEvidence(conn, closedFence);
      return { statusCode: 202, evidence };
    });
  }

  async function getCloseEvidence({ bookingId, operationId }) {
    return db.withConnection(async (conn) => {
      const fence = await paymentRepo.findFenceByBooking(conn, bookingId);
      if (!fence || fence.status !== 'CLOSED' || fence.close_operation_id !== operationId) {
        throw new AppError({ code: 'NOT_FOUND', message: 'Bukti penutupan pembayaran tidak ditemukan.', statusCode: 404, retryable: false });
      }
      return buildCloseEvidence(conn, fence);
    });
  }

  async function executeReconcileCloseJob({ job }) {
    const bookingId = job.resource_id;
    const attempt = await db.withConnection((conn) => paymentRepo.findAttemptByBooking(conn, bookingId));
    if (!attempt) {
      return { outcome: 'SKIPPED' };
    }

    let statusRes = null;
    let closeErr = null;
    try {
      const fence = await db.withConnection((conn) => paymentRepo.findFenceByBooking(conn, bookingId));
      const previousEvidence = paymentRepo.parseJsonColumn(fence && fence.outcome_evidence) || {};
      const checkoutToken = attempt.checkout_token_ciphertext
        ? decryptCheckoutField({
          envelope: attempt.checkout_token_ciphertext,
          paymentId: attempt.id,
          bookingId,
          providerOrderId: attempt.provider_order_id,
          fieldName: 'checkout_token',
          keyRing: checkoutKeyRing
        })
        : null;
      statusRes = await midtransClient.closeCheckout({
        orderId: attempt.provider_order_id,
        checkoutToken,
        sessionProof: previousEvidence.session_close || null
      });
    } catch (err) {
      closeErr = err;
    }

    let statusAccepted = false;
    if (!closeErr && statusRes && statusRes.found && statusRes.raw) {
      try {
        const ingested = await notificationService.ingestAuthoritativeProviderStatus({
          providerOrderId: attempt.provider_order_id,
          rawProviderResponse: statusRes.raw,
          source: 'STATUS_QUERY'
        });
        statusAccepted = Boolean(ingested.observation
          && ingested.observation.verification_result === 'VERIFIED'
          && ingested.observation.accepted_fact_version !== null);
      } catch (err) {
        closeErr = err;
      }
    }

    return db.withTransaction(async (conn) => {
      const fence = await paymentRepo.findFenceForUpdate(conn, bookingId);
      const freshAttempt = await paymentRepo.findAttemptByBookingForUpdate(conn, bookingId);
      const lockedJob = await jobRepo.findByIdForUpdate(conn, job.id);
      const nowUtc = await paymentRepo.getDbUtcNow(conn);

      if (
        !lockedJob ||
        lockedJob.status !== 'RUNNING' ||
        lockedJob.lease_token !== job.lease_token ||
        mysqlUtcToEpochMicros(lockedJob.lease_until) <= mysqlUtcToEpochMicros(nowUtc)
      ) {
        return { outcome: 'STALE_LEASE' };
      }

      if (!fence || fence.status !== 'CLOSED') {
        await jobRepo.completeJobConditional(conn, { jobId: job.id, leaseToken: job.lease_token, evidence: { status: 'NOT_CLOSED' }, nowUtc });
        return { outcome: 'SKIPPED' };
      }

      if (freshAttempt && freshAttempt.status === 'SUCCESS') {
        await paymentRepo.updateCloseOutcome(conn, {
          bookingId,
          closeOutcome: 'PAYMENT_SUCCESS',
          outcomeEvidence: { proof: 'PROVIDER_SUCCESS', evidence_ref: freshAttempt.id },
          nowUtc
        });
        await jobRepo.completeJobConditional(conn, { jobId: job.id, leaseToken: job.lease_token, evidence: { outcome: 'PAYMENT_SUCCESS' }, nowUtc });
        return { outcome: 'PAYMENT_SUCCESS' };
      }

      const sessionClosed = Boolean(statusRes && statusRes.sessionProof && statusRes.sessionProof.state === 'CANCELLED');
      const resolvedDispatch = freshAttempt && freshAttempt.dispatch_state === 'RESOLVED';
      const statusVerified = statusRes && statusRes.statusVerified === true;
      const noSelectedTransaction = statusVerified && statusRes.found === false;
      const terminalTransaction = statusVerified && statusAccepted && statusRes.found &&
        freshAttempt &&
        (freshAttempt.status === 'CANCELLED' || freshAttempt.status === 'EXPIRED' || freshAttempt.status === 'FAILED');
      if (sessionClosed && resolvedDispatch && (noSelectedTransaction || terminalTransaction)) {
        const observationKey = crypto.createHash('sha256').update(`session-close:${freshAttempt.id}`).digest();
        const existingObservation = await obsRepo.findByKey(conn, observationKey);
        const observation = existingObservation || await obsRepo.insertObservation(conn, {
          paymentId: freshAttempt.id,
          providerOrderId: freshAttempt.provider_order_id,
          observationKey,
          source: 'STATUS_QUERY',
          verificationResult: 'VERIFIED',
          resultCode: 'SNAP_CLOSED_NONPAYABLE',
          evidence: { session_close: statusRes.sessionProof, transaction_status: noSelectedTransaction ? 'NOT_FOUND' : freshAttempt.provider_status },
          observedAt: nowUtc
        });
        await paymentRepo.updateCloseOutcome(conn, {
          bookingId,
          closeOutcome: 'SAFE_TO_RELEASE',
          outcomeEvidence: { proof: 'SNAP_CLOSED_NONPAYABLE', evidence_ref: observation.id, session_close: statusRes.sessionProof },
          nowUtc
        });
        await jobRepo.completeJobConditional(conn, { jobId: job.id, leaseToken: job.lease_token, evidence: { outcome: 'SAFE_TO_RELEASE' }, nowUtc });
        return { outcome: 'SAFE_TO_RELEASE' };
      }

      if (sessionClosed) {
        await paymentRepo.updateCloseOutcome(conn, {
          bookingId,
          closeOutcome: 'PENDING_RECONCILIATION',
          outcomeEvidence: { proof: 'AWAITING_TRANSACTION_STATUS', session_close: statusRes.sessionProof },
          nowUtc
        });
      }

      const errCode = closeErr instanceof AppError ? closeErr.code : 'PENDING_RECONCILIATION';
      const exhausted = Number(lockedJob.attempt_count) >= maxAutoAttempts;
      await jobRepo.rescheduleJobConditional(conn, {
        jobId: job.id,
        leaseToken: job.lease_token,
        nextStatus: exhausted ? 'NEEDS_REVIEW' : 'RETRY',
        nextRunAt: addMsToMysqlUtc(nowUtc, computeBackoffMs(Number(lockedJob.attempt_count))),
        lastErrorCode: errCode,
        nowUtc
      });
      return { outcome: 'PENDING_RECONCILIATION' };
    });
  }

  return Object.freeze({
    closeBookingPayment,
    getCloseEvidence,
    executeReconcileCloseJob
  });
}

module.exports = { createClosureService };
