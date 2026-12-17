const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { OWNER_MANIFEST, resolveSchemaName } = require('./manifest');
const {
  ROOT_DIR,
  parseCliArgs,
  resolveTargetOwners,
  getOwnerCredentials,
  openDedicatedConnection
} = require('./cli-utils');
const { splitSqlStatements } = require('../../packages/shared-utils');

async function hasLedgerTable(conn, schema) {
  const [rows] = await conn.execute(
    "SELECT COUNT(*) AS cnt FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'schema_migrations'",
    [schema]
  );
  return Number(rows[0].cnt) === 1;
}

async function listExistingTables(conn, schema) {
  const [rows] = await conn.execute(
    'SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME',
    [schema]
  );
  return rows.map((r) => r.TABLE_NAME);
}

async function migrateOwner({ owner, env, host, port, migrationsDirOverride, credsOverride }) {
  const spec = OWNER_MANIFEST[owner];
  const schema = resolveSchemaName(owner, env);
  const migrationsDir = migrationsDirOverride || path.join(ROOT_DIR, spec.migrationsDir);
  const creds = credsOverride || getOwnerCredentials(owner, env, 'migrator');

  const files = fs.readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const conn = await openDedicatedConnection({
    host,
    port,
    user: creds.user,
    password: creds.password,
    database: schema
  });

  const lockName = `migrate_${schema}`;
  let lockAcquired = false;

  try {
    const [lockRows] = await conn.execute('SELECT GET_LOCK(?, 10) AS acquired', [lockName]);
    if (Number(lockRows[0].acquired) !== 1) {
      throw new Error(`Could not acquire migration advisory lock ${lockName}`);
    }
    lockAcquired = true;

    const existingTables = await listExistingTables(conn, schema);
    const ledgerPresent = await hasLedgerTable(conn, schema);

    if (!ledgerPresent && existingTables.length > 0) {
      throw new Error(
        `Drift detected in ${schema}: existing tables (${existingTables.join(', ')}) found without schema_migrations ledger`
      );
    }

    const appliedMap = new Map();
    if (ledgerPresent) {
      const [appliedRows] = await conn.query(
        'SELECT version, LOWER(HEX(checksum)) AS checksum_hex FROM schema_migrations ORDER BY version'
      );
      for (const row of appliedRows) {
        appliedMap.set(row.version, row.checksum_hex);
      }
    }

    let appliedCount = 0;
    let skippedCount = 0;

    for (const fileName of files) {
      const version = path.basename(fileName, '.sql');
      const fullPath = path.join(migrationsDir, fileName);
      const rawBytes = fs.readFileSync(fullPath);
      const checksumHex = crypto.createHash('sha256').update(rawBytes).digest('hex');

      if (appliedMap.has(version)) {
        const recorded = appliedMap.get(version);
        if (recorded !== checksumHex) {
          throw new Error(
            `Checksum mismatch for ${schema} migration ${version}: file differs from recorded ledger`
          );
        }
        skippedCount += 1;
        continue;
      }

      const sqlText = rawBytes.toString('utf8');
      const statements = splitSqlStatements(sqlText);
      if (statements.length === 0) {
        throw new Error(`Migration file ${fileName} contains no SQL statements`);
      }

      for (const stmt of statements) {
        await conn.query(stmt);
      }

      await conn.execute(
        'INSERT INTO schema_migrations (version, checksum, applied_at) VALUES (?, UNHEX(?), UTC_TIMESTAMP(6))',
        [version, checksumHex]
      );
      appliedCount += 1;
    }

    return { owner, env, schema, appliedCount, skippedCount, totalFiles: files.length };
  } finally {
    if (lockAcquired) {
      try {
        await conn.execute('SELECT RELEASE_LOCK(?)', [lockName]);
      } catch (_err) {
        // Connection close also releases MySQL advisory lock.
      }
    }
    await conn.end();
  }
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const owners = resolveTargetOwners(args.owner);

  for (const owner of owners) {
    const res = await migrateOwner({
      owner,
      env: args.env,
      host: args.host,
      port: args.port
    });
    process.stdout.write(
      `MIGRATE OK ${res.owner} (${res.schema}): applied=${res.appliedCount}, skipped=${res.skippedCount}, total=${res.totalFiles}\n`
    );
  }
}

if (require.main === module) {
  main().catch((err) => {
    process.stderr.write(`MIGRATE FAIL: ${err.code || err.name}: ${err.message}\n`);
    process.exit(1);
  });
}

module.exports = { migrateOwner };
