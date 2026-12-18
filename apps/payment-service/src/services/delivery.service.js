const crypto = require('node:crypto');
const { AppError, formatUtcTimestamp, parseMoneyBigInt } = require('@travel-booking/shared-utils');
const paymentRepo = require('../repositories/payment.repository');
const obsRepo = require('../repositories/observation.repository');
const caseRepo = require('../repositories/case.repository');
const jobRepo = require('../repositories/recovery-job.repository');
const { buildPaymentFactFromAttempt } = require('./fact-normalizer.service');
const { mysqlUtcToEpochMicros, addMsToMysqlUtc } = require('../utils/time');

function createDeliveryAndProjectionService({
  db,
  internalClients,
  maxAutoAttempts = 8,
  backoffBaseMs = 1000,
  backoffMaxMs = 60000
}) {
  function computeBackoffMs(attemptCount) {
    const exp = Math.min(backoffMaxMs, backoffBaseMs * (2 ** Math.max(0, attemptCount - 1)));
    return Math.min(backoffMaxMs, exp + Math.floor(Math.random() * 250));
  }

  async function executeDeliverFactJob({ job, context = null }) {
    const payload = paymentRepo.parseJsonColumn(job.payload);
    const delivery = payload && payload.delivery;
    if (!delivery) {
      return { outcome: 'SKIPPED' };
    }

    let receipt = null;
    let delivErr = null;
    try {
      receipt = await internalClients.deliverPaymentEvent(delivery, context);
    } catch (err) {
      delivErr = err;
    }

    return db.withTransaction(async (conn) => {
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

      if (delivErr || !receipt) {
        const errCode = delivErr instanceof AppError ? delivErr.code : 'UPSTREAM_UNAVAILABLE';
        const exhausted = Number(lockedJob.attempt_count) >= maxAutoAttempts;
        await jobRepo.rescheduleJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          nextStatus: exhausted ? 'NEEDS_REVIEW' : 'RETRY',
          nextRunAt: addMsToMysqlUtc(nowUtc, computeBackoffMs(Number(lockedJob.attempt_count))),
          lastErrorCode: errCode,
          nowUtc
        });
        return { outcome: 'RETRY', errorCode: errCode };
      }

      await jobRepo.completeJobConditional(conn, {
        jobId: job.id,
        leaseToken: job.lease_token,
        evidence: { inbox_outcome: receipt.outcome, result_code: receipt.result_code },
        nowUtc
      });
      return { outcome: 'DELIVERED', receipt };
    });
  }

  async function createReconciliationCase({ bookingId, command }) {
    const caseKey = crypto.createHash('sha256').update(JSON.stringify({
      v: 1,
      booking_id: bookingId,
      payment_id: command.paymentId,
      observation_id: command.observationId,
      reason: command.reason
    }), 'utf8').digest();

    const evidenceObj = {
      operation_id: command.operationId,
      finalize_operation_id: command.finalizeOperationId,
      evidence_ref: command.evidenceRef
    };

    return db.withTransaction(async (conn) => {
      const nowUtc = await paymentRepo.getDbUtcNow(conn);
      const fence = await paymentRepo.findFenceForUpdate(conn, bookingId);
      const attempt = await paymentRepo.findAttemptByBooking(conn, bookingId);
      if (!fence || !attempt || attempt.id !== command.paymentId) {
        throw new AppError({ code: 'NOT_FOUND', message: 'Transaksi pembayaran tidak ditemukan.', statusCode: 404, retryable: false });
      }
      const obs = await obsRepo.findById(conn, command.observationId);
      if (!obs || obs.payment_id !== attempt.id) {
        throw new AppError({ code: 'NOT_FOUND', message: 'Observasi pembayaran tidak ditemukan.', statusCode: 404, retryable: false });
      }

      const existing = await caseRepo.findByKey(conn, caseKey);
      if (existing) {
        const storedEv = paymentRepo.parseJsonColumn(existing.evidence) || {};
        if (storedEv.operation_id !== command.operationId || storedEv.evidence_ref !== command.evidenceRef) {
          throw new AppError({
            code: 'IDEMPOTENCY_CONFLICT',
            message: 'Case rekonsiliasi sudah ada dengan bukti berbeda.',
            statusCode: 409,
            retryable: false
          });
        }
        return {
          statusCode: 200,
          data: {
            case_id: existing.id,
            booking_id: existing.booking_id,
            payment_id: existing.payment_id,
            reason: existing.reason,
            status: existing.status,
            detected_at: formatUtcTimestamp(existing.detected_at)
          }
        };
      }

      const created = await caseRepo.insertCase(conn, {
        bookingId,
        paymentId: attempt.id,
        observationId: obs.id,
        caseKey,
        reason: command.reason,
        status: 'OPEN',
        amount: parseMoneyBigInt(attempt.amount, 'amount'),
        evidence: evidenceObj,
        detectedAt: nowUtc
      });

      return {
        statusCode: 201,
        data: {
          case_id: created.id,
          booking_id: created.booking_id,
          payment_id: created.payment_id,
          reason: created.reason,
          status: created.status,
          detected_at: formatUtcTimestamp(created.detected_at)
        }
      };
    });
  }

  async function getPaymentFact({ bookingId }) {
    return db.withConnection(async (conn) => {
      const attempt = await paymentRepo.findAttemptByBooking(conn, bookingId);
      if (!attempt || Number(attempt.fact_version) === 0) {
        throw new AppError({ code: 'PAYMENT_NOT_FOUND', message: 'Fakta pembayaran belum tersedia.', statusCode: 404, retryable: false });
      }
      const latestObs = await obsRepo.findLatestAcceptedByPayment(conn, attempt.id);
      if (!latestObs) {
        throw new AppError({ code: 'PAYMENT_NOT_FOUND', message: 'Fakta pembayaran belum tersedia.', statusCode: 404, retryable: false });
      }
      return buildPaymentFactFromAttempt({
        attempt,
        observationId: latestObs.id,
        factVersion: latestObs.accepted_fact_version,
        status: attempt.status,
        paidAt: attempt.paid_at,
        verifiedAt: attempt.verified_at,
        providerStatus: attempt.provider_status
      });
    });
  }

  async function getBookingPaymentProjection({ bookingId, actor }) {
    return db.withConnection(async (conn) => {
      const attempt = await paymentRepo.findAttemptByBooking(conn, bookingId);
      if (!attempt) {
        return { payment: null };
      }
      if (actor.role !== 'ADMIN' && attempt.customer_id !== actor.id) {
        throw new AppError({ code: 'NOT_FOUND', message: 'Transaksi pembayaran tidak ditemukan.', statusCode: 404, retryable: false });
      }
      return { payment: paymentRepo.toPaymentSummaryDto(attempt) };
    });
  }

  async function listAdminPayments(query) {
    return db.withConnection(async (conn) => {
      const rows = await paymentRepo.listAdminPayments(conn, query);
      const hasMore = rows.length > query.limit;
      const sliced = hasMore ? rows.slice(0, query.limit) : rows;
      return {
        items: sliced.map(paymentRepo.toPaymentAdminDto),
        pagination: { page: query.page, limit: query.limit, has_more: hasMore }
      };
    });
  }

  async function getAdminPayment(paymentId) {
    return db.withConnection(async (conn) => {
      const row = await paymentRepo.findAttemptById(conn, paymentId);
      if (!row) {
        throw new AppError({ code: 'PAYMENT_NOT_FOUND', message: 'Transaksi pembayaran tidak ditemukan.', statusCode: 404, retryable: false });
      }
      return paymentRepo.toPaymentAdminDto(row);
    });
  }

  async function listAdminCases(query) {
    return db.withConnection(async (conn) => {
      const rows = await caseRepo.listAdminCases(conn, query);
      const hasMore = rows.length > query.limit;
      const sliced = hasMore ? rows.slice(0, query.limit) : rows;
      return {
        items: sliced.map(caseRepo.toPaymentCaseDto),
        pagination: { page: query.page, limit: query.limit, has_more: hasMore }
      };
    });
  }

  async function getAdminCase(caseId) {
    return db.withConnection(async (conn) => {
      const row = await caseRepo.findById(conn, caseId);
      if (!row) {
        throw new AppError({ code: 'NOT_FOUND', message: 'Kasus pembayaran tidak ditemukan.', statusCode: 404, retryable: false });
      }
      return caseRepo.toPaymentCaseDto(row);
    });
  }

  async function getMetrics({ startUtc, endUtc }) {
    return db.withConnection(async (conn) => {
      const m = await paymentRepo.queryMetrics(conn, { startUtc, endUtc });
      return {
        start_utc: formatUtcTimestamp(startUtc),
        end_utc: formatUtcTimestamp(endUtc),
        ...m
      };
    });
  }

  return Object.freeze({
    executeDeliverFactJob,
    createReconciliationCase,
    getPaymentFact,
    getBookingPaymentProjection,
    listAdminPayments,
    getAdminPayment,
    listAdminCases,
    getAdminCase,
    getMetrics
  });
}

module.exports = { createDeliveryAndProjectionService };
