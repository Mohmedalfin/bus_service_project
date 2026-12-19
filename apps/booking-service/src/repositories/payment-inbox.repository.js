const { formatUtcTimestamp } = require('@travel-booking/shared-utils');

const INBOX_COLUMNS = [
  'event_id',
  'claimed_booking_id',
  'booking_id',
  'payment_id',
  'fingerprint',
  'outcome',
  'result_code',
  'received_at',
  'evidence'
].join(', ');

function toInboxReceiptDto(row) {
  if (!row) {
    return null;
  }
  return {
    event_id: row.event_id,
    booking_id: row.claimed_booking_id,
    outcome: row.outcome,
    result_code: row.result_code,
    received_at: formatUtcTimestamp(row.received_at)
  };
}

async function findByEventId(conn, eventId) {
  const [rows] = await conn.execute(`SELECT ${INBOX_COLUMNS} FROM payment_inbox WHERE event_id = ?`, [eventId]);
  return rows[0] || null;
}

async function listAppliedForBooking(conn, bookingId) {
  const [rows] = await conn.execute(
    `SELECT ${INBOX_COLUMNS}
     FROM payment_inbox
     WHERE booking_id = ? AND outcome = 'APPLIED'
     ORDER BY received_at DESC, event_id DESC`,
    [bookingId]
  );
  return rows;
}

async function insertInboxEvent(conn, {
  eventId,
  claimedBookingId,
  bookingId,
  paymentId,
  fingerprint,
  outcome,
  resultCode,
  receivedAt,
  evidence
}) {
  await conn.execute(
    `INSERT INTO payment_inbox
      (event_id, claimed_booking_id, booking_id, payment_id, fingerprint, outcome, result_code, received_at, evidence)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      eventId,
      claimedBookingId,
      bookingId,
      paymentId,
      fingerprint,
      outcome,
      resultCode,
      receivedAt,
      JSON.stringify(evidence)
    ]
  );
  return {
    event_id: eventId,
    claimed_booking_id: claimedBookingId,
    booking_id: bookingId,
    payment_id: paymentId,
    fingerprint,
    outcome,
    result_code: resultCode,
    received_at: receivedAt,
    evidence
  };
}

module.exports = {
  toInboxReceiptDto,
  findByEventId,
  listAppliedForBooking,
  insertInboxEvent
};
