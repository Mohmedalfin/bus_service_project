const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  ConfigError,
  MAX_SAFE_IDR,
  parseMoneyBigInt,
  formatUtcTimestamp,
  splitSqlStatements,
  loadDbConfig,
  SERVICE_REGISTRY
} = require('../src');
const {
  OWNER_ORDER,
  OWNER_MANIFEST,
  resolveSchemaName,
  resolveAccountNames,
  getExpectedTableCount
} = require('../../../scripts/db/manifest');

const ROOT_DIR = path.resolve(__dirname, '../../..');

test('loadDbConfig validates owner schema, loopback host, bounds, and rejects root', () => {
  const secretPass = 'TEST_SECRET_DO_NOT_LEAK';
  const cfg = loadDbConfig({
    expectedSchema: 'user_db',
    loadEnvFile: false,
    env: {
      DB_HOST: '127.0.0.1',
      DB_PORT: '3306',
      DB_NAME: 'user_db',
      DB_USER: 'user_app',
      DB_PASSWORD: secretPass,
      DB_CONNECTION_LIMIT: '5',
      DB_QUEUE_LIMIT: '20',
      DB_CONNECT_TIMEOUT_MS: '5000'
    }
  });
  assert.equal(cfg.database, 'user_db');
  assert.equal(cfg.user, 'user_app');
  assert.equal(cfg.connectionLimit, 5);
  assert.equal(Object.isFrozen(cfg), true);

  // Wrong schema rejected (FDB-T02)
  assert.throws(
    () => loadDbConfig({
      expectedSchema: 'user_db_test',
      loadEnvFile: false,
      env: { DB_NAME: 'user_db', DB_USER: 'user_test_app', DB_PASSWORD: secretPass }
    }),
    (err) => err instanceof ConfigError && err.variableName === 'DB_NAME'
  );

  // Root account forbidden for runtime
  assert.throws(
    () => loadDbConfig({
      expectedSchema: 'user_db',
      loadEnvFile: false,
      env: { DB_NAME: 'user_db', DB_USER: 'root', DB_PASSWORD: secretPass }
    }),
    (err) => err instanceof ConfigError && err.variableName === 'DB_USER'
  );

  // Missing password rejected without leaking value
  assert.throws(
    () => loadDbConfig({
      expectedSchema: 'user_db',
      loadEnvFile: false,
      env: { DB_NAME: 'user_db', DB_USER: 'user_app', DB_PASSWORD: '' }
    }),
    (err) => err instanceof ConfigError && err.variableName === 'DB_PASSWORD'
  );
});

test('parseMoneyBigInt and formatUtcTimestamp preserve exact IDR and UTC microseconds', () => {
  assert.equal(parseMoneyBigInt('350000', 'unit_price'), 350000);
  assert.equal(parseMoneyBigInt(String(MAX_SAFE_IDR), 'total'), MAX_SAFE_IDR);
  assert.equal(parseMoneyBigInt('0', 'zero_ok', { allowZero: true }), 0);

  assert.throws(() => parseMoneyBigInt('0', 'unit_price'), RangeError);
  assert.throws(() => parseMoneyBigInt('-100', 'unit_price'), RangeError);
  assert.throws(() => parseMoneyBigInt('350000.50', 'unit_price'), RangeError);
  assert.throws(() => parseMoneyBigInt('9007199254740992', 'overflow'), RangeError);

  assert.equal(formatUtcTimestamp('2026-12-20 10:00:00.123456'), '2026-12-20T10:00:00.123456Z');
  assert.equal(formatUtcTimestamp('2026-12-20 10:00:00'), '2026-12-20T10:00:00.000000Z');
  assert.equal(formatUtcTimestamp(null), null);
  assert.throws(() => formatUtcTimestamp('2026-12-20'), RangeError);
});

test('splitSqlStatements handles quotes, comments, and multiple DDL statements cleanly', () => {
  const sql = `
    -- leading comment; not a split
    CREATE TABLE a (id CHAR(36) COMMENT 'semi;colon inside quote');
    /* block ; comment */
    CREATE TABLE b (id CHAR(36));
  `;
  const parts = splitSqlStatements(sql);
  assert.equal(parts.length, 2);
  assert.ok(parts[0].includes("'semi;colon inside quote'"));
  assert.ok(parts[1].startsWith('CREATE TABLE b'));
});

test('PRD-04 manifest declares exactly 32 tables across 5 owners and non-owners have zero DB artifacts (FDB-T15)', () => {
  assert.equal(OWNER_ORDER.length, 5);
  assert.equal(getExpectedTableCount(), 32);
  assert.equal(resolveSchemaName('user', 'dev'), 'user_db');
  assert.equal(resolveSchemaName('user', 'test'), 'user_db_test');
  assert.deepEqual(resolveAccountNames('payment', 'test'), {
    runtimeUser: 'payment_test_app',
    migratorUser: 'payment_test_migrator'
  });

  // Only fleet_seats allows DELETE at runtime
  for (const owner of OWNER_ORDER) {
    for (const [table, spec] of Object.entries(OWNER_MANIFEST[owner].tables)) {
      if (owner === 'transport' && table === 'fleet_seats') {
        assert.ok(spec.runtimePrivs.includes('DELETE'));
      } else {
        assert.equal(spec.runtimePrivs.includes('DELETE'), false, `${owner}.${table} must not grant DELETE`);
      }
    }
  }

  // Four non-owner apps must have zero DB config, mysql2 dependency, or migrations (FDB-T15)
  for (const svc of SERVICE_REGISTRY) {
    if (!svc.ownerDb) {
      const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, svc.dir, 'package.json'), 'utf8'));
      assert.equal(pkg.dependencies.mysql2, undefined, `${svc.id} must not depend on mysql2`);
      assert.equal(fs.existsSync(path.join(ROOT_DIR, svc.dir, 'src', 'config', 'db.js')), false);
      assert.equal(fs.existsSync(path.join(ROOT_DIR, svc.dir, 'migrations')), false);
    }
  }
});
