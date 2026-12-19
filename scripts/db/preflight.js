const { OWNER_ORDER, resolveSchemaName } = require('./manifest');
const {
  parseCliArgs,
  getProvisionerCredentials,
  openDedicatedConnection
} = require('./cli-utils');

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const creds = getProvisionerCredentials();
  const conn = await openDedicatedConnection({
    host: args.host,
    port: args.port,
    user: creds.user,
    password: creds.password
  });

  try {
    const [serverInfo] = await conn.query(
      'SELECT VERSION() AS version, @@version_comment AS distribution, CURRENT_USER() AS authenticated_account, @@port AS server_port, @@session.sql_mode AS sql_mode, @@session.time_zone AS session_tz, @@session.transaction_isolation AS isolation, UTC_TIMESTAMP(6) AS utc_now'
    );

    const schemas = OWNER_ORDER.map((o) => resolveSchemaName(o, args.env));
    const placeholders = schemas.map(() => '?').join(', ');
    const [existingSchemas] = await conn.execute(
      `SELECT SCHEMA_NAME, DEFAULT_CHARACTER_SET_NAME, DEFAULT_COLLATION_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME IN (${placeholders}) ORDER BY SCHEMA_NAME`,
      schemas
    );

    const [tableCounts] = await conn.execute(
      `SELECT TABLE_SCHEMA, COUNT(*) AS table_count FROM information_schema.TABLES WHERE TABLE_SCHEMA IN (${placeholders}) GROUP BY TABLE_SCHEMA ORDER BY TABLE_SCHEMA`,
      schemas
    );

    const [engines] = await conn.query("SELECT ENGINE, SUPPORT FROM information_schema.ENGINES WHERE ENGINE = 'InnoDB'");

    const report = {
      env: args.env,
      server: serverInfo[0],
      innodb: engines[0] || null,
      target_schemas: schemas,
      existing_schemas: existingSchemas,
      table_counts: tableCounts
    };

    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  process.stderr.write(`PREFLIGHT FAIL: ${err.code || err.name}: ${err.message}\n`);
  process.exit(1);
});
