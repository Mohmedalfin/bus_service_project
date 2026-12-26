const { formatUtcTimestamp, parseMoneyBigInt } = require('@travel-booking/shared-utils');

const FENCE_COLUMNS = [
  'booking_id',
  'status',
  'close_operation_id',
  'close_fingerprint',
  'close_reason',
  'closed_at',
  'close_outcome',
  'outcome_evidence',
  'outcome_at',
  'created_at',
  'updated_at'
].join(', ');

const ATTEMPT_COLUMNS = [
  'id',
  'booking_id',
  'customer_id',
  'reservation_id',
  'provider',
  'provider_order_id',
  'provider_transaction_id',
  'amount',
  'currency',
  'booking_expires_at',
  'provider_expires_at',
  'status',
  'dispatch_state',
  'dispatch_operation_id',
  'dispatch_claimed_at',
  'provider_status',
  'checkout_token_ciphertext',
  'checkout_url_ciphertext',
  'paid_at',
  'verified_at',
  'terminal_at',
  'fact_version',
  'created_at',
  'updated_at'
].join(', ');

function parseJsonColumn(val) {
  if (val === null || val === undefined) {
    return null;
  }
  return typeof val === 'string' ? JSON.parse(val) : val;
}

function toPaymentSummaryDto(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    booking_id: row.booking_id,
    status: row.status,
    amount: parseMoneyBigInt(row.amount, 'amount'),
    currency: row.currency,
    paid_at: row.paid_at ? formatUtcTimestamp(row.paid_at) : null,
    verified_at: row.verified_at ? formatUtcTimestamp(row.verified_at) : null,
    updated_at: formatUtcTimestamp(row.updated_at)
  };
}

function toPaymentAdminDto(row) {
  if (!row) {
    return null;
  }
  return {
    ...toPaymentSummaryDto(row),
    provider_order_id: row.provider_order_id,
    provider_transaction_id: row.provider_transaction_id || null,
    provider_status: row.provider_status || null,
    booking_expires_at: formatUtcTimestamp(row.booking_expires_at),
    fact_version: Number(row.fact_version)
  };
}

async function getDbUtcNow(conn) {
  const [rows] = await conn.query('SELECT UTC_TIMESTAMP(6) AS now_utc');
  return rows[0].now_utc;
}

async function ensureOpenFenceForUpdate(conn, { bookingId, nowUtc }) {
  await conn.execute(
    `INSERT IGNORE INTO payment_fences (booking_id, status, created_at, updated_at)
     VALUES (?, 'OPEN', ?, ?)`,
    [bookingId, nowUtc, nowUtc]
  );
  const [rows] = await conn.execute(`SELECT ${FENCE_COLUMNS} FROM payment_fences WHERE booking_id = ? FOR UPDATE`, [bookingId]);
  return rows[0];
}

async function findFenceByBooking(conn, bookingId) {
  const [rows] = await conn.execute(`SELECT ${FENCE_COLUMNS} FROM payment_fences WHERE booking_id = ?`, [bookingId]);
  return rows[0] || null;
}

async function findFenceForUpdate(conn, bookingId) {
  const [rows] = await conn.execute(`SELECT ${FENCE_COLUMNS} FROM payment_fences WHERE booking_id = ? FOR UPDATE`, [bookingId]);
  return rows[0] || null;
}

async function installClosedFence(conn, {
  bookingId,
  closeOperationId,
  closeFingerprint,
  closeReason,
  closeOutcome,
  outcomeEvidence,
  nowUtc
}) {
  await conn.execute(
    `UPDATE payment_fences
     SET status = 'CLOSED',
         close_operation_id = ?,
         close_fingerprint = ?,
         close_reason = ?,
         closed_at = ?,
         close_outcome = ?,
         outcome_evidence = ?,
         outcome_at = ?,
         updated_at = ?
     WHERE booking_id = ? AND status = 'OPEN'`,
    [
      closeOperationId,
      closeFingerprint,
      closeReason,
      nowUtc,
      closeOutcome,
      JSON.stringify(outcomeEvidence),
      nowUtc,
      nowUtc,
      bookingId
    ]
  );
  return findFenceByBooking(conn, bookingId);
}

async function updateCloseOutcome(conn, { bookingId, closeOutcome, outcomeEvidence, nowUtc }) {
  await conn.execute(
    `UPDATE payment_fences
     SET close_outcome = ?, outcome_evidence = ?, outcome_at = ?, updated_at = ?
     WHERE booking_id = ? AND status = 'CLOSED'`,
    [closeOutcome, JSON.stringify(outcomeEvidence), nowUtc, nowUtc, bookingId]
  );
  return findFenceByBooking(conn, bookingId);
}

async function findAttemptByBooking(conn, bookingId) {
  const [rows] = await conn.execute(`SELECT ${ATTEMPT_COLUMNS} FROM payment_attempts WHERE booking_id = ?`, [bookingId]);
  return rows[0] || null;
}

async function findAttemptByBookingForUpdate(conn, bookingId) {
  const [rows] = await conn.execute(`SELECT ${ATTEMPT_COLUMNS} FROM payment_attempts WHERE booking_id = ? FOR UPDATE`, [bookingId]);
  return rows[0] || null;
}

async function findAttemptById(conn, id) {
  const [rows] = await conn.execute(`SELECT ${ATTEMPT_COLUMNS} FROM payment_attempts WHERE id = ?`, [id]);
  return rows[0] || null;
}

async function findAttemptByOrderId(conn, providerOrderId) {
  const [rows] = await conn.execute(
    `SELECT ${ATTEMPT_COLUMNS} FROM payment_attempts WHERE provider = 'MIDTRANS_SANDBOX' AND provider_order_id = ?`,
    [providerOrderId]
  );
  return rows[0] || null;
}

async function insertAttempt(conn, {
  id,
  bookingId,
  customerId,
  reservationId,
  providerOrderId,
  amount,
  bookingExpiresAt,
  dispatchOperationId,
  nowUtc
}) {
  await conn.execute(
    `INSERT INTO payment_attempts
      (id, booking_id, customer_id, reservation_id, provider, provider_order_id, amount, currency,
       booking_expires_at, status, dispatch_state, dispatch_operation_id, fact_version, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'MIDTRANS_SANDBOX', ?, ?, 'IDR', ?, 'INITIATING', 'NOT_DISPATCHED', ?, 0, ?, ?)`,
    [id, bookingId, customerId, reservationId, providerOrderId, amount, bookingExpiresAt, dispatchOperationId, nowUtc, nowUtc]
  );
  return findAttemptById(conn, id);
}

async function claimDispatchMayHaveSent(conn, { paymentId, nowUtc }) {
  const [res] = await conn.execute(
    `UPDATE payment_attempts
     SET dispatch_state = 'MAY_HAVE_SENT', dispatch_claimed_at = ?, updated_at = ?
     WHERE id = ? AND dispatch_state = 'NOT_DISPATCHED'`,
    [nowUtc, nowUtc, paymentId]
  );
  return res.affectedRows === 1;
}

async function storeCheckoutResponse(conn, {
  paymentId,
  providerExpiresAt,
  tokenCiphertext,
  urlCiphertext,
  nowUtc
}) {
  await conn.execute(
    `UPDATE payment_attempts
     SET status = CASE WHEN status = 'INITIATING' THEN 'PENDING' ELSE status END,
         dispatch_state = 'RESOLVED',
         provider_expires_at = ?,
         checkout_token_ciphertext = ?,
         checkout_url_ciphertext = ?,
         updated_at = ?
     WHERE id = ?`,
    [providerExpiresAt, tokenCiphertext, urlCiphertext, nowUtc, paymentId]
  );
  return findAttemptById(conn, paymentId);
}

async function markAttemptUnknown(conn, { paymentId, nowUtc }) {
  await conn.execute(
    `UPDATE payment_attempts
     SET status = CASE WHEN status IN ('INITIATING', 'PENDING') THEN 'UNKNOWN' ELSE status END,
         updated_at = ?
     WHERE id = ?`,
    [nowUtc, paymentId]
  );
  return findAttemptById(conn, paymentId);
}

async function markAttemptLocalCancelled(conn, { paymentId, nowUtc }) {
  await conn.execute(
    `UPDATE payment_attempts
     SET status = 'CANCELLED', terminal_at = ?, updated_at = ?
     WHERE id = ? AND dispatch_state = 'NOT_DISPATCHED'`,
    [nowUtc, nowUtc, paymentId]
  );
  return findAttemptById(conn, paymentId);
}

async function applyVerifiedFactToAttempt(conn, {
  paymentId,
  nextStatus,
  providerTransactionId,
  providerStatus,
  paidAt,
  verifiedAt,
  nextFactVersion,
  nowUtc
}) {
  const isTerminal = nextStatus === 'SUCCESS' || nextStatus === 'FAILED' || nextStatus === 'EXPIRED' || nextStatus === 'CANCELLED';
  const terminalAt = isTerminal ? nowUtc : null;
  await conn.execute(
    `UPDATE payment_attempts
     SET status = ?,
         dispatch_state = CASE WHEN dispatch_state = 'MAY_HAVE_SENT' THEN 'RESOLVED' ELSE dispatch_state END,
         provider_transaction_id = COALESCE(provider_transaction_id, ?),
         provider_status = ?,
         paid_at = COALESCE(?, paid_at),
         verified_at = ?,
         terminal_at = COALESCE(terminal_at, ?),
         fact_version = ?,
         updated_at = ?
     WHERE id = ?`,
    [nextStatus, providerTransactionId, providerStatus, paidAt, verifiedAt, terminalAt, String(nextFactVersion), nowUtc, paymentId]
  );
  return findAttemptById(conn, paymentId);
}

async function listAdminPayments(conn, { status, bookingId, fromUtc, toUtc, limit, offset }) {
  const where = [];
  const params = [];
  if (status) {
    where.push('status = ?');
    params.push(status);
  }
  if (bookingId) {
    where.push('booking_id = ?');
    params.push(bookingId);
  }
  if (fromUtc) {
    where.push('created_at >= ?');
    params.push(fromUtc);
  }
  if (toUtc) {
    where.push('created_at < ?');
    params.push(toUtc);
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const fetchLimit = limit + 1;
  params.push(String(fetchLimit), String(offset));

  const [rows] = await conn.execute(
    `SELECT ${ATTEMPT_COLUMNS}
     FROM payment_attempts
     ${whereSql}
     ORDER BY created_at DESC, id DESC
     LIMIT ? OFFSET ?`,
    params
  );
  return rows;
}

async function queryMetrics(conn, { startUtc, endUtc }) {
  const [payRows] = await conn.execute(
    `SELECT
       COUNT(*) AS verified_success_count,
       COALESCE(SUM(amount), 0) AS verified_success_amount
     FROM payment_attempts
     WHERE status = 'SUCCESS'
       AND paid_at IS NOT NULL
       AND paid_at >= ?
       AND paid_at < ?`,
    [startUtc, endUtc]
  );
  const [missingRows] = await conn.execute(
    `SELECT COUNT(*) AS success_without_paid_at_count
     FROM payment_attempts
     WHERE status = 'SUCCESS'
       AND paid_at IS NULL`
  );
  const [caseRows] = await conn.execute(
    `SELECT
       COUNT(*) AS total_cases
     FROM payment_cases
     WHERE detected_at >= ? AND detected_at < ?`,
    [startUtc, endUtc]
  );

  const p = payRows[0] || {};
  const m = missingRows[0] || {};
  const c = caseRows[0] || {};
  const [openRows] = await conn.execute("SELECT COUNT(*) AS count FROM payment_cases WHERE status IN ('OPEN', 'NEEDS_REVIEW')");
  return {
    verified_success_count: Number(p.verified_success_count || 0),
    verified_success_amount: Number(BigInt(p.verified_success_amount || 0)),
    success_without_paid_at_count: Number(m.success_without_paid_at_count || 0),
    total_cases: Number(c.total_cases || 0),
    open_cases: Number(openRows[0].count)
  };
}

async function listUnresolvedAfter(conn, { cursor, limit }) {
  const [rows] = await conn.execute(
    `SELECT a.id, a.provider_order_id FROM payment_attempts a
     INNER JOIN payment_fences f ON f.booking_id = a.booking_id
     WHERE a.status IN ('PENDING', 'UNKNOWN', 'INITIATING')
       AND a.dispatch_state <> 'NOT_DISPATCHED' AND a.id > ?
       AND (f.status = 'OPEN' OR f.close_outcome = 'PENDING_RECONCILIATION')
     ORDER BY a.id LIMIT ?`, [cursor, limit]
  );
  return rows;
}

module.exports = {
  listUnresolvedAfter,
  parseJsonColumn,
  toPaymentSummaryDto,
  toPaymentAdminDto,
  getDbUtcNow,
  ensureOpenFenceForUpdate,
  findFenceByBooking,
  findFenceForUpdate,
  installClosedFence,
  updateCloseOutcome,
  findAttemptByBooking,
  findAttemptByBookingForUpdate,
  findAttemptById,
  findAttemptByOrderId,
  insertAttempt,
  claimDispatchMayHaveSent,
  storeCheckoutResponse,
  markAttemptUnknown,
  markAttemptLocalCancelled,
  applyVerifiedFactToAttempt,
  listAdminPayments,
  queryMetrics
};
