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
  insertAssignment,
  reactivateAssignment,
  revokeAssignment
};
