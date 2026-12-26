const crypto = require('node:crypto');
const bookingRepo = require('../repositories/booking.repository');
const jobRepo = require('../repositories/recovery-job.repository');

function createRecoveryWorker({
  db,
  logger,
  holdService,
  closureService,
  fulfillmentService,
  paymentCaseService,
  deadlineScanMs = 30000,
  pollMs = 2000,
  batchSize = 10,
  leaseSeconds = 60,
  workerId = `booking-worker-${crypto.randomBytes(4).toString('hex')}`
}) {
  let deadlineTimer = null;
  let pollTimer = null;
  let deadlineInFlight = null;
  let pollInFlight = null;
  let stopped = false;

  async function runDeadlineScanOnce() {
    if (!db) {
      return { scanned: 0, transitioned: 0 };
    }
    try {
      const expiry = await closureService.initiateExpiryForDueBookings({ batchSize });
      await paymentCaseService.planMissingCases({ batchSize });
      return expiry;
    } catch (_err) {
      if (logger) {
        logger.error({ event: 'booking_deadline_scan_failed', error_code: 'DEADLINE_SCAN_ERROR' });
      }
      return { scanned: 0, transitioned: 0 };
    }
  }

  async function dispatchJob(job) {
    switch (job.job_type) {
      case 'HOLD_SEATS':
        return holdService.executeHoldJob({ job });
      case 'CLOSE_BOOKING':
        return closureService.executeCloseJob({ job });
      case 'RELEASE_SEATS':
        return closureService.executeReleaseJob({ job });
      case 'FINALIZE_SEATS':
        return fulfillmentService.executeFinalizeJob({ job });
      case 'ISSUE_TICKETS':
        return fulfillmentService.executeIssueTicketsJob({ job });
      case 'RECONCILE_BOOKING':
        return paymentCaseService.executeReconcileJob({ job });
      default:
        return { outcome: 'UNSUPPORTED_JOB' };
    }
  }

  async function runPollOnce(customWorkerId = workerId) {
    if (!db) {
      return { claimed: 0, results: [] };
    }
    try {
      const claimed = await db.withTransaction(async (conn) => {
        const nowUtc = await bookingRepo.getDbUtcNow(conn);
        return jobRepo.claimDueJobs(conn, {
          workerId: customWorkerId,
          leaseSeconds,
          batchSize,
          nowUtc
        });
      });

      const results = [];
      for (const job of claimed) {
        if (stopped) {
          break;
        }
        const res = await dispatchJob(job);
        results.push({ jobId: job.id, jobType: job.job_type, ...res });
      }
      return { claimed: claimed.length, results };
    } catch (_err) {
      if (logger) {
        logger.error({ event: 'booking_recovery_poll_failed', error_code: 'RECOVERY_POLL_ERROR' });
      }
      return { claimed: 0, results: [] };
    }
  }

  function start() {
    if (!db) {
      return;
    }
    stopped = false;
    if (!deadlineTimer) {
      deadlineTimer = setInterval(() => {
        if (stopped || deadlineInFlight) {
          return;
        }
        deadlineInFlight = runDeadlineScanOnce().finally(() => {
          deadlineInFlight = null;
        });
      }, deadlineScanMs);
      deadlineTimer.unref();
    }
    if (!pollTimer) {
      pollTimer = setInterval(() => {
        if (stopped || pollInFlight) {
          return;
        }
        pollInFlight = runPollOnce().finally(() => {
          pollInFlight = null;
        });
      }, pollMs);
      pollTimer.unref();
    }
  }

  async function stop() {
    stopped = true;
    if (deadlineTimer) {
      clearInterval(deadlineTimer);
      deadlineTimer = null;
    }
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (deadlineInFlight) {
      await deadlineInFlight;
    }
    if (pollInFlight) {
      await pollInFlight;
    }
  }

  return Object.freeze({
    runDeadlineScanOnce,
    runPollOnce,
    start,
    stop
  });
}

module.exports = { createRecoveryWorker };
