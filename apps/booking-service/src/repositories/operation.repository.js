const OP_COLUMNS = [
  'id',
  'booking_id',
  'operation_type',
  'request_fingerprint',
  'request_payload',
  'status',
  'result_code',
  'result_evidence',
  'dispatched_at',
  'completed_at',
  'created_at',
  'updated_at'
].join(', ');

async function findByBookingAndType(conn, { bookingId, operationType }) {
  const [rows] = await conn.execute(
    `SELECT ${OP_COLUMNS} FROM booking_operations WHERE booking_id = ? AND operation_type = ?`,
    [bookingId, operationType]
  );
  return rows[0] || null;
}

async function findByIdForUpdate(conn, id) {
  const [rows] = await conn.execute(
    `SELECT ${OP_COLUMNS} FROM booking_operations WHERE id = ? FOR UPDATE`,
    [id]
  );
  return rows[0] || null;
}

async function insertPlanned(conn, {
  id,
  bookingId,
  operationType,
  requestFingerprint,
  requestPayload,
  nowUtc
}) {
  await conn.execute(
    `INSERT INTO booking_operations
      (id, booking_id, operation_type, request_fingerprint, request_payload, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'PLANNED', ?, ?)`,
    [id, bookingId, operationType, requestFingerprint, JSON.stringify(requestPayload), nowUtc, nowUtc]
  );
  return findByBookingAndType(conn, { bookingId, operationType });
}

async function markDispatched(conn, { id, nowUtc }) {
  await conn.execute(
    `UPDATE booking_operations
     SET status = 'DISPATCHED', dispatched_at = COALESCE(dispatched_at, ?), updated_at = ?
     WHERE id = ? AND status IN ('PLANNED', 'UNCERTAIN', 'DISPATCHED')`,
    [nowUtc, nowUtc, id]
  );
}

async function markResult(conn, { id, status, resultCode, resultEvidence, nowUtc }) {
  const completedAt = status === 'APPLIED' || status === 'REJECTED' ? nowUtc : null;
  await conn.execute(
    `UPDATE booking_operations
     SET status = ?, result_code = ?, result_evidence = ?, completed_at = COALESCE(completed_at, ?), updated_at = ?
     WHERE id = ?`,
    [status, resultCode, resultEvidence === null ? null : JSON.stringify(resultEvidence), completedAt, nowUtc, id]
  );
}

module.exports = {
  findByBookingAndType,
  findByIdForUpdate,
  insertPlanned,
  markDispatched,
  markResult
};
