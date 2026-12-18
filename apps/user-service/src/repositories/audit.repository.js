const crypto = require('node:crypto');

async function insertAuditEvent(conn, {
  id = crypto.randomUUID(),
  action,
  resourceType,
  resourceId,
  actorUserId = null,
  actorService,
  requestId,
  details = null,
  createdAt
}) {
  const detailsJson = details ? JSON.stringify(details) : null;
  await conn.execute(
    `INSERT INTO audit_events
      (id, action, resource_type, resource_id, actor_user_id, actor_service, request_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, action, resourceType, resourceId, actorUserId, actorService, requestId, detailsJson, createdAt]
  );
}

module.exports = { insertAuditEvent };
