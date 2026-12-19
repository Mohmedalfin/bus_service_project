const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const mysql = require('mysql2/promise');
const { OWNER_ORDER, resolveAccountNames } = require('./manifest');
const { ensureConnectionSession } = require('../../packages/shared-utils');

const ROOT_DIR = path.resolve(__dirname, '../..');
const ALLOWED_ENVS = Object.freeze(['dev', 'test']);
const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = 3306;

function parseCliArgs(argv) {
  const args = {
    owner: 'all',
    env: 'dev',
    apply: false,
    grantRuntimeOnly: false,
    host: process.env.DB_HOST || DEFAULT_HOST,
    port: Number(process.env.DB_PORT || DEFAULT_PORT)
  };

  for (const token of argv) {
    if (token === '--apply') {
      args.apply = true;
    } else if (token === '--grant-runtime') {
      args.grantRuntimeOnly = true;
    } else if (token.startsWith('--owner=')) {
      args.owner = token.slice('--owner='.length).trim();
    } else if (token.startsWith('--env=')) {
      args.env = token.slice('--env='.length).trim();
    } else if (token.startsWith('--host=')) {
      args.host = token.slice('--host='.length).trim();
    } else if (token.startsWith('--port=')) {
      args.port = Number(token.slice('--port='.length).trim());
    } else {
      throw new Error(`Unrecognized argument: ${token}`);
    }
  }

  if (!ALLOWED_ENVS.includes(args.env)) {
    throw new Error(`Invalid --env value. Allowed: ${ALLOWED_ENVS.join(', ')}`);
  }

  if (args.owner !== 'all' && !OWNER_ORDER.includes(args.owner)) {
    throw new Error(`Invalid --owner value. Allowed: all, ${OWNER_ORDER.join(', ')}`);
  }

  if (!['127.0.0.1', 'localhost', '::1'].includes(args.host)) {
    throw new Error('Only loopback DB_HOST is permitted in local foundation scripts');
  }

  if (!Number.isInteger(args.port) || args.port < 1 || args.port > 65535) {
    throw new Error('Invalid DB port');
  }

  return args;
}

function resolveTargetOwners(ownerArg) {
  return ownerArg === 'all' ? [...OWNER_ORDER] : [ownerArg];
}

function getCredentialsFilePath(env) {
  return path.join(ROOT_DIR, 'secrets', `db-credentials.${env}.json`);
}

function loadLocalCredentialsStore(env) {
  const filePath = getCredentialsFilePath(env);
  if (!fs.existsSync(filePath)) {
    return null;
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function ensureLocalCredentialsStore(env) {
  const existing = loadLocalCredentialsStore(env);
  if (existing) {
    return existing;
  }

  const secretsDir = path.join(ROOT_DIR, 'secrets');
  fs.mkdirSync(secretsDir, { recursive: true });

  const store = { env, host: DEFAULT_HOST, owners: {} };
  for (const owner of OWNER_ORDER) {
    const accounts = resolveAccountNames(owner, env);
    store.owners[owner] = {
      runtimeUser: accounts.runtimeUser,
      runtimePassword: crypto.randomBytes(24).toString('base64url'),
      migratorUser: accounts.migratorUser,
      migratorPassword: crypto.randomBytes(24).toString('base64url')
    };
  }

  const filePath = getCredentialsFilePath(env);
  fs.writeFileSync(filePath, `${JSON.stringify(store, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  return store;
}

function getProvisionerCredentials() {
  return {
    user: process.env.DB_PROVISION_USER || 'root',
    password: process.env.DB_PROVISION_PASSWORD || ''
  };
}

function getOwnerCredentials(owner, env, role) {
  const upperOwner = owner.toUpperCase();
  const upperRole = role.toUpperCase();
  const envUser = process.env[`DB_${upperOwner}_${upperRole}_USER`];
  const envPass = process.env[`DB_${upperOwner}_${upperRole}_PASSWORD`];
  if (envUser && envPass !== undefined) {
    return { user: envUser, password: envPass };
  }

  const store = loadLocalCredentialsStore(env);
  if (store && store.owners && store.owners[owner]) {
    if (role === 'migrator') {
      return {
        user: store.owners[owner].migratorUser,
        password: store.owners[owner].migratorPassword
      };
    }
    if (role === 'runtime') {
      return {
        user: store.owners[owner].runtimeUser,
        password: store.owners[owner].runtimePassword
      };
    }
  }

  throw new Error(
    `Missing ${role} credentials for ${owner} (${env}). Run db:provision --env=${env} --apply or provide env vars.`
  );
}

async function openDedicatedConnection({ host, port, user, password, database }) {
  const conn = await mysql.createConnection({
    host,
    port,
    user,
    password,
    database,
    multipleStatements: false,
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
    connectTimeout: 5000,
    timezone: 'Z'
  });
  await ensureConnectionSession(conn);
  return conn;
}

module.exports = {
  ROOT_DIR,
  parseCliArgs,
  resolveTargetOwners,
  getCredentialsFilePath,
  loadLocalCredentialsStore,
  ensureLocalCredentialsStore,
  getProvisionerCredentials,
  getOwnerCredentials,
  openDedicatedConnection
};
