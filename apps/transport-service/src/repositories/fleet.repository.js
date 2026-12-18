const crypto = require('node:crypto');
const { formatUtcTimestamp } = require('@travel-booking/shared-utils');

const FLEET_COLUMNS = 'id, fleet_code, name, vehicle_type, capacity, status, created_at, updated_at';

function toFleetDto(row, seatRows = []) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    fleet_code: row.fleet_code,
    name: row.name,
    vehicle_type: row.vehicle_type,
    capacity: Number(row.capacity),
    status: row.status,
    seats: seatRows.map((s) => ({
      seat_label: s.seat_label,
      sort_order: Number(s.sort_order)
    })),
    created_at: formatUtcTimestamp(row.created_at),
    updated_at: formatUtcTimestamp(row.updated_at)
  };
}

async function getDbUtcNow(conn) {
  const [rows] = await conn.query('SELECT UTC_TIMESTAMP(6) AS now_utc');
  return rows[0].now_utc;
}

async function findById(conn, id) {
  const [rows] = await conn.execute(`SELECT ${FLEET_COLUMNS} FROM fleets WHERE id = ?`, [id]);
  return rows[0] || null;
}

async function findByIdForUpdate(conn, id) {
  const [rows] = await conn.execute(`SELECT ${FLEET_COLUMNS} FROM fleets WHERE id = ? FOR UPDATE`, [id]);
  return rows[0] || null;
}

async function findByIdsForUpdate(conn, ids) {
  const uniqueSorted = [...new Set(ids)].sort();
  const map = new Map();
  for (const id of uniqueSorted) {
    const row = await findByIdForUpdate(conn, id);
    if (row) {
      map.set(row.id, row);
    }
  }
  return map;
}

async function listSeatsByFleetIds(conn, fleetIds) {
  const byFleet = new Map();
  if (!fleetIds || fleetIds.length === 0) {
    return byFleet;
  }
  const placeholders = fleetIds.map(() => '?').join(', ');
  const [rows] = await conn.execute(
    `SELECT id, fleet_id, seat_label, sort_order
     FROM fleet_seats
     WHERE fleet_id IN (${placeholders})
     ORDER BY fleet_id ASC, sort_order ASC, id ASC`,
    fleetIds
  );
  for (const row of rows) {
    if (!byFleet.has(row.fleet_id)) {
      byFleet.set(row.fleet_id, []);
    }
    byFleet.get(row.fleet_id).push(row);
  }
  return byFleet;
}

async function listFleets(conn, { status, vehicleType, limit, offset }) {
  const where = [];
  const params = [];
  if (status) {
    where.push('status = ?');
    params.push(status);
  }
  if (vehicleType) {
    where.push('vehicle_type = ?');
    params.push(vehicleType);
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const fetchLimit = limit + 1;
  params.push(String(fetchLimit), String(offset));

  const [rows] = await conn.execute(
    `SELECT ${FLEET_COLUMNS}
     FROM fleets
     ${whereSql}
     ORDER BY fleet_code ASC, id ASC
     LIMIT ? OFFSET ?`,
    params
  );
  return rows;
}

async function insertFleet(conn, { id, fleetCode, name, vehicleType, capacity, status, nowUtc }) {
  await conn.execute(
    `INSERT INTO fleets
      (id, fleet_code, name, vehicle_type, capacity, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, fleetCode, name, vehicleType, capacity, status, nowUtc, nowUtc]
  );
  return {
    id,
    fleet_code: fleetCode,
    name,
    vehicle_type: vehicleType,
    capacity,
    status,
    created_at: nowUtc,
    updated_at: nowUtc
  };
}

async function insertFleetSeats(conn, { fleetId, seats, nowUtc }) {
  const inserted = [];
  for (const seat of seats) {
    const id = crypto.randomUUID();
    await conn.execute(
      `INSERT INTO fleet_seats
        (id, fleet_id, seat_label, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, fleetId, seat.seat_label, seat.sort_order, nowUtc, nowUtc]
    );
    inserted.push({ id, fleet_id: fleetId, seat_label: seat.seat_label, sort_order: seat.sort_order });
  }
  return inserted;
}

async function updateFleetMeta(conn, { id, name, status, nowUtc }) {
  await conn.execute(
    'UPDATE fleets SET name = ?, status = ?, updated_at = ? WHERE id = ?',
    [name, status, nowUtc, id]
  );
  return findById(conn, id);
}

async function replaceFleetLayout(conn, { fleetId, capacity, seats, nowUtc }) {
  await conn.execute('DELETE FROM fleet_seats WHERE fleet_id = ?', [fleetId]);
  await conn.execute(
    'UPDATE fleets SET capacity = ?, updated_at = ? WHERE id = ?',
    [capacity, nowUtc, fleetId]
  );
  const insertedSeats = await insertFleetSeats(conn, { fleetId, seats, nowUtc });
  const fleet = await findById(conn, fleetId);
  return { fleet, seats: insertedSeats };
}

module.exports = {
  toFleetDto,
  getDbUtcNow,
  findById,
  findByIdForUpdate,
  findByIdsForUpdate,
  listSeatsByFleetIds,
  listFleets,
  insertFleet,
  insertFleetSeats,
  updateFleetMeta,
  replaceFleetLayout
};
