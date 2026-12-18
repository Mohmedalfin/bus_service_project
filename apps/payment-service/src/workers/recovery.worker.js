const crypto = require('node:crypto');
const paymentRepo = require('../repositories/payment.repository');
const jobRepo = require('../repositories/recovery-job.repository');

function createRecoveryWorker({
  db,
  logger,
  checkoutService,
  closureService,
  deliveryService,
  pollMs = 2000,
  batchSize = 10,
  leaseSeconds = 60,
  workerId = `payment-worker-${crypto.randomBytes(4).toString('hex')}`
}) {
  let pollTimer = null;
  let pollInFlight = null;
  let stopped = false;

  async function dispatchJob(job) {
    switch (job.job_type) {
      case 'CREATE_CHECKOUT':
        return checkoutService.executeCreateCheckoutJob({ job });
      case 'RECONCILE_CLOSE':
        return closureService.executeReconcileCloseJob({ job });
      case 'DELIVER_PAYMENT_FACT':
        return deliveryService.executeDeliverFactJob({ job });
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
        const nowUtc = await paymentRepo.getDbUtcNow(conn);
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
        logger.error({ event: 'payment_recovery_poll_failed', error_code: 'RECOVERY_POLL_ERROR' });
      }
      return { claimed: 0, results: [] };
    }
  }

  function start() {
    if (!db || pollTimer) {
      return;
    }
    stopped = false;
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

  async function stop() {
    stopped = true;
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (pollInFlight) {
      await pollInFlight;
    }
  }

  return Object.freeze({
    runPollOnce,
    start,
    stop
  });
}

module.exports = { createRecoveryWorker };
