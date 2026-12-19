const { test } = require('node:test');
const assert = require('node:assert/strict');
const { seedOwner } = require('../../scripts/db/seed');
const { resolveSchemaName } = require('../../scripts/db/manifest');
const { getOwnerCredentials, openDedicatedConnection } = require('../../scripts/db/cli-utils');

const HOST = process.env.DB_HOST || '127.0.0.1';
const PORT = Number(process.env.DB_PORT || 3306);
const SEED_BASE_AT = '2026-12-20 00:00:00.000000';

test('FDB-T29/T31: synthetic seeds are idempotent, use Argon2id PHC, and never create booking/payment/ticket transactions', async () => {
  const firstUser = await seedOwner({ owner: 'user', env: 'test', host: HOST, port: PORT, seedBaseAt: SEED_BASE_AT });
  const secondUser = await seedOwner({ owner: 'user', env: 'test', host: HOST, port: PORT, seedBaseAt: SEED_BASE_AT });
  assert.equal(secondUser.inserted, 0);
  assert.equal(secondUser.existing, firstUser.totalFixtures);

  const firstTrn = await seedOwner({ owner: 'transport', env: 'test', host: HOST, port: PORT, seedBaseAt: SEED_BASE_AT });
  const secondTrn = await seedOwner({ owner: 'transport', env: 'test', host: HOST, port: PORT, seedBaseAt: SEED_BASE_AT });
  assert.equal(secondTrn.inserted.fleets, 0);
  assert.equal(secondTrn.inserted.routes, 0);
  assert.equal(secondTrn.inserted.schedules, 0);
  assert.equal(secondTrn.existing.fleets, 2);
  assert.equal(secondTrn.existing.routes, 3);
  assert.equal(secondTrn.existing.schedules, 2);
  assert.ok(firstTrn);

  // Verify Argon2id PHC format without printing hashes
  const userCreds = getOwnerCredentials('user', 'test', 'runtime');
  const userConn = await openDedicatedConnection({
    host: HOST,
    port: PORT,
    user: userCreds.user,
    password: userCreds.password,
    database: resolveSchemaName('user', 'test')
  });
  try {
    const [rows] = await userConn.query("SELECT role, status, LEFT(password_hash, 10) AS prefix FROM users WHERE email LIKE '%.seed@example.test'");
    assert.equal(rows.length, 6);
    for (const row of rows) {
      assert.equal(row.prefix, '$argon2id$');
    }
  } finally {
    await userConn.end();
  }

  // Empty schemas stay empty; rerunning seeds also preserves existing test transactions.
  for (const [owner, table] of [['booking', 'bookings'], ['payment', 'payment_attempts'], ['ticket', 'tickets']]) {
    const creds = getOwnerCredentials(owner, 'test', 'runtime');
    const conn = await openDedicatedConnection({
      host: HOST,
      port: PORT,
      user: creds.user,
      password: creds.password,
      database: resolveSchemaName(owner, 'test')
    });
    try {
      const [before] = await conn.query(`SELECT COUNT(*) AS cnt FROM \`${table}\``);
      const result = await seedOwner({ owner, env: 'test', host: HOST, port: PORT, seedBaseAt: SEED_BASE_AT });
      assert.equal(result.inserted, 0);
      const [after] = await conn.query(`SELECT COUNT(*) AS cnt FROM \`${table}\``);
      assert.equal(Number(after[0].cnt), Number(before[0].cnt), `${owner}_db_test.${table} must be unchanged by seeds`);
    } finally {
      await conn.end();
    }
  }
});
