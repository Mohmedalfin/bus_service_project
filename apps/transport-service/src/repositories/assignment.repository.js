const { formatUtcTimestamp } = require('@travel-booking/shared-utils');

function toAssignmentDto(row) {
  return {
    schedule_id: row.schedule_id,
    operator_id: row.operator_id,
    assigned: row.revoked_at === null,
    assigned_by: row.assigned_by,
    assigned_at: formatUtcTimestamp(row.assigned_at),
    revoked_at: row.revoked_at ? formatUtcTimestamp(row.revoked_at) : null
  };
}

async function findPairForUpdate(conn, { scheduleId, operatorId }) {
  const [rows] = await conn.execute(
    `SELECT schedule_id, operator_id, assigned_by, assigned_at, revoked_at, updated_at
     FROM operator_assignments
     WHERE schedule_id = ? AND operator_id = ?
     FOR UPDATE`,
    [scheduleId, operatorId]
  );
  return rows[0] || null;
}

async function findPair(conn, { scheduleId, operatorId }) {
  const [rows] = await conn.execute(
    `SELECT schedule_id, operator_id, assigned_by, assigned_at, revoked_at, updated_at
     FROM operator_assignments
     WHERE schedule_id = ? AND operator_id = ?`,
    [scheduleId, operatorId]
  );
  return rows[0] || null;
}

async function listActiveBySchedule(conn, { scheduleId, limit, offset }) {
  const fetchLimit = limit + 1;
  const [rows] = await conn.execute(
    `SELECT schedule_id, operator_id, assigned_by, assigned_at, revoked_at, updated_at
     FROM operator_assignments
     WHERE schedule_id = ? AND revoked_at IS NULL
     ORDER BY operator_id ASC
     LIMIT ? OFFSET ?`,
    [scheduleId, String(fetchLimit), String(offset)]
  );
  return rows;
}

// Tanpa harga dan jumlah penjualan: petugas tidak memerlukannya (PRD-11 §5).
function toOperatorScheduleDto(row) {
  return {
    schedule_id: row.id,
    origin_city: row.origin_city,
    destination_city: row.destination_city,
    boarding_point: row.boarding_point,
    dropping_point: row.dropping_point,
    fleet_code: row.fleet_code,
    fleet_name: row.fleet_name,
    vehicle_type: row.vehicle_type,
    departure_at: formatUtcTimestamp(row.departure_at),
    arrival_at: formatUtcTimestamp(row.arrival_at),
    status: row.status
  };
}

async function listSchedulesByOperator(conn, { operatorId, fromUtc, toUtc, limit, offset }) {
  const where = ['a.operator_id = ?', 'a.revoked_at IS NULL', "s.status IN ('PUBLISHED', 'DEPARTED', 'COMPLETED')"];
  const params = [operatorId];
  if (fromUtc) {
    where.push('s.departure_at >= ?');
    params.push(fromUtc);
  }
  if (toUtc) {
    where.push('s.departure_at < ?');
    params.push(toUtc);
  }
  const [rows] = await conn.execute(
    `SELECT s.id, s.origin_city, s.destination_city, s.boarding_point, s.dropping_point,
            s.fleet_code, s.fleet_name, s.vehicle_type, s.departure_at, s.arrival_at, s.status
     FROM operator_assignments a
     JOIN schedules s ON s.id = a.schedule_id
     WHERE ${where.join(' AND ')}
     ORDER BY s.departure_at ASC, s.id ASC
     LIMIT ? OFFSET ?`,
    [...params, String(limit + 1), String(offset)]
  );
  return rows;
}

async function insertAssignment(conn, { scheduleId, operatorId, assignedBy, nowUtc }) {
  await conn.execute(
    `INSERT INTO operator_assignments
      (schedule_id, operator_id, assigned_by, assigned_at, revoked_at, updated_at)
     VALUES (?, ?, ?, ?, NULL, ?)`,
    [scheduleId, operatorId, assignedBy, nowUtc, nowUtc]
  );
  return findPair(conn, { scheduleId, operatorId });
}

async function reactivateAssignment(conn, { scheduleId, operatorId, assignedBy, nowUtc }) {
  await conn.execute(
    `UPDATE operator_assignments
     SET assigned_by = ?, assigned_at = ?, revoked_at = NULL, updated_at = ?
     WHERE schedule_id = ? AND operator_id = ?`,
    [assignedBy, nowUtc, nowUtc, scheduleId, operatorId]
  );
  return findPair(conn, { scheduleId, operatorId });
}

async function revokeAssignment(conn, { scheduleId, operatorId, nowUtc }) {
  await conn.execute(
    `UPDATE operator_assignments
     SET revoked_at = ?, updated_at = ?
     WHERE schedule_id = ? AND operator_id = ? AND revoked_at IS NULL`,
    [nowUtc, nowUtc, scheduleId, operatorId]
  );
  return findPair(conn, { scheduleId, operatorId });
}

module.exports = {
  toAssignmentDto,
  findPairForUpdate,
  findPair,
  listActiveBySchedule,
  toOperatorScheduleDto,
  listSchedulesByOperator,
  insertAssignment,
  reactivateAssignment,
  revokeAssignment
};
