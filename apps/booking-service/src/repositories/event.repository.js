const crypto = require('node:crypto');

async function insertEvent(conn, {
  bookingId,
  eventType,
  fromStatus = null,
  toStatus = null,
  stateVersion,
  operationId = null,
  actorUserId = null,
  actorService = 'booking-service',
  requestId = 'system',
  details = null,
  createdAt
}) {
  const id = crypto.randomUUID();
  await conn.execute(
    `INSERT INTO booking_events
      (id, booking_id, event_type, from_status, to_status, state_version, operation_id,
       actor_user_id, actor_service, request_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      bookingId,
      eventType,
      fromStatus,
      toStatus,
      String(stateVersion),
      operationId,
      actorUserId,
      actorService,
      requestId || 'system',
      details === null ? null : JSON.stringify(details),
      createdAt
    ]
  );
  return id;
}

module.exports = { insertEvent };
