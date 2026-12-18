const { formatUtcTimestamp } = require('@travel-booking/shared-utils');

const SAFE_USER_COLUMNS = 'id, email, full_name, phone, role, status, created_at, updated_at';
const CREDENTIAL_USER_COLUMNS = `${SAFE_USER_COLUMNS}, password_hash, disabled_at`;

function toSafeUserDto(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    email: row.email,
    full_name: row.full_name,
    phone: row.phone === undefined ? null : row.phone,
    role: row.role,
    status: row.status,
    created_at: formatUtcTimestamp(row.created_at),
    updated_at: formatUtcTimestamp(row.updated_at)
  };
}

function toIdentityInternalDto(row, checkedAtUtc) {
  return {
    id: row.id,
    role: row.role,
    status: row.status,
    checked_at: formatUtcTimestamp(checkedAtUtc)
  };
}

async function getDbUtcNow(conn) {
  const [rows] = await conn.query('SELECT UTC_TIMESTAMP(6) AS now_utc');
  return rows[0].now_utc;
}

async function findById(conn, id) {
  const [rows] = await conn.execute(
    `SELECT ${SAFE_USER_COLUMNS} FROM users WHERE id = ?`,
    [id]
  );
  return rows[0] || null;
}

async function findWithCredentialsById(conn, id) {
  const [rows] = await conn.execute(
    `SELECT ${CREDENTIAL_USER_COLUMNS} FROM users WHERE id = ?`,
    [id]
  );
  return rows[0] || null;
}

async function findWithCredentialsByEmail(conn, normalizedEmail) {
  const [rows] = await conn.execute(
    `SELECT ${CREDENTIAL_USER_COLUMNS} FROM users WHERE email = ?`,
    [normalizedEmail]
  );
  return rows[0] || null;
}

async function findByIdForUpdate(conn, id) {
  const [rows] = await conn.execute(
    `SELECT ${CREDENTIAL_USER_COLUMNS} FROM users WHERE id = ? FOR UPDATE`,
    [id]
  );
  return rows[0] || null;
}

async function findByIdsForUpdate(conn, ids) {
  const uniqueSorted = [...new Set(ids)].sort();
  const byId = new Map();
  // Lock rows individually in deterministic sorted UUID order to prevent deadlocks.
  for (const id of uniqueSorted) {
    const row = await findByIdForUpdate(conn, id);
    if (row) {
      byId.set(row.id, row);
    }
  }
  return byId;
}

async function insertUser(conn, { id, email, passwordHash, fullName, phone, role, status, nowUtc }) {
  const disabledAt = status === 'DISABLED' ? nowUtc : null;
  await conn.execute(
    `INSERT INTO users
      (id, email, password_hash, full_name, phone, role, status, created_at, updated_at, disabled_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, email, passwordHash, fullName, phone, role, status, nowUtc, nowUtc, disabledAt]
  );
  return {
    id,
    email,
    full_name: fullName,
    phone,
    role,
    status,
    created_at: nowUtc,
    updated_at: nowUtc
  };
}

async function updatePasswordHashConditional(conn, { id, oldHash, newHash, nowUtc }) {
  const [result] = await conn.execute(
    'UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ? AND password_hash = ?',
    [newHash, nowUtc, id, oldHash]
  );
  return result.affectedRows === 1;
}

async function updateProfile(conn, { id, fullName, phone, nowUtc }) {
  await conn.execute(
    'UPDATE users SET full_name = ?, phone = ?, updated_at = ? WHERE id = ?',
    [fullName, phone, nowUtc, id]
  );
  return findById(conn, id);
}

async function listOperators(conn, { status, limit, offset }) {
  const fetchLimit = limit + 1;
  if (status) {
    const [rows] = await conn.execute(
      `SELECT ${SAFE_USER_COLUMNS}
       FROM users
       WHERE role = 'OPERATOR' AND status = ?
       ORDER BY created_at DESC, id DESC
       LIMIT ? OFFSET ?`,
      [status, String(fetchLimit), String(offset)]
    );
    return rows;
  }

  const [rows] = await conn.execute(
    `SELECT ${SAFE_USER_COLUMNS}
     FROM users
     WHERE role = 'OPERATOR'
     ORDER BY created_at DESC, id DESC
     LIMIT ? OFFSET ?`,
    [String(fetchLimit), String(offset)]
  );
  return rows;
}

async function updateStatus(conn, { id, status, disabledAt, nowUtc }) {
  await conn.execute(
    'UPDATE users SET status = ?, disabled_at = ?, updated_at = ? WHERE id = ?',
    [status, disabledAt, nowUtc, id]
  );
  return findById(conn, id);
}

module.exports = {
  toSafeUserDto,
  toIdentityInternalDto,
  getDbUtcNow,
  findById,
  findWithCredentialsById,
  findWithCredentialsByEmail,
  findByIdForUpdate,
  findByIdsForUpdate,
  insertUser,
  updatePasswordHashConditional,
  updateProfile,
  listOperators,
  updateStatus
};
