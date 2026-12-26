const crypto = require('node:crypto');
const { AppError } = require('@travel-booking/shared-utils');
const bookingRepo = require('../repositories/booking.repository');
const inboxRepo = require('../repositories/payment-inbox.repository');
const jobRepo = require('../repositories/recovery-job.repository');
const { addMsToMysqlUtc } = require('../utils/time');

// exception_reason dapat berisi kode penolakan finalisasi Transport; INT-33 hanya menerima alasan PRD-02.
const CASE_REASONS = Object.freeze({
  LATE_PAYMENT: 'LATE_PAYMENT',
  TRIP_DEPARTED: 'TRIP_DEPARTED',
  SEAT_OWNERSHIP_LOST: 'SEAT_OWNERSHIP_LOST',
  RESERVATION_NOT_HELD: 'SEAT_OWNERSHIP_LOST',
  RESERVATION_NOT_FOUND: 'SEAT_OWNERSHIP_LOST'
});

function createPaymentCaseService({ db, paymentClient, backoffBaseMs = 1000, backoffMaxMs = 60000 }) {
  // Booking PAYMENT_EXCEPTION tanpa payment_case_id adalah pekerjaan durable; pemindaian ini juga memulihkan data lama.
  async function planMissingCases({ batchSize = 10 } = {}) {
    const bookingIds = await db.withConnection((conn) => bookingRepo.findExceptionIdsWithoutCaseJob(conn, { batchSize }));
    for (const bookingId of bookingIds) {
      await db.withTransaction(async (conn) => jobRepo.insertJobIfAbsent(conn, {
        jobType: 'RECONCILE_BOOKING',
        resourceId: bookingId,
        operationId: crypto.randomUUID(),
        dedupeKey: jobRepo.computeDedupeKey(['RECONCILE_BOOKING', bookingId]),
        payload: { booking_id: bookingId },
        nowUtc: await bookingRepo.getDbUtcNow(conn)
      }));
    }
    return { planned: bookingIds.length };
  }

  // Deterministik per booking, sehingga percobaan ulang mengirim perintah yang sama persis.
  async function buildCommand(conn, job) {
    const booking = await bookingRepo.findById(conn, job.resource_id);
    const successFact = (await inboxRepo.listAppliedForBooking(conn, booking.id))
      .map((event) => bookingRepo.parseJsonColumn(event.evidence).fact)
      .filter((fact) => fact.status === 'SUCCESS')
      .at(-1); // urutan terbaru dahulu: ambil bukti sukses pertama
    const reason = CASE_REASONS[booking.exception_reason];
    if (!reason || !successFact) {
      throw new AppError({ code: 'CASE_EVIDENCE_INCOMPLETE', message: 'Bukti kasus pembayaran tidak lengkap.', statusCode: 409, retryable: false });
    }
    return {
      schema_version: 1,
      operation_id: job.operation_id,
      payment_id: booking.payment_id,
      observation_id: successFact.observation_id,
      reason
    };
  }

  async function executeReconcileJob({ job, context = null }) {
    let paymentCase = null;
    let failure = null;
    try {
      const command = await db.withConnection((conn) => buildCommand(conn, job));
      paymentCase = await paymentClient.createReconciliationCase(job.resource_id, command, context);
    } catch (err) {
      failure = err;
    }

    return db.withTransaction(async (conn) => {
      const nowUtc = await bookingRepo.getDbUtcNow(conn);
      if (failure) {
        // Payment mati tidak menghabiskan percobaan (PRD-05 §14.4); hanya penolakan pasti yang berhenti.
        const definitive = failure instanceof AppError && !failure.retryable;
        await jobRepo.rescheduleJobConditional(conn, {
          jobId: job.id,
          leaseToken: job.lease_token,
          nextStatus: definitive ? 'NEEDS_REVIEW' : 'RETRY',
          nextRunAt: addMsToMysqlUtc(nowUtc, Math.min(backoffMaxMs, backoffBaseMs * (2 ** (Number(job.attempt_count) - 1)))),
          lastErrorCode: failure instanceof AppError ? failure.code : 'INTERNAL_ERROR',
          nowUtc
        });
        return { outcome: definitive ? 'NEEDS_REVIEW' : 'RETRY' };
      }

      const completed = await jobRepo.completeJobConditional(conn, {
        jobId: job.id,
        leaseToken: job.lease_token,
        evidence: { case_id: paymentCase.case_id, reason: paymentCase.reason },
        nowUtc
      });
      if (!completed) {
        return { outcome: 'STALE_LEASE' };
      }
      await bookingRepo.linkPaymentCase(conn, { id: job.resource_id, paymentCaseId: paymentCase.case_id });
      return { outcome: 'CASE_LINKED' };
    });
  }

  return Object.freeze({ planMissingCases, executeReconcileJob });
}

module.exports = { createPaymentCaseService };
