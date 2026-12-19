const crypto = require('node:crypto');
const { formatUtcTimestamp, parseMoneyBigInt } = require('@travel-booking/shared-utils');
const { mysqlUtcToEpochMicros } = require('../utils/time');

const SCHEDULE_COLUMNS = [
  'id',
  'route_id',
  'fleet_id',
  'departure_at',
  'arrival_at',
  'unit_price',
  'currency',
  'status',
  'origin_city',
  'destination_city',
  'boarding_point',
  'dropping_point',
  'fleet_code',
  'fleet_name',
  'vehicle_type',
  'capacity',
  'published_at',
  'cancelled_at',
  'created_at',
  'updated_at'
].join(', ');

function computeBookable(row, availableSeats, nowUtc, cutoffSeconds) {
  if (row.status !== 'PUBLISHED' || availableSeats <= 0) {
    return false;
  }
  const nowMicros = mysqlUtcToEpochMicros(nowUtc);
  const depMicros = mysqlUtcToEpochMicros(row.departure_at);
  return nowMicros < depMicros - BigInt(cutoffSeconds) * 1_000_000n;
}

function toTripDto(row, { availableSeats, nowUtc, cutoffSeconds }) {
  const avail = Number(availableSeats || 0);
  return {
    schedule_id: row.id,
    route_id: row.route_id,
    fleet_id: row.fleet_id,
    origin_city: row.origin_city,
    destination_city: row.destination_city,
    boarding_point: row.boarding_point,
    dropping_point: row.dropping_point,
    fleet_code: row.fleet_code,
    fleet_name: row.fleet_name,
    vehicle_type: row.vehicle_type,
    departure_at: formatUtcTimestamp(row.departure_at),
    arrival_at: formatUtcTimestamp(row.arrival_at),
    unit_price: parseMoneyBigInt(row.unit_price, 'unit_price'),
    currency: row.currency,
    capacity: Number(row.capacity),
    available_seats: avail,
    bookable: computeBookable(row, avail, nowUtc, cutoffSeconds),
    status: row.status
  };
}

function toAdminScheduleDto(row, opts) {
  return {
    ...toTripDto(row, opts),
    published_at: row.published_at ? formatUtcTimestamp(row.published_at) : null,
    cancelled_at: row.cancelled_at ? formatUtcTimestamp(row.cancelled_at) : null,
    created_at: formatUtcTimestamp(row.created_at),
    updated_at: formatUtcTimestamp(row.updated_at)
  };
}

function toSeatPublicDto(row) {
  return {
    schedule_seat_id: row.id,
    seat_label: row.seat_label,
    sort_order: Number(row.sort_order),
    availability: row.status === 'AVAILABLE' ? 'AVAILABLE' : 'UNAVAILABLE'
  };
}

async function findById(conn, id) {
  const [rows] = await conn.execute(`SELECT ${SCHEDULE_COLUMNS} FROM schedules WHERE id = ?`, [id]);
  return rows[0] || null;
}

async function findByIdForUpdate(conn, id) {
  const [rows] = await conn.execute(`SELECT ${SCHEDULE_COLUMNS} FROM schedules WHERE id = ? FOR UPDATE`, [id]);
  return rows[0] || null;
}

async function hasFleetOverlap(conn, { fleetId, departureAt, arrivalAt, excludeScheduleId = null }) {
  if (excludeScheduleId) {
    const [rows] = await conn.execute(
      `SELECT id
       FROM schedules
       WHERE fleet_id = ?
         AND status <> 'CANCELLED'
         AND id <> ?
         AND departure_at < ?
         AND arrival_at > ?
       LIMIT 1`,
      [fleetId, excludeScheduleId, arrivalAt, departureAt]
    );
    return rows.length > 0;
  }

  const [rows] = await conn.execute(
    `SELECT id
     FROM schedules
     WHERE fleet_id = ?
       AND status <> 'CANCELLED'
       AND departure_at < ?
       AND arrival_at > ?
     LIMIT 1`,
    [fleetId, arrivalAt, departureAt]
  );
  return rows.length > 0;
}

async function insertSchedule(conn, {
  id,
  route,
  fleet,
  departureAt,
  arrivalAt,
  unitPrice,
  nowUtc
}) {
  await conn.execute(
    `INSERT INTO schedules
      (id, route_id, fleet_id, departure_at, arrival_at, unit_price, currency, status,
       origin_city, destination_city, boarding_point, dropping_point,
       fleet_code, fleet_name, vehicle_type, capacity,
       published_at, cancelled_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'IDR', 'DRAFT', ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`,
    [
      id,
      route.id,
      fleet.id,
      departureAt,
      arrivalAt,
      unitPrice,
      route.origin_city,
      route.destination_city,
      route.boarding_point,
      route.dropping_point,
      fleet.fleet_code,
      fleet.name,
      fleet.vehicle_type,
      fleet.capacity,
      nowUtc,
      nowUtc
    ]
  );
  return findById(conn, id);
}

async function insertScheduleSeatsFromLayout(conn, { scheduleId, fleetSeats, nowUtc }) {
  let count = 0;
  for (const seat of fleetSeats) {
    const id = crypto.randomUUID();
    const [result] = await conn.execute(
      `INSERT INTO schedule_seats
        (id, schedule_id, seat_label, sort_order, status, reservation_id, booking_id, expires_at, sold_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'AVAILABLE', NULL, NULL, NULL, NULL, ?, ?)`,
      [id, scheduleId, seat.seat_label, seat.sort_order, nowUtc, nowUtc]
    );
    count += result.affectedRows;
  }
  return count;
}

async function countScheduleSeats(conn, scheduleId) {
  const [rows] = await conn.execute(
    `SELECT
       COUNT(*) AS total_seats,
       SUM(CASE WHEN status = 'AVAILABLE' THEN 1 ELSE 0 END) AS available_seats,
       SUM(CASE WHEN status = 'HELD' THEN 1 ELSE 0 END) AS held_seats,
       SUM(CASE WHEN status = 'SOLD' THEN 1 ELSE 0 END) AS sold_seats
     FROM schedule_seats
     WHERE schedule_id = ?`,
    [scheduleId]
  );
  const r = rows[0] || {};
  return {
    totalSeats: Number(r.total_seats || 0),
    availableSeats: Number(r.available_seats || 0),
    heldSeats: Number(r.held_seats || 0),
    soldSeats: Number(r.sold_seats || 0)
  };
}

async function countAvailableSeatsByScheduleIds(conn, scheduleIds) {
  const map = new Map();
  if (!scheduleIds || scheduleIds.length === 0) {
    return map;
  }
  const placeholders = scheduleIds.map(() => '?').join(', ');
  const [rows] = await conn.execute(
    `SELECT schedule_id, COUNT(*) AS available_seats
     FROM schedule_seats
     WHERE schedule_id IN (${placeholders}) AND status = 'AVAILABLE'
     GROUP BY schedule_id`,
    scheduleIds
  );
  for (const row of rows) {
    map.set(row.schedule_id, Number(row.available_seats || 0));
  }
  return map;
}

async function hasReservationHistoryForSchedule(conn, scheduleId) {
  const [resRows] = await conn.execute(
    'SELECT id FROM reservations WHERE schedule_id = ? LIMIT 1',
    [scheduleId]
  );
  if (resRows.length > 0) {
    return true;
  }
  const [opRows] = await conn.execute(
    'SELECT id FROM seat_operations WHERE schedule_id = ? LIMIT 1',
    [scheduleId]
  );
  return opRows.length > 0;
}

async function updateDraftSchedule(conn, {
  id,
  route,
  fleet,
  departureAt,
  arrivalAt,
  unitPrice,
  nowUtc
}) {
  await conn.execute(
    `UPDATE schedules
     SET route_id = ?, fleet_id = ?, departure_at = ?, arrival_at = ?, unit_price = ?,
         origin_city = ?, destination_city = ?, boarding_point = ?, dropping_point = ?,
         fleet_code = ?, fleet_name = ?, vehicle_type = ?, capacity = ?, updated_at = ?
     WHERE id = ? AND status = 'DRAFT'`,
    [
      route.id,
      fleet.id,
      departureAt,
      arrivalAt,
      unitPrice,
      route.origin_city,
      route.destination_city,
      route.boarding_point,
      route.dropping_point,
      fleet.fleet_code,
      fleet.name,
      fleet.vehicle_type,
      fleet.capacity,
      nowUtc,
      id
    ]
  );
  return findById(conn, id);
}

async function deleteScheduleSeats(conn, scheduleId) {
  await conn.execute('DELETE FROM schedule_seats WHERE schedule_id = ?', [scheduleId]);
}

async function markPublished(conn, { id, nowUtc }) {
  const [result] = await conn.execute(
    `UPDATE schedules
     SET status = 'PUBLISHED', published_at = ?, updated_at = ?
     WHERE id = ? AND status = 'DRAFT'`,
    [nowUtc, nowUtc, id]
  );
  return result.affectedRows === 1;
}

async function markDraftCancelled(conn, { id, nowUtc }) {
  const [result] = await conn.execute(
    `UPDATE schedules
     SET status = 'CANCELLED', cancelled_at = ?, updated_at = ?
     WHERE id = ? AND status = 'DRAFT'`,
    [nowUtc, nowUtc, id]
  );
  return result.affectedRows === 1;
}

async function listAdminSchedules(conn, { status, routeId, fleetId, fromUtc, toUtc, limit, offset }) {
  const where = [];
  const params = [];
  if (status) {
    where.push('status = ?');
    params.push(status);
  }
  if (routeId) {
    where.push('route_id = ?');
    params.push(routeId);
  }
  if (fleetId) {
    where.push('fleet_id = ?');
    params.push(fleetId);
  }
  if (fromUtc) {
    where.push('departure_at >= ?');
    params.push(fromUtc);
  }
  if (toUtc) {
    where.push('departure_at < ?');
    params.push(toUtc);
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const fetchLimit = limit + 1;
  params.push(String(fetchLimit), String(offset));

  const [rows] = await conn.execute(
    `SELECT ${SCHEDULE_COLUMNS}
     FROM schedules
     ${whereSql}
     ORDER BY departure_at ASC, id ASC
     LIMIT ? OFFSET ?`,
    params
  );
  return rows;
}

async function searchPublishedTrips(conn, {
  originCity,
  destinationCity,
  startUtc,
  endUtc,
  minDepartureUtc,
  vehicleType,
  limit,
  offset
}) {
  const where = [
    'origin_city = ?',
    'destination_city = ?',
    "status = 'PUBLISHED'",
    'departure_at >= ?',
    'departure_at < ?',
    'departure_at > ?'
  ];
  const params = [originCity, destinationCity, startUtc, endUtc, minDepartureUtc];
  if (vehicleType) {
    where.push('vehicle_type = ?');
    params.push(vehicleType);
  }
  const fetchLimit = limit + 1;
  params.push(String(fetchLimit), String(offset));

  const [rows] = await conn.execute(
    `SELECT ${SCHEDULE_COLUMNS}
     FROM schedules
     WHERE ${where.join(' AND ')}
     ORDER BY departure_at ASC, id ASC
     LIMIT ? OFFSET ?`,
    params
  );
  return rows;
}

async function listScheduleSeatsPublic(conn, scheduleId) {
  const [rows] = await conn.execute(
    `SELECT id, seat_label, sort_order, status
     FROM schedule_seats
     WHERE schedule_id = ?
     ORDER BY sort_order ASC, id ASC`,
    [scheduleId]
  );
  return rows;
}

async function findDueForDeparture(conn, { nowUtc, batchSize }) {
  const [rows] = await conn.execute(
    `SELECT id
     FROM schedules
     WHERE status = 'PUBLISHED' AND departure_at <= ?
     ORDER BY departure_at ASC, id ASC
     LIMIT ?`,
    [nowUtc, String(batchSize)]
  );
  return rows.map((r) => r.id);
}

async function findDueForCompletion(conn, { nowUtc, batchSize }) {
  const [rows] = await conn.execute(
    `SELECT id
     FROM schedules
     WHERE status = 'DEPARTED' AND arrival_at <= ?
     ORDER BY arrival_at ASC, id ASC
     LIMIT ?`,
    [nowUtc, String(batchSize)]
  );
  return rows.map((r) => r.id);
}

async function transitionPublishedToDeparted(conn, { id, nowUtc }) {
  const [result] = await conn.execute(
    `UPDATE schedules
     SET status = 'DEPARTED', updated_at = ?
     WHERE id = ? AND status = 'PUBLISHED' AND departure_at <= ?`,
    [nowUtc, id, nowUtc]
  );
  return result.affectedRows === 1;
}

async function transitionDepartedToCompleted(conn, { id, nowUtc }) {
  const [result] = await conn.execute(
    `UPDATE schedules
     SET status = 'COMPLETED', updated_at = ?
     WHERE id = ? AND status = 'DEPARTED' AND arrival_at <= ?`,
    [nowUtc, id, nowUtc]
  );
  return result.affectedRows === 1;
}

async function queryMetrics(conn, { startUtc, endUtc }) {
  const [schedRows] = await conn.execute(
    `SELECT
       COUNT(*) AS total_schedules,
       SUM(CASE WHEN status = 'DRAFT' THEN 1 ELSE 0 END) AS draft_schedules,
       SUM(CASE WHEN status = 'PUBLISHED' THEN 1 ELSE 0 END) AS published_schedules,
       SUM(CASE WHEN status = 'CANCELLED' THEN 1 ELSE 0 END) AS cancelled_schedules,
       SUM(CASE WHEN status = 'DEPARTED' THEN 1 ELSE 0 END) AS departed_schedules,
       SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed_schedules
     FROM schedules
     WHERE departure_at >= ? AND departure_at < ?`,
    [startUtc, endUtc]
  );
  const [seatRows] = await conn.execute(
    `SELECT COUNT(*) AS seats_sold
     FROM schedule_seats ss
     INNER JOIN schedules s ON s.id = ss.schedule_id
     WHERE s.departure_at >= ? AND s.departure_at < ?
       AND ss.status = 'SOLD'`,
    [startUtc, endUtc]
  );
  const s = schedRows[0] || {};
  const sold = seatRows[0] || {};
  return {
    total_schedules: Number(s.total_schedules || 0),
    draft_schedules: Number(s.draft_schedules || 0),
    published_schedules: Number(s.published_schedules || 0),
    cancelled_schedules: Number(s.cancelled_schedules || 0),
    departed_schedules: Number(s.departed_schedules || 0),
    completed_schedules: Number(s.completed_schedules || 0),
    seats_sold: Number(sold.seats_sold || 0)
  };
}

module.exports = {
  computeBookable,
  toTripDto,
  toAdminScheduleDto,
  toSeatPublicDto,
  findById,
  findByIdForUpdate,
  hasFleetOverlap,
  insertSchedule,
  insertScheduleSeatsFromLayout,
  countScheduleSeats,
  countAvailableSeatsByScheduleIds,
  hasReservationHistoryForSchedule,
  updateDraftSchedule,
  deleteScheduleSeats,
  markPublished,
  markDraftCancelled,
  listAdminSchedules,
  searchPublishedTrips,
  listScheduleSeatsPublic,
  findDueForDeparture,
  findDueForCompletion,
  transitionPublishedToDeparted,
  transitionDepartedToCompleted,
  queryMetrics
};
