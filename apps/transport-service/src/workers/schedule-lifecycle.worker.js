const fleetRepo = require('../repositories/fleet.repository');
const scheduleRepo = require('../repositories/schedule.repository');
const auditRepo = require('../repositories/audit.repository');

function createScheduleLifecycleWorker({ db, logger, scanIntervalMs = 30000, batchSize = 100 }) {
  let timer = null;
  let runningPromise = null;
  let stopped = false;

  async function runOnce() {
    if (!db) {
      return { departed: 0, completed: 0 };
    }
    let departed = 0;
    let completed = 0;

    try {
      // Phase 1: PUBLISHED -> DEPARTED
      const dueDeparture = await db.withConnection(async (conn) => {
        const nowUtc = await fleetRepo.getDbUtcNow(conn);
        const ids = await scheduleRepo.findDueForDeparture(conn, { nowUtc, batchSize });
        return { ids };
      });

      for (const id of dueDeparture.ids) {
        if (stopped) {
          break;
        }
        const transitioned = await db.withTransaction(async (conn) => {
          const nowUtc = await fleetRepo.getDbUtcNow(conn);
          const ok = await scheduleRepo.transitionPublishedToDeparted(conn, { id, nowUtc });
          if (ok) {
            await auditRepo.insertAuditEvent(conn, {
              action: 'SCHEDULE_DEPARTED',
              resourceType: 'SCHEDULE',
              resourceId: id,
              actorUserId: null,
              actorService: 'transport-lifecycle-worker',
              requestId: 'lifecycle-scan',
              details: { from_status: 'PUBLISHED', to_status: 'DEPARTED' },
              createdAt: nowUtc
            });
          }
          return ok;
        });
        if (transitioned) {
          departed += 1;
        }
      }

      // Phase 2: DEPARTED -> COMPLETED
      const dueCompletion = await db.withConnection(async (conn) => {
        const nowUtc = await fleetRepo.getDbUtcNow(conn);
        const ids = await scheduleRepo.findDueForCompletion(conn, { nowUtc, batchSize });
        return { ids };
      });

      for (const id of dueCompletion.ids) {
        if (stopped) {
          break;
        }
        const transitioned = await db.withTransaction(async (conn) => {
          const nowUtc = await fleetRepo.getDbUtcNow(conn);
          const ok = await scheduleRepo.transitionDepartedToCompleted(conn, { id, nowUtc });
          if (ok) {
            await auditRepo.insertAuditEvent(conn, {
              action: 'SCHEDULE_COMPLETED',
              resourceType: 'SCHEDULE',
              resourceId: id,
              actorUserId: null,
              actorService: 'transport-lifecycle-worker',
              requestId: 'lifecycle-scan',
              details: { from_status: 'DEPARTED', to_status: 'COMPLETED' },
              createdAt: nowUtc
            });
          }
          return ok;
        });
        if (transitioned) {
          completed += 1;
        }
      }
    } catch (_err) {
      if (logger) {
        logger.error({
          event: 'lifecycle_scan_failed',
          error_code: 'LIFECYCLE_SCAN_ERROR'
        });
      }
    }

    return { departed, completed };
  }

  function triggerTick() {
    if (stopped || runningPromise) {
      return;
    }
    runningPromise = runOnce().finally(() => {
      runningPromise = null;
    });
  }

  function start() {
    if (!db || timer) {
      return;
    }
    stopped = false;
    timer = setInterval(triggerTick, scanIntervalMs);
    timer.unref();
  }

  async function stop() {
    stopped = true;
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (runningPromise) {
      await runningPromise;
    }
  }

  return Object.freeze({
    runOnce,
    start,
    stop
  });
}

module.exports = { createScheduleLifecycleWorker };
