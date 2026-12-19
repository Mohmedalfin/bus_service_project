const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { OWNER_MANIFEST, resolveSchemaName, getExpectedTableCount } = require('./manifest');
const {
  ROOT_DIR,
  parseCliArgs,
  resolveTargetOwners,
  getOwnerCredentials,
  openDedicatedConnection
} = require('./cli-utils');

async function verifyOwner({ owner, env, host, port }) {
  const spec = OWNER_MANIFEST[owner];
  const schema = resolveSchemaName(owner, env);
  const creds = getOwnerCredentials(owner, env, 'runtime');
  const conn = await openDedicatedConnection({
    host,
    port,
    user: creds.user,
    password: creds.password,
    database: schema
  });

  try {
    const expectedTables = Object.keys(spec.tables).sort();
    const [tableRows] = await conn.execute(
      'SELECT TABLE_NAME, ENGINE, TABLE_COLLATION FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME',
      [schema]
    );
    const actualTables = tableRows.map((r) => r.TABLE_NAME);

    const missingTables = expectedTables.filter((t) => !actualTables.includes(t));
    const unexpectedTables = actualTables.filter((t) => !expectedTables.includes(t));
    const nonInnoDb = tableRows.filter((r) => r.ENGINE !== 'InnoDB').map((r) => r.TABLE_NAME);

    const migrationsDir = path.join(ROOT_DIR, spec.migrationsDir);
    const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
    const [ledgerRows] = await conn.query(
      'SELECT version, LOWER(HEX(checksum)) AS checksum_hex FROM schema_migrations ORDER BY version'
    );
    const ledgerMap = new Map(ledgerRows.map((r) => [r.version, r.checksum_hex]));

    const checksumErrors = [];
    for (const fileName of files) {
      const version = path.basename(fileName, '.sql');
      const expectedHex = crypto
        .createHash('sha256')
        .update(fs.readFileSync(path.join(migrationsDir, fileName)))
        .digest('hex');
      const actualHex = ledgerMap.get(version);
      if (!actualHex) {
        checksumErrors.push(`missing ledger entry: ${version}`);
      } else if (actualHex !== expectedHex) {
        checksumErrors.push(`checksum drift: ${version}`);
      }
    }

    const [fkRows] = await conn.execute(
      'SELECT CONSTRAINT_NAME, TABLE_NAME, REFERENCED_TABLE_NAME, UPDATE_RULE, DELETE_RULE FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = ? ORDER BY TABLE_NAME, CONSTRAINT_NAME',
      [schema]
    );
    const badFkActions = fkRows
      .filter((r) => r.UPDATE_RULE !== 'RESTRICT' || r.DELETE_RULE !== 'RESTRICT')
      .map((r) => r.CONSTRAINT_NAME);

    const [checkRows] = await conn.execute(
      "SELECT COUNT(*) AS cnt FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = ? AND CONSTRAINT_TYPE = 'CHECK'",
      [schema]
    );

    const ok =
      missingTables.length === 0 &&
      unexpectedTables.length === 0 &&
      nonInnoDb.length === 0 &&
      checksumErrors.length === 0 &&
      badFkActions.length === 0;

    return {
      owner,
      schema,
      ok,
      expectedTableCount: expectedTables.length,
      actualTableCount: actualTables.length,
      fkCount: fkRows.length,
      checkCount: Number(checkRows[0].cnt),
      ledgerCount: ledgerRows.length,
      missingTables,
      unexpectedTables,
      nonInnoDb,
      checksumErrors,
      badFkActions
    };
  } finally {
    await conn.end();
  }
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const owners = resolveTargetOwners(args.owner);
  const results = [];
  let totalTables = 0;
  let allOk = true;

  for (const owner of owners) {
    const res = await verifyOwner({
      owner,
      env: args.env,
      host: args.host,
      port: args.port
    });
    results.push(res);
    totalTables += res.actualTableCount;
    if (!res.ok) {
      allOk = false;
    }
  }

  process.stdout.write(`${JSON.stringify({ env: args.env, expectedTotalIfAll: getExpectedTableCount(), verifiedTables: totalTables, allOk, results }, null, 2)}\n`);
  if (!allOk) {
    process.exit(1);
  }
}

if (require.main === module) {
  main().catch((err) => {
    process.stderr.write(`VERIFY FAIL: ${err.code || err.name}: ${err.message}\n`);
    process.exit(1);
  });
}

module.exports = { verifyOwner };
