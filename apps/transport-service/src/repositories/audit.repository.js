const crypto = require('node:crypto');

async function insertAuditEvent(conn, {
  action,
  resourceType,
  resourceId,
  actorUserId = null,
  actorService = 'transport-service',
  requestId,
  details = null,
  createdAt
}) {
  const id = crypto.randomUUID();
  await conn.execute(
    `INSERT INTO audit_events
      (id, action, resource_type, resource_id, actor_user_id, actor_service, request_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      action,
      resourceType,
      resourceId,
      actorUserId,
      actorService,
      requestId || 'system',
      details === null ? null : JSON.stringify(details),
      createdAt
    ]
  );
  return id;
}

module.exports = { insertAuditEvent };
