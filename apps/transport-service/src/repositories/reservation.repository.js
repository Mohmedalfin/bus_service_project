const { formatUtcTimestamp, parseMoneyBigInt } = require('@travel-booking/shared-utils');

const RESERVATION_COLUMNS = [
  'id',
  'booking_id',
  'schedule_id',
  'status',
  'seat_count',
  'held_at',
  'expires_at',
  'finalized_at',
  'released_at',
  'unit_price',
  'total_amount',
  'currency',
  'trip_snapshot',
  'created_at',
  'updated_at'
].join(', ');

function parseJsonColumn(val) {
  if (val === null || val === undefined) {
    return null;
  }
  if (typeof val === 'string') {
    return JSON.parse(val);
  }
  return val;
}

function toReservationEvidenceDto(row) {
  if (!row) {
    return null;
  }
  return {
    schema_version: 1,
    reservation_id: row.id,
    booking_id: row.booking_id,
    schedule_id: row.schedule_id,
    status: row.status,
    seat_count: Number(row.seat_count),
    held_at: formatUtcTimestamp(row.held_at),
    expires_at: formatUtcTimestamp(row.expires_at),
    finalized_at: row.finalized_at ? formatUtcTimestamp(row.finalized_at) : null,
    released_at: row.released_at ? formatUtcTimestamp(row.released_at) : null,
    unit_price: parseMoneyBigInt(row.unit_price, 'unit_price'),
    total_amount: parseMoneyBigInt(row.total_amount, 'total_amount'),
    currency: row.currency,
    trip_snapshot: parseJsonColumn(row.trip_snapshot)
  };
}

async function findById(conn, id) {
  const [rows] = await conn.execute(`SELECT ${RESERVATION_COLUMNS} FROM reservations WHERE id = ?`, [id]);
  return rows[0] || null;
}

async function findByIdForUpdate(conn, id) {
  const [rows] = await conn.execute(`SELECT ${RESERVATION_COLUMNS} FROM reservations WHERE id = ? FOR UPDATE`, [id]);
  return rows[0] || null;
}

async function findByBookingIdForUpdate(conn, bookingId) {
  const [rows] = await conn.execute(`SELECT ${RESERVATION_COLUMNS} FROM reservations WHERE booking_id = ? FOR UPDATE`, [bookingId]);
  return rows[0] || null;
}

async function lockScheduleSeatsSorted(conn, seatIds) {
  const sortedIds = [...new Set(seatIds)].sort();
  const byId = new Map();
  for (const id of sortedIds) {
    const [rows] = await conn.execute(
      `SELECT id, schedule_id, seat_label, sort_order, status, reservation_id, booking_id, expires_at, sold_at
       FROM schedule_seats
       WHERE id = ?
       FOR UPDATE`,
      [id]
    );
    if (rows[0]) {
      byId.set(rows[0].id, rows[0]);
    }
  }
  return byId;
}

async function listReservationItems(conn, reservationId) {
  const [rows] = await conn.execute(
    `SELECT reservation_id, schedule_seat_id, schedule_id, seat_label
     FROM reservation_items
     WHERE reservation_id = ?
     ORDER BY schedule_seat_id ASC`,
    [reservationId]
  );
  return rows;
}

async function insertReservation(conn, {
  id,
  bookingId,
  scheduleId,
  seatCount,
  heldAt,
  expiresAt,
  unitPrice,
  totalAmount,
  tripSnapshot,
  nowUtc
}) {
  await conn.execute(
    `INSERT INTO reservations
      (id, booking_id, schedule_id, status, seat_count, held_at, expires_at, finalized_at, released_at,
       unit_price, total_amount, currency, trip_snapshot, created_at, updated_at)
     VALUES (?, ?, ?, 'HELD', ?, ?, ?, NULL, NULL, ?, ?, 'IDR', ?, ?, ?)`,
    [
      id,
      bookingId,
      scheduleId,
      seatCount,
      heldAt,
      expiresAt,
      unitPrice,
      totalAmount,
      JSON.stringify(tripSnapshot),
      nowUtc,
      nowUtc
    ]
  );
}

async function insertReservationItems(conn, { reservationId, scheduleId, items, nowUtc }) {
  for (const item of items) {
    await conn.execute(
      `INSERT INTO reservation_items
        (reservation_id, schedule_seat_id, schedule_id, seat_label, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [reservationId, item.schedule_seat_id, scheduleId, item.seat_label, nowUtc]
    );
  }
}

async function holdScheduleSeatConditional(conn, {
  seatId,
  scheduleId,
  reservationId,
  bookingId,
  expiresAt,
  nowUtc
}) {
  const [result] = await conn.execute(
    `UPDATE schedule_seats
     SET status = 'HELD', reservation_id = ?, booking_id = ?, expires_at = ?, sold_at = NULL, updated_at = ?
     WHERE id = ? AND schedule_id = ? AND status = 'AVAILABLE'`,
    [reservationId, bookingId, expiresAt, nowUtc, seatId, scheduleId]
  );
  return result.affectedRows === 1;
}

async function finalizeScheduleSeatConditional(conn, {
  seatId,
  scheduleId,
  reservationId,
  bookingId,
  nowUtc
}) {
  const [result] = await conn.execute(
    `UPDATE schedule_seats
     SET status = 'SOLD', sold_at = ?, updated_at = ?
     WHERE id = ? AND schedule_id = ? AND status = 'HELD' AND reservation_id = ? AND booking_id = ?`,
    [nowUtc, nowUtc, seatId, scheduleId, reservationId, bookingId]
  );
  return result.affectedRows === 1;
}

async function markReservationSoldConditional(conn, { reservationId, bookingId, scheduleId, nowUtc }) {
  const [result] = await conn.execute(
    `UPDATE reservations
     SET status = 'SOLD', finalized_at = ?, updated_at = ?
     WHERE id = ? AND booking_id = ? AND schedule_id = ? AND status = 'HELD'`,
    [nowUtc, nowUtc, reservationId, bookingId, scheduleId]
  );
  return result.affectedRows === 1;
}

async function releaseScheduleSeatConditional(conn, {
  seatId,
  scheduleId,
  reservationId,
  bookingId,
  nowUtc
}) {
  const [result] = await conn.execute(
    `UPDATE schedule_seats
     SET status = 'AVAILABLE', reservation_id = NULL, booking_id = NULL, expires_at = NULL, sold_at = NULL, updated_at = ?
     WHERE id = ? AND schedule_id = ? AND status = 'HELD' AND reservation_id = ? AND booking_id = ?`,
    [nowUtc, seatId, scheduleId, reservationId, bookingId]
  );
  return result.affectedRows === 1;
}

async function markReservationReleasedConditional(conn, { reservationId, bookingId, scheduleId, nowUtc }) {
  const [result] = await conn.execute(
    `UPDATE reservations
     SET status = 'RELEASED', released_at = ?, updated_at = ?
     WHERE id = ? AND booking_id = ? AND schedule_id = ? AND status = 'HELD'`,
    [nowUtc, nowUtc, reservationId, bookingId, scheduleId]
  );
  return result.affectedRows === 1;
}

module.exports = {
  toReservationEvidenceDto,
  findById,
  findByIdForUpdate,
  findByBookingIdForUpdate,
  lockScheduleSeatsSorted,
  listReservationItems,
  insertReservation,
  insertReservationItems,
  holdScheduleSeatConditional,
  finalizeScheduleSeatConditional,
  markReservationSoldConditional,
  releaseScheduleSeatConditional,
  markReservationReleasedConditional
};
