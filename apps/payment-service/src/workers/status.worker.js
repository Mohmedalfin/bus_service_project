const paymentRepo = require('../repositories/payment.repository');

// Poll provider independently of browser GETs/webhooks. Verified ingestion remains idempotent.
function createStatusWorker({ db, midtransClient, notificationService, logger, pollMs = 10000, batchSize = 10 }) {
  let timer;
  let inFlight;
  let cursor = '';

  async function runOnce() {
    const attempts = await db.withConnection((conn) => paymentRepo.listUnresolvedAfter(conn, { cursor, limit: batchSize }));
    if (!attempts.length) {
      cursor = '';
      return;
    }
    for (const attempt of attempts) {
      try {
        const result = await midtransClient.queryStatus(attempt.provider_order_id);
        if (result.found) {
          await notificationService.ingestAuthoritativeProviderStatus({
            providerOrderId: attempt.provider_order_id, rawProviderResponse: result.raw, source: 'STATUS_QUERY'
          });
        }
      } catch (_error) {
        logger?.error({ event: 'payment_status_reconciliation_failed', error_code: 'UPSTREAM_UNAVAILABLE' });
      }
      cursor = attempt.id;
    }
    if (attempts.length < batchSize) {
      cursor = '';
    }
  }

  function poll() {
    if (!inFlight) {
      inFlight = runOnce().catch(() => {
        logger?.error({ event: 'payment_status_scan_failed', error_code: 'RECOVERY_POLL_ERROR' });
      }).finally(() => { inFlight = null; });
    }
  }

  return {
    runOnce,
    start() {
      if (!timer && db) {
        timer = setInterval(poll, pollMs);
        timer.unref();
        poll();
      }
    },
    async stop() {
      clearInterval(timer);
      timer = null;
      await inFlight;
    }
  };
}

module.exports = { createStatusWorker };
