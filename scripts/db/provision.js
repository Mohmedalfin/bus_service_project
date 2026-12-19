const { OWNER_MANIFEST, resolveSchemaName, resolveAccountNames } = require('./manifest');
const {
  parseCliArgs,
  resolveTargetOwners,
  ensureLocalCredentialsStore,
  getProvisionerCredentials,
  openDedicatedConnection
} = require('./cli-utils');

async function tableExists(conn, schema, tableName) {
  const [rows] = await conn.execute(
    'SELECT COUNT(*) AS cnt FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?',
    [schema, tableName]
  );
  return Number(rows[0].cnt) === 1;
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const owners = resolveTargetOwners(args.owner);
  const hostPattern = '127.0.0.1';

  const plan = owners.map((owner) => {
    const schema = resolveSchemaName(owner, args.env);
    const accounts = resolveAccountNames(owner, args.env);
    const tableGrants = Object.entries(OWNER_MANIFEST[owner].tables).map(([table, spec]) => ({
      table,
      privileges: spec.runtimePrivs
    }));
    return { owner, env: args.env, schema, hostPattern, accounts, tableGrants };
  });

  if (!args.apply) {
    process.stdout.write('PROVISION PLAN (read-only; pass --apply to execute):\n');
    process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
    return;
  }

  const credStore = ensureLocalCredentialsStore(args.env);
  const provCreds = getProvisionerCredentials();
  const conn = await openDedicatedConnection({
    host: args.host,
    port: args.port,
    user: provCreds.user,
    password: provCreds.password
  });

  try {
    for (const item of plan) {
      const ownerCreds = credStore.owners[item.owner];

      if (!args.grantRuntimeOnly) {
        await conn.query(
          `CREATE DATABASE IF NOT EXISTS \`${item.schema}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`
        );

        await conn.query(
          `CREATE USER IF NOT EXISTS ${conn.escape(ownerCreds.migratorUser)}@${conn.escape(hostPattern)} IDENTIFIED BY ${conn.escape(ownerCreds.migratorPassword)}`
        );
        await conn.query(
          `CREATE USER IF NOT EXISTS ${conn.escape(ownerCreds.runtimeUser)}@${conn.escape(hostPattern)} IDENTIFIED BY ${conn.escape(ownerCreds.runtimePassword)}`
        );

        // Migrator receives DDL + DML on its own schema only (never *.* or GRANT OPTION).
        await conn.query(
          `GRANT CREATE, ALTER, INDEX, REFERENCES, SELECT, INSERT, UPDATE, DELETE ON \`${item.schema}\`.* TO '${ownerCreds.migratorUser}'@'${hostPattern}'`
        );
      }

      // Grant exact table-level runtime privileges only for tables that already exist.
      let grantedTables = 0;
      for (const tg of item.tableGrants) {
        const exists = await tableExists(conn, item.schema, tg.table);
        if (exists) {
          await conn.query(
            `GRANT ${tg.privileges} ON \`${item.schema}\`.\`${tg.table}\` TO '${ownerCreds.runtimeUser}'@'${hostPattern}'`
          );
          grantedTables += 1;
        }
      }

      process.stdout.write(
        `PROVISIONED ${item.owner} (${item.env}): schema=${item.schema}, migrator=${ownerCreds.migratorUser}, runtime=${ownerCreds.runtimeUser}, table_grants=${grantedTables}/${item.tableGrants.length}\n`
      );
    }

    await conn.query('FLUSH PRIVILEGES');
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  process.stderr.write(`PROVISION FAIL: ${err.code || err.name}: ${err.message}\n`);
  process.exit(1);
});
