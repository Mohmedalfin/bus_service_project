const { formatUtcTimestamp } = require('@travel-booking/shared-utils');
const { encodeQr } = require('../security/qr-codec');

const TICKET_COLUMNS = [
  'id',
  'issuance_operation_id',
  'booking_id',
  'booking_item_id',
  'customer_id',
  'schedule_id',
  'schedule_seat_id',
  'ticket_number',
  'qr_identifier',
  'passenger_name',
  'seat_label',
  'origin_city',
  'destination_city',
  'boarding_point',
  'dropping_point',
  'departure_at',
  'arrival_at',
  'status',
  'issued_at',
  'used_at',
  'created_at',
  'updated_at'
].join(', ');

function toTicketSummaryDto(row) {
  return {
    id: row.id,
    ticket_number: row.ticket_number,
    booking_id: row.booking_id,
    booking_item_id: row.booking_item_id,
    schedule_id: row.schedule_id,
    seat_label: row.seat_label,
    passenger_name: row.passenger_name,
    status: row.status,
    issued_at: formatUtcTimestamp(row.issued_at),
    used_at: row.used_at ? formatUtcTimestamp(row.used_at) : null
  };
}

function toTicketOwnerDto(row) {
  return {
    ...toTicketSummaryDto(row),
    trip_snapshot: {
      origin_city: row.origin_city,
      destination_city: row.destination_city,
      boarding_point: row.boarding_point,
      dropping_point: row.dropping_point,
      departure_at: formatUtcTimestamp(row.departure_at),
      arrival_at: formatUtcTimestamp(row.arrival_at)
    },
    qr_code: encodeQr(row.qr_identifier)
  };
}

function toManifestItemDto(row) {
  return {
    ticket_number: row.ticket_number,
    passenger_name: row.passenger_name,
    seat_label: row.seat_label,
    status: row.status,
    checked_in_at: row.used_at ? formatUtcTimestamp(row.used_at) : null
  };
}

function toIssueReceiptDto(opRow, ticketRows) {
  const sorted = [...ticketRows].sort((a, b) => a.booking_item_id.localeCompare(b.booking_item_id));
  return {
    schema_version: 1,
    operation_id: opRow.id,
    booking_id: opRow.booking_id,
    outcome: 'ISSUED',
    issued_at: formatUtcTimestamp(opRow.issued_at),
    tickets: sorted.map((t) => ({
      id: t.id,
      booking_item_id: t.booking_item_id,
      ticket_number: t.ticket_number
    }))
  };
}

function toCheckinReceiptDto(checkinRow, ticketNumber) {
  return {
    operation_id: checkinRow.id,
    ticket_id: checkinRow.ticket_id,
    schedule_id: checkinRow.schedule_id,
    ticket_number: ticketNumber,
    status: 'USED',
    checked_in_at: formatUtcTimestamp(checkinRow.checked_in_at)
  };
}

async function getDbUtcNow(conn) {
  const [rows] = await conn.query('SELECT UTC_TIMESTAMP(6) AS now_utc');
  return rows[0].now_utc;
}

async function findIssuanceById(conn, operationId) {
  const [rows] = await conn.execute(
    'SELECT id, booking_id, fingerprint, expected_count, confirmation_evidence, issued_at, created_at FROM issuance_operations WHERE id = ?',
    [operationId]
  );
  return rows[0] || null;
}

async function findIssuanceByBookingId(conn, bookingId) {
  const [rows] = await conn.execute(
    'SELECT id, booking_id, fingerprint, expected_count, confirmation_evidence, issued_at, created_at FROM issuance_operations WHERE booking_id = ?',
    [bookingId]
  );
  return rows[0] || null;
}

async function insertIssuanceOperation(conn, {
  id,
  bookingId,
  fingerprint,
  expectedCount,
  confirmationEvidence,
  issuedAt
}) {
  await conn.execute(
    `INSERT INTO issuance_operations
      (id, booking_id, fingerprint, expected_count, confirmation_evidence, issued_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, bookingId, fingerprint, expectedCount, JSON.stringify(confirmationEvidence), issuedAt, issuedAt]
  );
  return findIssuanceById(conn, id);
}

async function insertTicket(conn, t) {
  await conn.execute(
    `INSERT INTO tickets
      (id, issuance_operation_id, booking_id, booking_item_id, customer_id, schedule_id, schedule_seat_id,
       ticket_number, qr_identifier, passenger_name, seat_label,
       origin_city, destination_city, boarding_point, dropping_point, departure_at, arrival_at,
       status, issued_at, used_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ISSUED', ?, NULL, ?, ?)`,
    [
      t.id,
      t.issuanceOperationId,
      t.bookingId,
      t.bookingItemId,
      t.customerId,
      t.scheduleId,
      t.scheduleSeatId,
      t.ticketNumber,
      t.qrIdentifier,
      t.passengerName,
      t.seatLabel,
      t.originCity,
      t.destinationCity,
      t.boardingPoint,
      t.droppingPoint,
      t.departureAt,
      t.arrivalAt,
      t.issuedAt,
      t.issuedAt,
      t.issuedAt
    ]
  );
}

async function listTicketsByBookingId(conn, bookingId) {
  const [rows] = await conn.execute(
    `SELECT ${TICKET_COLUMNS} FROM tickets WHERE booking_id = ? ORDER BY seat_label ASC, id ASC`,
    [bookingId]
  );
  return rows;
}

async function findTicketByIdAndCustomer(conn, { ticketId, customerId }) {
  const [rows] = await conn.execute(
    `SELECT ${TICKET_COLUMNS} FROM tickets WHERE id = ? AND customer_id = ?`,
    [ticketId, customerId]
  );
  return rows[0] || null;
}

async function findTicketByQr(conn, qrBuffer) {
  const [rows] = await conn.execute(
    `SELECT ${TICKET_COLUMNS} FROM tickets WHERE qr_identifier = ?`,
    [qrBuffer]
  );
  return rows[0] || null;
}

async function findTicketByQrForUpdate(conn, qrBuffer) {
  const [rows] = await conn.execute(
    `SELECT ${TICKET_COLUMNS} FROM tickets WHERE qr_identifier = ? FOR UPDATE`,
    [qrBuffer]
  );
  return rows[0] || null;
}

async function findTicketById(conn, ticketId) {
  const [rows] = await conn.execute(`SELECT ${TICKET_COLUMNS} FROM tickets WHERE id = ?`, [ticketId]);
  return rows[0] || null;
}

async function markTicketUsedConditional(conn, { ticketId, scheduleId, nowUtc }) {
  const [res] = await conn.execute(
    `UPDATE tickets
     SET status = 'USED', used_at = ?, updated_at = ?
     WHERE id = ? AND schedule_id = ? AND status = 'ISSUED'`,
    [nowUtc, nowUtc, ticketId, scheduleId]
  );
  return res.affectedRows === 1;
}

async function findCheckinById(conn, operationId) {
  const [rows] = await conn.execute(
    'SELECT id, ticket_id, schedule_id, operator_id, fingerprint, checked_in_at, request_id, authorization_evidence, created_at FROM checkins WHERE id = ?',
    [operationId]
  );
  return rows[0] || null;
}

async function insertCheckin(conn, {
  id,
  ticketId,
  scheduleId,
  operatorId,
  fingerprint,
  checkedInAt,
  requestId,
  authorizationEvidence
}) {
  await conn.execute(
    `INSERT INTO checkins
      (id, ticket_id, schedule_id, operator_id, fingerprint, checked_in_at, request_id, authorization_evidence, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, ticketId, scheduleId, operatorId, fingerprint, checkedInAt, requestId || 'system', JSON.stringify(authorizationEvidence), checkedInAt]
  );
  return findCheckinById(conn, id);
}

async function listManifestBySchedule(conn, { scheduleId, limit, offset }) {
  const fetchLimit = limit + 1;
  const [rows] = await conn.execute(
    `SELECT ticket_number, passenger_name, seat_label, status, used_at
     FROM tickets
     WHERE schedule_id = ?
     ORDER BY seat_label ASC, id ASC
     LIMIT ? OFFSET ?`,
    [scheduleId, String(fetchLimit), String(offset)]
  );
  return rows;
}

async function queryMetrics(conn, { startUtc, endUtc }) {
  const [issuedRows] = await conn.execute(
    'SELECT COUNT(*) AS tickets_issued FROM tickets WHERE issued_at >= ? AND issued_at < ?',
    [startUtc, endUtc]
  );
  const [usedRows] = await conn.execute(
    'SELECT COUNT(*) AS checkins FROM tickets WHERE status = "USED" AND used_at >= ? AND used_at < ?',
    [startUtc, endUtc]
  );
  return {
    tickets_issued: Number((issuedRows[0] && issuedRows[0].tickets_issued) || 0),
    checkins: Number((usedRows[0] && usedRows[0].checkins) || 0)
  };
}

module.exports = {
  toTicketSummaryDto,
  toTicketOwnerDto,
  toManifestItemDto,
  toIssueReceiptDto,
  toCheckinReceiptDto,
  getDbUtcNow,
  findIssuanceById,
  findIssuanceByBookingId,
  insertIssuanceOperation,
  insertTicket,
  listTicketsByBookingId,
  findTicketByIdAndCustomer,
  findTicketByQr,
  findTicketByQrForUpdate,
  findTicketById,
  markTicketUsedConditional,
  findCheckinById,
  insertCheckin,
  listManifestBySchedule,
  queryMetrics
};
