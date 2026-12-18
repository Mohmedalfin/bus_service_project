const { formatUtcTimestamp } = require('@travel-booking/shared-utils');

const ROUTE_COLUMNS = 'id, route_code, origin_city, destination_city, boarding_point, dropping_point, status, created_at, updated_at';

function toRouteDto(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    route_code: row.route_code,
    origin_city: row.origin_city,
    destination_city: row.destination_city,
    boarding_point: row.boarding_point,
    dropping_point: row.dropping_point,
    status: row.status,
    created_at: formatUtcTimestamp(row.created_at),
    updated_at: formatUtcTimestamp(row.updated_at)
  };
}

async function findById(conn, id) {
  const [rows] = await conn.execute(`SELECT ${ROUTE_COLUMNS} FROM routes WHERE id = ?`, [id]);
  return rows[0] || null;
}

async function findByIdForUpdate(conn, id) {
  const [rows] = await conn.execute(`SELECT ${ROUTE_COLUMNS} FROM routes WHERE id = ? FOR UPDATE`, [id]);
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

async function listRoutes(conn, { status, originCity, destinationCity, limit, offset }) {
  const where = [];
  const params = [];
  if (status) {
    where.push('status = ?');
    params.push(status);
  }
  if (originCity) {
    where.push('origin_city = ?');
    params.push(originCity);
  }
  if (destinationCity) {
    where.push('destination_city = ?');
    params.push(destinationCity);
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const fetchLimit = limit + 1;
  params.push(String(fetchLimit), String(offset));

  const [rows] = await conn.execute(
    `SELECT ${ROUTE_COLUMNS}
     FROM routes
     ${whereSql}
     ORDER BY route_code ASC, id ASC
     LIMIT ? OFFSET ?`,
    params
  );
  return rows;
}

async function insertRoute(conn, {
  id,
  routeCode,
  originCity,
  destinationCity,
  boardingPoint,
  droppingPoint,
  status,
  nowUtc
}) {
  await conn.execute(
    `INSERT INTO routes
      (id, route_code, origin_city, destination_city, boarding_point, dropping_point, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, routeCode, originCity, destinationCity, boardingPoint, droppingPoint, status, nowUtc, nowUtc]
  );
  return {
    id,
    route_code: routeCode,
    origin_city: originCity,
    destination_city: destinationCity,
    boarding_point: boardingPoint,
    dropping_point: droppingPoint,
    status,
    created_at: nowUtc,
    updated_at: nowUtc
  };
}

async function updateRoute(conn, {
  id,
  originCity,
  destinationCity,
  boardingPoint,
  droppingPoint,
  status,
  nowUtc
}) {
  await conn.execute(
    `UPDATE routes
     SET origin_city = ?, destination_city = ?, boarding_point = ?, dropping_point = ?, status = ?, updated_at = ?
     WHERE id = ?`,
    [originCity, destinationCity, boardingPoint, droppingPoint, status, nowUtc, id]
  );
  return findById(conn, id);
}

module.exports = {
  toRouteDto,
  findById,
  findByIdForUpdate,
  findByIdsForUpdate,
  listRoutes,
  insertRoute,
  updateRoute
};
