const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { OWNER_ORDER, resolveSchemaName, getExpectedTableCount } = require('../../scripts/db/manifest');
const { verifyOwner } = require('../../scripts/db/verify');
const { getOwnerCredentials, openDedicatedConnection } = require('../../scripts/db/cli-utils');

const HOST = process.env.DB_HOST || '127.0.0.1';
const PORT = Number(process.env.DB_PORT || 3306);

test('FDB-T03/T04: all 5 test schemas match PRD-04 32-table manifest, InnoDB, FKs, CHECKs, and ledger', async () => {
  let totalTables = 0;
  for (const owner of OWNER_ORDER) {
    const res = await verifyOwner({ owner, env: 'test', host: HOST, port: PORT });
    assert.equal(res.ok, true, `${owner} schema verification failed: ${JSON.stringify(res)}`);
    assert.equal(res.missingTables.length, 0);
    assert.equal(res.unexpectedTables.length, 0);
    assert.equal(res.nonInnoDb.length, 0);
    assert.equal(res.checksumErrors.length, 0);
    assert.equal(res.badFkActions.length, 0);
    totalTables += res.actualTableCount;
  }
  assert.equal(totalTables, getExpectedTableCount());
});

test('FDB-T16/T17: user_db_test enforces unique email and role/status/disabled_at CHECK constraints', async () => {
  const creds = getOwnerCredentials('user', 'test', 'runtime');
  const conn = await openDedicatedConnection({
    host: HOST,
    port: PORT,
    user: creds.user,
    password: creds.password,
    database: resolveSchemaName('user', 'test')
  });

  await conn.beginTransaction();
  try {
    const id1 = crypto.randomUUID();
    const id2 = crypto.randomUUID();
    const email = `dup-${id1}@example.test`;
    const now = '2026-12-20 01:00:00.000000';

    await conn.execute(
      'INSERT INTO users (id, email, password_hash, full_name, phone, role, status, created_at, updated_at, disabled_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)',
      [id1, email, '$argon2id$v=19$m=19456,t=2,p=1$fake$fake', 'User One', '+6281000', 'CUSTOMER', 'ACTIVE', now, now]
    );

    // Duplicate email rejected
    await assert.rejects(
      () => conn.execute(
        'INSERT INTO users (id, email, password_hash, full_name, phone, role, status, created_at, updated_at, disabled_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)',
        [id2, email, '$argon2id$v=19$m=19456,t=2,p=1$fake$fake', 'User Two', '+6281001', 'CUSTOMER', 'ACTIVE', now, now]
      ),
      (err) => err && err.code === 'ER_DUP_ENTRY'
    );

    // Invalid role rejected by CHECK
    await assert.rejects(
      () => conn.execute(
        'INSERT INTO users (id, email, password_hash, full_name, phone, role, status, created_at, updated_at, disabled_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)',
        [crypto.randomUUID(), `badrole-${id1}@example.test`, '$argon2id$v=19$m=19456,t=2,p=1$fake$fake', 'Bad Role', null, 'SUPERADMIN', 'ACTIVE', now, now]
      ),
      (err) => err && err.code === 'ER_CHECK_CONSTRAINT_VIOLATED'
    );

    // DISABLED with NULL disabled_at rejected by CHECK
    await assert.rejects(
      () => conn.execute(
        'INSERT INTO users (id, email, password_hash, full_name, phone, role, status, created_at, updated_at, disabled_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)',
        [crypto.randomUUID(), `baddis-${id1}@example.test`, '$argon2id$v=19$m=19456,t=2,p=1$fake$fake', 'Bad Dis', null, 'CUSTOMER', 'DISABLED', now, now]
      ),
      (err) => err && err.code === 'ER_CHECK_CONSTRAINT_VIOLATED'
    );
  } finally {
    await conn.rollback();
    await conn.end();
  }
});

test('FDB-T18/T19/T20: transport_db_test enforces local FK, per-schedule seat UQ, and fare CHECKs', async () => {
  const creds = getOwnerCredentials('transport', 'test', 'runtime');
  const conn = await openDedicatedConnection({
    host: HOST,
    port: PORT,
    user: creds.user,
    password: creds.password,
    database: resolveSchemaName('transport', 'test')
  });

  await conn.beginTransaction();
  try {
    const now = '2026-12-20 01:00:00.000000';
    const dep = '2026-12-21 10:00:00.000000';
    const arr = '2026-12-21 20:00:00.000000';
    const fleetId = crypto.randomUUID();
    const routeId = crypto.randomUUID();
    const sched1 = crypto.randomUUID();
    const sched2 = crypto.randomUUID();

    // Orphan FK rejected
    await assert.rejects(
      () => conn.execute(
        'INSERT INTO fleet_seats (id, fleet_id, seat_label, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [crypto.randomUUID(), crypto.randomUUID(), 'A01', 1, now, now]
      ),
      (err) => err && err.code === 'ER_NO_REFERENCED_ROW_2'
    );

    await conn.execute(
      'INSERT INTO fleets (id, fleet_code, name, vehicle_type, capacity, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [fleetId, `F-${fleetId.slice(0, 8)}`, 'Test Bus', 'BUS', 2, 'ACTIVE', now, now]
    );
    await conn.execute(
      'INSERT INTO routes (id, route_code, origin_city, destination_city, boarding_point, dropping_point, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [routeId, `R-${routeId.slice(0, 8)}`, 'Surabaya', 'Jakarta', 'Bungurasih', 'Pulo Gebang', 'ACTIVE', now, now]
    );

    // Zero/overflow fare rejected by CHECK
    await assert.rejects(
      () => conn.execute(
        `INSERT INTO schedules (id, route_id, fleet_id, departure_at, arrival_at, unit_price, currency, status,
          origin_city, destination_city, boarding_point, dropping_point, fleet_code, fleet_name, vehicle_type, capacity, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, 'IDR', 'DRAFT', 'Surabaya', 'Jakarta', 'Bungurasih', 'Pulo Gebang', 'F1', 'Test Bus', 'BUS', 2, ?, ?)`,
        [crypto.randomUUID(), routeId, fleetId, dep, arr, now, now]
      ),
      (err) => err && err.code === 'ER_CHECK_CONSTRAINT_VIOLATED'
    );

    await assert.rejects(
      () => conn.execute(
        `INSERT INTO schedules (id, route_id, fleet_id, departure_at, arrival_at, unit_price, currency, status,
          origin_city, destination_city, boarding_point, dropping_point, fleet_code, fleet_name, vehicle_type, capacity, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 9007199254740992, 'IDR', 'DRAFT', 'Surabaya', 'Jakarta', 'Bungurasih', 'Pulo Gebang', 'F1', 'Test Bus', 'BUS', 2, ?, ?)`,
        [crypto.randomUUID(), routeId, fleetId, dep, arr, now, now]
      ),
      (err) => err && err.code === 'ER_CHECK_CONSTRAINT_VIOLATED'
    );

    // Valid schedules and seat uniqueness per schedule (FDB-T19)
    for (const sid of [sched1, sched2]) {
      await conn.execute(
        `INSERT INTO schedules (id, route_id, fleet_id, departure_at, arrival_at, unit_price, currency, status,
          origin_city, destination_city, boarding_point, dropping_point, fleet_code, fleet_name, vehicle_type, capacity, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 350000, 'IDR', 'DRAFT', 'Surabaya', 'Jakarta', 'Bungurasih', 'Pulo Gebang', 'F1', 'Test Bus', 'BUS', 2, ?, ?)`,
        [sid, routeId, fleetId, dep, arr, now, now]
      );
    }

    await conn.execute(
      "INSERT INTO schedule_seats (id, schedule_id, seat_label, sort_order, status, created_at, updated_at) VALUES (?, ?, 'A01', 1, 'AVAILABLE', ?, ?)",
      [crypto.randomUUID(), sched1, now, now]
    );
    // Same label on different schedule succeeds
    await conn.execute(
      "INSERT INTO schedule_seats (id, schedule_id, seat_label, sort_order, status, created_at, updated_at) VALUES (?, ?, 'A01', 1, 'AVAILABLE', ?, ?)",
      [crypto.randomUUID(), sched2, now, now]
    );
    // Duplicate label on same schedule rejected
    await assert.rejects(
      () => conn.execute(
        "INSERT INTO schedule_seats (id, schedule_id, seat_label, sort_order, status, created_at, updated_at) VALUES (?, ?, 'A01', 2, 'AVAILABLE', ?, ?)",
        [crypto.randomUUID(), sched1, now, now]
      ),
      (err) => err && err.code === 'ER_DUP_ENTRY'
    );
  } finally {
    await conn.rollback();
    await conn.end();
  }
});

test('FDB-T21/T22: payment_db_test and ticket_db_test enforce UQ and named CHECK constraints', async () => {
  const now = '2026-12-20 01:00:00.000000';
  const payCreds = getOwnerCredentials('payment', 'test', 'runtime');
  const payConn = await openDedicatedConnection({
    host: HOST,
    port: PORT,
    user: payCreds.user,
    password: payCreds.password,
    database: resolveSchemaName('payment', 'test')
  });

  await payConn.beginTransaction();
  try {
    const bookingId = crypto.randomUUID();
    await payConn.execute(
      "INSERT INTO payment_fences (booking_id, status, created_at, updated_at) VALUES (?, 'OPEN', ?, ?)",
      [bookingId, now, now]
    );

    // RUNNING job without lease fields rejected by CHECK (FDB-T21)
    await assert.rejects(
      () => payConn.execute(
        `INSERT INTO recovery_jobs (id, job_type, resource_id, operation_id, dedupe_key, payload, status, attempt_count, next_run_at, created_at, updated_at)
         VALUES (?, 'CREATE_CHECKOUT', ?, ?, ?, '{}', 'RUNNING', 1, ?, ?, ?)`,
        [crypto.randomUUID(), bookingId, crypto.randomUUID(), crypto.randomBytes(32), now, now, now]
      ),
      (err) => err && err.code === 'ER_CHECK_CONSTRAINT_VIOLATED'
    );

    // Duplicate booking_id in payment_attempts rejected (FDB-T22)
    await payConn.execute(
      `INSERT INTO payment_attempts
        (id, booking_id, customer_id, reservation_id, provider, provider_order_id, amount, currency, booking_expires_at, status, dispatch_state, dispatch_operation_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'MIDTRANS_SANDBOX', ?, 350000, 'IDR', ?, 'INITIATING', 'NOT_DISPATCHED', ?, ?, ?)`,
      [crypto.randomUUID(), bookingId, crypto.randomUUID(), crypto.randomUUID(), `BKG-${bookingId}`, now, crypto.randomUUID(), now, now]
    );
    await assert.rejects(
      () => payConn.execute(
        `INSERT INTO payment_attempts
          (id, booking_id, customer_id, reservation_id, provider, provider_order_id, amount, currency, booking_expires_at, status, dispatch_state, dispatch_operation_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'MIDTRANS_SANDBOX', ?, 350000, 'IDR', ?, 'INITIATING', 'NOT_DISPATCHED', ?, ?, ?)`,
        [crypto.randomUUID(), bookingId, crypto.randomUUID(), crypto.randomUUID(), `BKG-OTHER-${bookingId.slice(0, 8)}`, now, crypto.randomUUID(), now, now]
      ),
      (err) => err && err.code === 'ER_DUP_ENTRY'
    );
  } finally {
    await payConn.rollback();
    await payConn.end();
  }

  const tktCreds = getOwnerCredentials('ticket', 'test', 'runtime');
  const tktConn = await openDedicatedConnection({
    host: HOST,
    port: PORT,
    user: tktCreds.user,
    password: tktCreds.password,
    database: resolveSchemaName('ticket', 'test')
  });

  await tktConn.beginTransaction();
  try {
    const issueId = crypto.randomUUID();
    const bookingId = crypto.randomUUID();
    const itemId = crypto.randomUUID();
    const ticketId = crypto.randomUUID();
    const schedId = crypto.randomUUID();
    const dep = '2026-12-21 10:00:00.000000';
    const arr = '2026-12-21 18:00:00.000000';

    await tktConn.execute(
      `INSERT INTO issuance_operations (id, booking_id, fingerprint, expected_count, confirmation_evidence, issued_at, created_at)
       VALUES (?, ?, ?, 1, '{"schema_version":1}', ?, ?)`,
      [issueId, bookingId, crypto.randomBytes(32), now, now]
    );

    // USED ticket with NULL used_at rejected by CHECK (FDB-T21)
    await assert.rejects(
      () => tktConn.execute(
        `INSERT INTO tickets (id, issuance_operation_id, booking_id, booking_item_id, customer_id, schedule_id, schedule_seat_id,
          ticket_number, qr_identifier, passenger_name, seat_label, origin_city, destination_city, boarding_point, dropping_point,
          departure_at, arrival_at, status, issued_at, used_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Demo', 'A01', 'Surabaya', 'Jakarta', 'A', 'B', ?, ?, 'USED', ?, NULL, ?, ?)`,
        [ticketId, issueId, bookingId, itemId, crypto.randomUUID(), schedId, crypto.randomUUID(), `TKT-${ticketId.slice(0, 8)}`, crypto.randomBytes(32), dep, arr, now, now, now]
      ),
      (err) => err && err.code === 'ER_CHECK_CONSTRAINT_VIOLATED'
    );

    // Valid ticket + single checkin; second checkin on same ticket rejected (FDB-T22)
    await tktConn.execute(
      `INSERT INTO tickets (id, issuance_operation_id, booking_id, booking_item_id, customer_id, schedule_id, schedule_seat_id,
        ticket_number, qr_identifier, passenger_name, seat_label, origin_city, destination_city, boarding_point, dropping_point,
        departure_at, arrival_at, status, issued_at, used_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Demo', 'A01', 'Surabaya', 'Jakarta', 'A', 'B', ?, ?, 'ISSUED', ?, NULL, ?, ?)`,
      [ticketId, issueId, bookingId, itemId, crypto.randomUUID(), schedId, crypto.randomUUID(), `TKT-${ticketId.slice(0, 8)}`, crypto.randomBytes(32), dep, arr, now, now, now]
    );

    await tktConn.execute(
      `INSERT INTO checkins (id, ticket_id, schedule_id, operator_id, fingerprint, checked_in_at, request_id, authorization_evidence, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'req-1', '{"schema_version":1}', ?)`,
      [crypto.randomUUID(), ticketId, schedId, crypto.randomUUID(), crypto.randomBytes(32), now, now]
    );

    await assert.rejects(
      () => tktConn.execute(
        `INSERT INTO checkins (id, ticket_id, schedule_id, operator_id, fingerprint, checked_in_at, request_id, authorization_evidence, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'req-2', '{"schema_version":1}', ?)`,
        [crypto.randomUUID(), ticketId, schedId, crypto.randomUUID(), crypto.randomBytes(32), now, now]
      ),
      (err) => err && err.code === 'ER_DUP_ENTRY'
    );
  } finally {
    await tktConn.rollback();
    await tktConn.end();
  }
});
