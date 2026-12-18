const { formatUtcTimestamp } = require('@travel-booking/shared-utils');

const OP_COLUMNS = [
  'id',
  'operation_type',
  'booking_id',
  'schedule_id',
  'requested_reservation_id',
  'reservation_id',
  'request_fingerprint',
  'outcome',
  'result_code',
  'result_evidence',
  'created_at'
].join(', ');

function parseJsonColumn(val) {
  if (typeof val === 'string') {
    return JSON.parse(val);
  }
  return val;
}

function toReceiptDto(row) {
  if (!row) {
    return null;
  }
  return {
    schema_version: 1,
    operation_id: row.id,
    operation_type: row.operation_type,
    booking_id: row.booking_id,
    schedule_id: row.schedule_id,
    reservation_id: row.reservation_id || row.requested_reservation_id,
    outcome: row.outcome,
    result_code: row.result_code,
    committed_at: formatUtcTimestamp(row.created_at),
    evidence: parseJsonColumn(row.result_evidence)
  };
}

async function findById(conn, operationId) {
  const [rows] = await conn.execute(`SELECT ${OP_COLUMNS} FROM seat_operations WHERE id = ?`, [operationId]);
  return rows[0] || null;
}

async function insertOperation(conn, {
  id,
  operationType,
  bookingId,
  scheduleId,
  requestedReservationId,
  reservationId,
  requestFingerprint,
  outcome,
  resultCode,
  resultEvidence,
  createdAt
}) {
  await conn.execute(
    `INSERT INTO seat_operations
      (id, operation_type, booking_id, schedule_id, requested_reservation_id, reservation_id,
       request_fingerprint, outcome, result_code, result_evidence, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      operationType,
      bookingId,
      scheduleId,
      requestedReservationId,
      reservationId,
      requestFingerprint,
      outcome,
      resultCode,
      JSON.stringify(resultEvidence),
      createdAt
    ]
  );
  return {
    id,
    operation_type: operationType,
    booking_id: bookingId,
    schedule_id: scheduleId,
    requested_reservation_id: requestedReservationId,
    reservation_id: reservationId,
    request_fingerprint: requestFingerprint,
    outcome,
    result_code: resultCode,
    result_evidence: resultEvidence,
    created_at: createdAt
  };
}

module.exports = {
  toReceiptDto,
  findById,
  insertOperation
};
