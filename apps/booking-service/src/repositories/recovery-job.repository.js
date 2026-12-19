const crypto = require('node:crypto');
const { addSecondsToMysqlUtc } = require('../utils/time');

const JOB_COLUMNS = [
  'id',
  'job_type',
  'resource_id',
  'operation_id',
  'dedupe_key',
  'payload',
  'status',
  'attempt_count',
  'next_run_at',
  'lease_owner',
  'lease_token',
  'lease_until',
  'last_error_code',
  'completion_evidence',
  'completed_at',
  'created_at',
  'updated_at'
].join(', ');

function computeDedupeKey(parts) {
  return crypto.createHash('sha256').update(JSON.stringify(parts), 'utf8').digest();
}

async function insertJobIfAbsent(conn, {
  jobType,
  resourceId,
  operationId,
  dedupeKey,
  payload,
  nowUtc
}) {
  const id = crypto.randomUUID();
  const [result] = await conn.execute(
    `INSERT IGNORE INTO recovery_jobs
      (id, job_type, resource_id, operation_id, dedupe_key, payload, status, attempt_count, next_run_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'READY', 0, ?, ?, ?)`,
    [id, jobType, resourceId, operationId, dedupeKey, JSON.stringify(payload), nowUtc, nowUtc, nowUtc]
  );
  if (result.affectedRows === 1) {
    const [rows] = await conn.execute(`SELECT ${JOB_COLUMNS} FROM recovery_jobs WHERE id = ?`, [id]);
    return rows[0];
  }
  const [existing] = await conn.execute(`SELECT ${JOB_COLUMNS} FROM recovery_jobs WHERE dedupe_key = ?`, [dedupeKey]);
  return existing[0] || null;
}

async function findByIdForUpdate(conn, id) {
  const [rows] = await conn.execute(`SELECT ${JOB_COLUMNS} FROM recovery_jobs WHERE id = ? FOR UPDATE`, [id]);
  return rows[0] || null;
}

async function claimDueJobs(conn, { workerId, leaseSeconds, batchSize, nowUtc }) {
  const [candidates] = await conn.execute(
    `SELECT ${JOB_COLUMNS}
     FROM recovery_jobs
     WHERE (status IN ('READY', 'RETRY') AND next_run_at <= ?)
        OR (status = 'RUNNING' AND lease_until <= ?)
     ORDER BY next_run_at ASC, id ASC
     LIMIT ?
     FOR UPDATE SKIP LOCKED`,
    [nowUtc, nowUtc, String(batchSize)]
  );

  const claimed = [];
  const leaseUntil = addSecondsToMysqlUtc(nowUtc, leaseSeconds);

  for (const job of candidates) {
    const leaseToken = crypto.randomUUID();
    const [res] = await conn.execute(
      `UPDATE recovery_jobs
       SET status = 'RUNNING',
           attempt_count = attempt_count + 1,
           lease_owner = ?,
           lease_token = ?,
           lease_until = ?,
           updated_at = ?
       WHERE id = ?`,
      [workerId, leaseToken, leaseUntil, nowUtc, job.id]
    );
    if (res.affectedRows === 1) {
      claimed.push({
        ...job,
        status: 'RUNNING',
        attempt_count: Number(job.attempt_count) + 1,
        lease_owner: workerId,
        lease_token: leaseToken,
        lease_until: leaseUntil
      });
    }
  }
  return claimed;
}

async function claimSpecificJob(conn, { jobId, workerId, leaseSeconds, nowUtc }) {
  const [rows] = await conn.execute(
    `SELECT ${JOB_COLUMNS}
     FROM recovery_jobs
     WHERE id = ?
       AND (
         (status IN ('READY', 'RETRY') AND next_run_at <= ?)
         OR (status = 'RUNNING' AND lease_until <= ?)
       )
     FOR UPDATE SKIP LOCKED`,
    [jobId, nowUtc, nowUtc]
  );
  if (rows.length === 0) {
    return null;
  }
  const job = rows[0];
  const leaseToken = crypto.randomUUID();
  const leaseUntil = addSecondsToMysqlUtc(nowUtc, leaseSeconds);
  const [res] = await conn.execute(
    `UPDATE recovery_jobs
     SET status = 'RUNNING',
         attempt_count = attempt_count + 1,
         lease_owner = ?,
         lease_token = ?,
         lease_until = ?,
         updated_at = ?
     WHERE id = ?`,
    [workerId, leaseToken, leaseUntil, nowUtc, job.id]
  );
  if (res.affectedRows !== 1) {
    return null;
  }
  return {
    ...job,
    status: 'RUNNING',
    attempt_count: Number(job.attempt_count) + 1,
    lease_owner: workerId,
    lease_token: leaseToken,
    lease_until: leaseUntil
  };
}

async function completeJobConditional(conn, { jobId, leaseToken, evidence, nowUtc }) {
  const [res] = await conn.execute(
    `UPDATE recovery_jobs
     SET status = 'DONE',
         lease_owner = NULL,
         lease_token = NULL,
         lease_until = NULL,
         last_error_code = NULL,
         completion_evidence = ?,
         completed_at = ?,
         updated_at = ?
     WHERE id = ? AND status = 'RUNNING' AND lease_token = ? AND lease_until > ?`,
    [JSON.stringify(evidence), nowUtc, nowUtc, jobId, leaseToken, nowUtc]
  );
  return res.affectedRows === 1;
}

async function rescheduleJobConditional(conn, {
  jobId,
  leaseToken,
  nextStatus,
  nextRunAt,
  lastErrorCode,
  decrementAttempt = false,
  nowUtc
}) {
  const attemptExpr = decrementAttempt ? 'GREATEST(attempt_count - 1, 0)' : 'attempt_count';
  const [res] = await conn.execute(
    `UPDATE recovery_jobs
     SET status = ?,
         attempt_count = ${attemptExpr},
         next_run_at = ?,
         lease_owner = NULL,
         lease_token = NULL,
         lease_until = NULL,
         last_error_code = ?,
         updated_at = ?
     WHERE id = ? AND status = 'RUNNING' AND lease_token = ? AND lease_until > ?`,
    [nextStatus, nextRunAt, lastErrorCode, nowUtc, jobId, leaseToken, nowUtc]
  );
  return res.affectedRows === 1;
}

module.exports = {
  computeDedupeKey,
  insertJobIfAbsent,
  findByIdForUpdate,
  claimDueJobs,
  claimSpecificJob,
  completeJobConditional,
  rescheduleJobConditional
};
