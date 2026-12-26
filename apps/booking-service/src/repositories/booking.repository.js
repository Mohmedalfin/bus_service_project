const { formatUtcTimestamp, parseMoneyBigInt } = require('@travel-booking/shared-utils');

const BOOKING_COLUMNS = [
  'id',
  'customer_id',
  'schedule_id',
  'reservation_id',
  'idempotency_key',
  'request_fingerprint',
  'status',
  'issuance_status',
  'seat_count',
  'contact_name',
  'contact_email',
  'contact_phone',
  'unit_price',
  'total_amount',
  'currency',
  'trip_snapshot',
  'held_at',
  'expires_at',
  'departure_at',
  'payment_id',
  'verified_paid_at',
  'close_reason',
  'exception_reason',
  'payment_case_id',
  'confirmed_at',
  'finalized_at',
  'closed_at',
  'state_version',
  'created_at',
  'updated_at'
].join(', ');

function parseJsonColumn(val) {
  if (val === null || val === undefined) {
    return null;
  }
  return typeof val === 'string' ? JSON.parse(val) : val;
}

function toBookingStatusDto(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    status: row.status,
    issuance_status: row.issuance_status,
    schedule_id: row.schedule_id,
    seat_count: Number(row.seat_count),
    unit_price: row.unit_price === null ? null : parseMoneyBigInt(row.unit_price, 'unit_price'),
    total_amount: row.total_amount === null ? null : parseMoneyBigInt(row.total_amount, 'total_amount'),
    currency: row.currency,
    held_at: row.held_at ? formatUtcTimestamp(row.held_at) : null,
    expires_at: row.expires_at ? formatUtcTimestamp(row.expires_at) : null,
    confirmed_at: row.confirmed_at ? formatUtcTimestamp(row.confirmed_at) : null,
    close_reason: row.close_reason || null,
    exception_reason: row.exception_reason || null,
    created_at: formatUtcTimestamp(row.created_at),
    updated_at: formatUtcTimestamp(row.updated_at)
  };
}

function toBookingItemDto(row) {
  return {
    id: row.id,
    schedule_seat_id: row.schedule_seat_id,
    seat_label: row.seat_label,
    passenger_name: row.passenger_name
  };
}

function toBookingDetailBaseDto(row, itemRows, { includeContact = true } = {}) {
  const base = {
    ...toBookingStatusDto(row),
    customer_id: row.customer_id,
    reservation_id: row.reservation_id,
    trip_snapshot: parseJsonColumn(row.trip_snapshot),
    items: itemRows.map(toBookingItemDto)
  };
  if (includeContact) {
    base.contact = {
      name: row.contact_name,
      email: row.contact_email,
      phone: row.contact_phone
    };
  }
  return base;
}

async function getDbUtcNow(conn) {
  const [rows] = await conn.query('SELECT UTC_TIMESTAMP(6) AS now_utc');
  return rows[0].now_utc;
}

async function findById(conn, id) {
  const [rows] = await conn.execute(`SELECT ${BOOKING_COLUMNS} FROM bookings WHERE id = ?`, [id]);
  return rows[0] || null;
}

async function findByIdForUpdate(conn, id) {
  const [rows] = await conn.execute(`SELECT ${BOOKING_COLUMNS} FROM bookings WHERE id = ? FOR UPDATE`, [id]);
  return rows[0] || null;
}

async function findByCustomerIdempotency(conn, { customerId, idempotencyKey }) {
  const [rows] = await conn.execute(
    `SELECT ${BOOKING_COLUMNS} FROM bookings WHERE customer_id = ? AND idempotency_key = ?`,
    [customerId, idempotencyKey]
  );
  return rows[0] || null;
}

async function listItemsByBookingId(conn, bookingId) {
  const [rows] = await conn.execute(
    `SELECT id, booking_id, schedule_seat_id, seat_label, passenger_name
     FROM booking_items
     WHERE booking_id = ?
     ORDER BY schedule_seat_id ASC, id ASC`,
    [bookingId]
  );
  return rows;
}

async function insertCreatingBooking(conn, {
  id,
  customerId,
  scheduleId,
  reservationId,
  idempotencyKey,
  requestFingerprint,
  seatCount,
  contact,
  nowUtc
}) {
  await conn.execute(
    `INSERT INTO bookings
      (id, customer_id, schedule_id, reservation_id, idempotency_key, request_fingerprint,
       status, issuance_status, seat_count, contact_name, contact_email, contact_phone,
       currency, state_version, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'CREATING', 'NOT_REQUESTED', ?, ?, ?, ?, 'IDR', 0, ?, ?)`,
    [
      id,
      customerId,
      scheduleId,
      reservationId,
      idempotencyKey,
      requestFingerprint,
      seatCount,
      contact.name,
      contact.email,
      contact.phone,
      nowUtc,
      nowUtc
    ]
  );
  return findById(conn, id);
}

async function insertBookingItems(conn, { bookingId, items, nowUtc }) {
  for (const item of items) {
    await conn.execute(
      `INSERT INTO booking_items
        (id, booking_id, schedule_seat_id, seat_label, passenger_name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [item.id, bookingId, item.schedule_seat_id, item.seat_label, item.passenger_name, nowUtc, nowUtc]
    );
  }
}

async function updateBookingWithVersion(conn, { id, expectedVersion, sets, params, nowUtc }) {
  const setClauses = [...sets, 'state_version = state_version + 1', 'updated_at = ?'];
  const allParams = [...params, nowUtc, id, String(expectedVersion)];
  const [result] = await conn.execute(
    `UPDATE bookings
     SET ${setClauses.join(', ')}
     WHERE id = ? AND state_version = ?`,
    allParams
  );
  return result.affectedRows === 1;
}

async function findDuePendingPaymentIds(conn, { nowUtc, batchSize }) {
  const [rows] = await conn.execute(
    `SELECT id
     FROM bookings
     WHERE status = 'PENDING_PAYMENT' AND expires_at <= ?
     ORDER BY expires_at ASC, id ASC
     LIMIT ?`,
    [nowUtc, String(batchSize)]
  );
  return rows.map((r) => r.id);
}

async function findExceptionIdsWithoutCaseJob(conn, { batchSize }) {
  const [rows] = await conn.execute(
    `SELECT b.id
     FROM bookings b
     LEFT JOIN recovery_jobs j ON j.resource_id = b.id AND j.job_type = 'RECONCILE_BOOKING'
     WHERE b.status = 'PAYMENT_EXCEPTION' AND b.payment_case_id IS NULL AND j.id IS NULL
     ORDER BY b.updated_at ASC, b.id ASC
     LIMIT ?`,
    [String(batchSize)]
  );
  return rows.map((r) => r.id);
}

// Hanya referensi: state_version dan updated_at tetap menandai perubahan status terakhir.
async function linkPaymentCase(conn, { id, paymentCaseId }) {
  await conn.execute(
    'UPDATE bookings SET payment_case_id = ? WHERE id = ? AND payment_case_id IS NULL',
    [paymentCaseId, id]
  );
}

async function listBookingsByScope(conn, { customerId, status, scheduleId, fromUtc, toUtc, limit, offset }) {
  const where = [];
  const params = [];
  if (customerId) {
    where.push('customer_id = ?');
    params.push(customerId);
  }
  if (status) {
    where.push('status = ?');
    params.push(status);
  }
  if (scheduleId) {
    where.push('schedule_id = ?');
    params.push(scheduleId);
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
    `SELECT ${BOOKING_COLUMNS}
     FROM bookings
     ${whereSql}
     ORDER BY created_at DESC, id DESC
     LIMIT ? OFFSET ?`,
    params
  );
  return rows;
}

async function queryMetrics(conn, { startUtc, endUtc }) {
  const [rows] = await conn.execute(
    `SELECT
       COUNT(*) AS total_bookings,
       SUM(CASE WHEN status = 'CREATING' THEN 1 ELSE 0 END) AS creating_bookings,
       SUM(CASE WHEN status = 'PENDING_PAYMENT' THEN 1 ELSE 0 END) AS pending_payment_bookings,
       SUM(CASE WHEN status = 'CONFIRMING' THEN 1 ELSE 0 END) AS confirming_bookings,
       SUM(CASE WHEN status = 'CLOSING' THEN 1 ELSE 0 END) AS closing_bookings,
       SUM(CASE WHEN status = 'CONFIRMED' THEN 1 ELSE 0 END) AS confirmed_bookings,
       SUM(CASE WHEN status = 'EXPIRED' THEN 1 ELSE 0 END) AS expired_bookings,
       SUM(CASE WHEN status = 'CANCELLED' THEN 1 ELSE 0 END) AS cancelled_bookings,
       SUM(CASE WHEN status = 'FAILED' THEN 1 ELSE 0 END) AS failed_bookings,
       SUM(CASE WHEN status = 'PAYMENT_EXCEPTION' THEN 1 ELSE 0 END) AS payment_exception_bookings
     FROM bookings
     WHERE created_at >= ? AND created_at < ?`,
    [startUtc, endUtc]
  );
  const r = rows[0] || {};
  const [confirmedRows] = await conn.execute(
    'SELECT COUNT(*) AS count FROM bookings WHERE confirmed_at >= ? AND confirmed_at < ?',
    [startUtc, endUtc]
  );
  return {
    booking_confirmed: Number(confirmedRows[0].count),
    total_bookings: Number(r.total_bookings || 0),
    creating_bookings: Number(r.creating_bookings || 0),
    pending_payment_bookings: Number(r.pending_payment_bookings || 0),
    confirming_bookings: Number(r.confirming_bookings || 0),
    closing_bookings: Number(r.closing_bookings || 0),
    confirmed_bookings: Number(r.confirmed_bookings || 0),
    expired_bookings: Number(r.expired_bookings || 0),
    cancelled_bookings: Number(r.cancelled_bookings || 0),
    failed_bookings: Number(r.failed_bookings || 0),
    payment_exception_bookings: Number(r.payment_exception_bookings || 0)
  };
}

module.exports = {
  parseJsonColumn,
  toBookingStatusDto,
  toBookingItemDto,
  toBookingDetailBaseDto,
  getDbUtcNow,
  findById,
  findByIdForUpdate,
  findByCustomerIdempotency,
  listItemsByBookingId,
  insertCreatingBooking,
  insertBookingItems,
  updateBookingWithVersion,
  findDuePendingPaymentIds,
  findExceptionIdsWithoutCaseJob,
  linkPaymentCase,
  listBookingsByScope,
  queryMetrics
};
