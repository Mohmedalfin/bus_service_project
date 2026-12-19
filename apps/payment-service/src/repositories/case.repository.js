const crypto = require('node:crypto');
const { formatUtcTimestamp, parseMoneyBigInt } = require('@travel-booking/shared-utils');

const CASE_COLUMNS = [
  'id',
  'booking_id',
  'payment_id',
  'observation_id',
  'case_key',
  'reason',
  'status',
  'amount',
  'evidence',
  'detected_at',
  'resolved_at',
  'resolution_evidence',
  'created_at',
  'updated_at'
].join(', ');

function toPaymentCaseDto(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    booking_id: row.booking_id,
    payment_id: row.payment_id || null,
    reason: row.reason,
    status: row.status,
    amount: row.amount === null ? null : parseMoneyBigInt(row.amount, 'amount'),
    detected_at: formatUtcTimestamp(row.detected_at),
    updated_at: formatUtcTimestamp(row.updated_at)
  };
}

async function findByKey(conn, caseKey) {
  const [rows] = await conn.execute(`SELECT ${CASE_COLUMNS} FROM payment_cases WHERE case_key = ?`, [caseKey]);
  return rows[0] || null;
}

async function findById(conn, id) {
  const [rows] = await conn.execute(`SELECT ${CASE_COLUMNS} FROM payment_cases WHERE id = ?`, [id]);
  return rows[0] || null;
}

async function insertCase(conn, {
  id = crypto.randomUUID(),
  bookingId,
  paymentId = null,
  observationId = null,
  caseKey,
  reason,
  status = 'OPEN',
  amount = null,
  evidence,
  detectedAt
}) {
  await conn.execute(
    `INSERT INTO payment_cases
      (id, booking_id, payment_id, observation_id, case_key, reason, status, amount, evidence, detected_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, bookingId, paymentId, observationId, caseKey, reason, status, amount, JSON.stringify(evidence), detectedAt, detectedAt, detectedAt]
  );
  return findById(conn, id);
}

async function listAdminCases(conn, { status, bookingId, fromUtc, toUtc, limit, offset }) {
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
    where.push('detected_at >= ?');
    params.push(fromUtc);
  }
  if (toUtc) {
    where.push('detected_at < ?');
    params.push(toUtc);
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const fetchLimit = limit + 1;
  params.push(String(fetchLimit), String(offset));

  const [rows] = await conn.execute(
    `SELECT ${CASE_COLUMNS}
     FROM payment_cases
     ${whereSql}
     ORDER BY detected_at DESC, id DESC
     LIMIT ? OFFSET ?`,
    params
  );
  return rows;
}

module.exports = {
  toPaymentCaseDto,
  findByKey,
  findById,
  insertCase,
  listAdminCases
};
