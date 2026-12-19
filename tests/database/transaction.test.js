const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createOwnerPool, loadDbConfig, parseMoneyBigInt, formatUtcTimestamp } = require('../../packages/shared-utils');
const { resolveSchemaName } = require('../../scripts/db/manifest');
const { getOwnerCredentials } = require('../../scripts/db/cli-utils');

const HOST = process.env.DB_HOST || '127.0.0.1';
const PORT = Number(process.env.DB_PORT || 3306);

function openTestPool(owner) {
  const schema = resolveSchemaName(owner, 'test');
  const creds = getOwnerCredentials(owner, 'test', 'runtime');
  const cfg = loadDbConfig({
    expectedSchema: schema,
    loadEnvFile: false,
    env: {
      DB_HOST: HOST,
      DB_PORT: String(PORT),
      DB_NAME: schema,
      DB_USER: creds.user,
      DB_PASSWORD: creds.password,
      DB_CONNECTION_LIMIT: '5',
      DB_QUEUE_LIMIT: '20',
      DB_CONNECT_TIMEOUT_MS: '5000'
    }
  });
  return createOwnerPool(cfg);
}

test('FDB-T23/T24/T32: pool enforces UTC session, READ COMMITTED, microsecond DATETIME(6), and BIGINT IDR exactness', async () => {
  const db = openTestPool('transport');
  try {
    const probe = await db.probeDatabase();
    assert.equal(Number(probe.ok), 1);
    assert.equal(probe.current_schema, 'transport_db_test');
    assert.equal(probe.session_tz, '+00:00');
    assert.equal(probe.session_isolation, 'READ-COMMITTED');
    assert.match(formatUtcTimestamp(probe.db_utc), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/);

    // Exact BIGINT safe integer round-trip
    const safeMax = '9007199254740991';
    const [bigRows] = await db.withConnection((conn) =>
      conn.execute('SELECT CAST(? AS UNSIGNED) AS val, CAST(? AS DATETIME(6)) AS ts', [safeMax, '2026-12-20 10:15:30.654321'])
    );
    assert.equal(parseMoneyBigInt(bigRows[0].val, 'val'), Number.MAX_SAFE_INTEGER);
    assert.equal(formatUtcTimestamp(bigRows[0].ts), '2026-12-20T10:15:30.654321Z');
  } finally {
    await db.closeDatabase();
  }
});

test('FDB-T25/T28: multi-statement rollback leaves zero rows and hostile string is parameterized safely', async () => {
  const db = openTestPool('user');
  const testId = crypto.randomUUID();
  const hostileName = "Bobby'; DROP TABLE users; --";
  const now = '2026-12-20 02:00:00.000000';

  try {
    await assert.rejects(
      () => db.withTransaction(async (conn) => {
        await conn.execute(
          'INSERT INTO users (id, email, password_hash, full_name, phone, role, status, created_at, updated_at, disabled_at) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, NULL)',
          [testId, `rb-${testId}@example.test`, '$argon2id$v=19$m=19456,t=2,p=1$x$y', hostileName, 'CUSTOMER', 'ACTIVE', now, now]
        );
        const [check] = await conn.execute('SELECT full_name FROM users WHERE id = ?', [testId]);
        assert.equal(check[0].full_name, hostileName);
        throw new Error('INTENTIONAL_ROLLBACK');
      }),
      /INTENTIONAL_ROLLBACK/
    );

    const [afterRows] = await db.withConnection((conn) =>
      conn.execute('SELECT COUNT(*) AS cnt FROM users WHERE id = ?', [testId])
    );
    assert.equal(Number(afterRows[0].cnt), 0);
  } finally {
    await db.closeDatabase();
  }
});

test('FDB-T26/T27: two-connection row lock barrier and FOR UPDATE SKIP LOCKED work on MySQL 8', async () => {
  const db = openTestPool('transport');
  const fleetId = crypto.randomUUID();
  const fleetCode = `LK-${fleetId.slice(0, 8)}`;
  const now = '2026-12-20 03:00:00.000000';

  try {
    // Seed a temporary fleet row, then test mutual exclusion between two connections
    await db.withTransaction(async (conn) => {
      await conn.execute(
        'INSERT INTO fleets (id, fleet_code, name, vehicle_type, capacity, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [fleetId, fleetCode, 'Lock Probe Bus', 'BUS', 10, 'ACTIVE', now, now]
      );
    });

    await db.withTransaction(async (connA) => {
      const [locked] = await connA.execute('SELECT id FROM fleets WHERE id = ? FOR UPDATE', [fleetId]);
      assert.equal(locked.length, 1);

      // Connection B with SKIP LOCKED sees 0 rows while A holds the lock
      const skipped = await db.withTransaction(async (connB) => {
        const [rowsB] = await connB.execute('SELECT id FROM fleets WHERE id = ? FOR UPDATE SKIP LOCKED', [fleetId]);
        return rowsB;
      });
      assert.equal(skipped.length, 0);

      // Connection B with NOWAIT gets immediate lock contention error
      await assert.rejects(
        () => db.withTransaction(async (connB) => {
          await connB.execute('SELECT id FROM fleets WHERE id = ? FOR UPDATE NOWAIT', [fleetId]);
        }),
        (err) => err && (err.code === 'ER_LOCK_NOWAIT' || err.errno === 3572)
      );
    });

    // After A commits, lock is free and SKIP LOCKED returns the row
    const afterRelease = await db.withTransaction(async (connB) => {
      const [rowsB] = await connB.execute('SELECT id FROM fleets WHERE id = ? FOR UPDATE SKIP LOCKED', [fleetId]);
      return rowsB;
    });
    assert.equal(afterRelease.length, 1);
  } finally {
    // Cleanup temporary fleet row using migrator account (runtime has no DELETE on fleets)
    const migCreds = getOwnerCredentials('transport', 'test', 'migrator');
    const migPool = createOwnerPool(loadDbConfig({
      expectedSchema: 'transport_db_test',
      loadEnvFile: false,
      env: {
        DB_HOST: HOST,
        DB_PORT: String(PORT),
        DB_NAME: 'transport_db_test',
        DB_USER: migCreds.user,
        DB_PASSWORD: migCreds.password
      }
    }));
    try {
      await migPool.withConnection((conn) => conn.execute('DELETE FROM fleets WHERE id = ?', [fleetId]));
    } finally {
      await migPool.closeDatabase();
      await db.closeDatabase();
    }
  }
});
