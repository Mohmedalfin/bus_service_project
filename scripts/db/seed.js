const path = require('node:path');
const { OWNER_MANIFEST, resolveSchemaName } = require('./manifest');
const {
  ROOT_DIR,
  parseCliArgs,
  resolveTargetOwners,
  getOwnerCredentials,
  openDedicatedConnection
} = require('./cli-utils');

async function seedOwner({ owner, env, host, port, seedBaseAt }) {
  const spec = OWNER_MANIFEST[owner];
  if (!spec.seedFile) {
    return { owner, env, schema: resolveSchemaName(owner, env), inserted: 0, existing: 0, note: 'Empty at foundation per PRD-04' };
  }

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
    const seedModule = require(path.join(ROOT_DIR, spec.seedFile));
    if (owner === 'user') {
      return await seedModule.seedUsers(conn, { seedBaseAt });
    }
    if (owner === 'transport') {
      return await seedModule.seedTransport(conn, { seedBaseAt });
    }
    return { owner, env, schema, inserted: 0, existing: 0 };
  } finally {
    await conn.end();
  }
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const owners = resolveTargetOwners(args.owner);
  const seedBaseAt = process.env.SEED_BASE_AT || '2026-12-20 00:00:00.000000';

  const results = [];
  for (const owner of owners) {
    const res = await seedOwner({
      owner,
      env: args.env,
      host: args.host,
      port: args.port,
      seedBaseAt
    });
    results.push(res);
  }

  process.stdout.write(`${JSON.stringify({ env: args.env, seedBaseAt, results }, null, 2)}\n`);
}

if (require.main === module) {
  main().catch((err) => {
    process.stderr.write(`SEED FAIL: ${err.code || err.name}: ${err.message}\n`);
    process.exit(1);
  });
}

module.exports = { seedOwner };
