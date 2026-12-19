const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { OWNER_ORDER, OWNER_MANIFEST, resolveSchemaName } = require('../../scripts/db/manifest');
const { migrateOwner } = require('../../scripts/db/migrate');
const { ROOT_DIR, getOwnerCredentials, openDedicatedConnection } = require('../../scripts/db/cli-utils');

const HOST = process.env.DB_HOST || '127.0.0.1';
const PORT = Number(process.env.DB_PORT || 3306);

test('FDB-T06: re-running migrations on test schemas is a verified no-op', async () => {
  for (const owner of OWNER_ORDER) {
    const res = await migrateOwner({ owner, env: 'test', host: HOST, port: PORT });
    assert.equal(res.appliedCount, 0, `${owner} rerun should apply 0 migrations`);
    assert.equal(res.skippedCount, res.totalFiles);
  }
});

test('FDB-T07: modified temporary migration copy fails closed on checksum mismatch', async () => {
  const srcDir = path.join(ROOT_DIR, OWNER_MANIFEST.user.migrationsDir);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-mig-drift-'));

  try {
    for (const file of fs.readdirSync(srcDir).filter((f) => f.endsWith('.sql'))) {
      fs.copyFileSync(path.join(srcDir, file), path.join(tmpDir, file));
    }
    const targetFile = path.join(tmpDir, '001_create_users.sql');
    fs.appendFileSync(targetFile, '\n-- tampered byte for checksum test\n', 'utf8');

    await assert.rejects(
      () => migrateOwner({
        owner: 'user',
        env: 'test',
        host: HOST,
        port: PORT,
        migrationsDirOverride: tmpDir
      }),
      /Checksum mismatch/
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('FDB-T08: concurrent migration advisory lock blocks second connection cleanly', async () => {
  const schema = resolveSchemaName('user', 'test');
  const creds = getOwnerCredentials('user', 'test', 'migrator');
  const connA = await openDedicatedConnection({
    host: HOST,
    port: PORT,
    user: creds.user,
    password: creds.password,
    database: schema
  });
  const connB = await openDedicatedConnection({
    host: HOST,
    port: PORT,
    user: creds.user,
    password: creds.password,
    database: schema
  });

  const lockName = `migrate_${schema}_probe`;
  try {
    const [aLock] = await connA.execute('SELECT GET_LOCK(?, 5) AS acquired', [lockName]);
    assert.equal(Number(aLock[0].acquired), 1);

    const [bLock] = await connB.execute('SELECT GET_LOCK(?, 0) AS acquired', [lockName]);
    assert.equal(Number(bLock[0].acquired), 0);

    await connA.execute('SELECT RELEASE_LOCK(?)', [lockName]);
    const [bLockAfter] = await connB.execute('SELECT GET_LOCK(?, 2) AS acquired', [lockName]);
    assert.equal(Number(bLockAfter[0].acquired), 1);
    await connB.execute('SELECT RELEASE_LOCK(?)', [lockName]);
  } finally {
    await connA.end();
    await connB.end();
  }
});
