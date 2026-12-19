async function findByTuple(conn, { operationType, callerScope, idempotencyKey }) {
  const [rows] = await conn.execute(
    `SELECT id, operation_type, caller_scope, idempotency_key, user_id, request_fingerprint, created_at
     FROM account_operations
     WHERE operation_type = ? AND caller_scope = ? AND idempotency_key = ?`,
    [operationType, callerScope, idempotencyKey]
  );
  return rows[0] || null;
}

async function insertOperation(conn, {
  id,
  operationType,
  callerScope,
  idempotencyKey,
  userId,
  requestFingerprint,
  createdAt
}) {
  await conn.execute(
    `INSERT INTO account_operations
      (id, operation_type, caller_scope, idempotency_key, user_id, request_fingerprint, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, operationType, callerScope, idempotencyKey, userId, requestFingerprint, createdAt]
  );
}

module.exports = {
  findByTuple,
  insertOperation
};
