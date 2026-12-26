'use strict';
// Phase 09 harness: starts the nine real service processes against the canonical *_db
// owner schemas (services reject other names). Run only on a disposable instance; fixtures use a unique namespace using generated local keys. Env is injected per child; no .env files are written.
// Only children started here are ever signalled.
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');
const { spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const KEYS = path.join(ROOT, 'keys');
const REGISTRY = [
  ['api-gateway', 3000, null, null],
  ['auth-service', 3001, null, 'auth-svc-dev-v1'],
  ['user-service', 3002, 'user', null],
  ['transport-service', 3003, 'transport', 'transport-svc-dev-v1'],
  ['booking-service', 3004, 'booking', 'booking-svc-dev-v1'],
  ['payment-service', 3005, 'payment', 'payment-svc-dev-v1'],
  ['ticket-service', 3006, 'ticket', 'ticket-svc-dev-v1'],
  ['ticket-validation-service', 3007, null, 'ticket-val-svc-dev-v1'],
  ['aggregation-service', 3008, null, 'agg-svc-dev-v1']
];

function parseEnvFile(file) {
  const out = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) {out[m[1]] = m[2];}
  }
  return out;
}

function buildEnv(name, owner, kid, extra = {}) {
  const base = parseEnvFile(path.join(ROOT, 'apps', name, '.env.example'));
  const env = { ...base, NODE_ENV: 'development', LOG_LEVEL: 'error' };
  const keyFile = (f) => path.join(KEYS, f);
  if ('ACCESS_JWT_PUBLIC_KEYS_FILE' in base) {env.ACCESS_JWT_PUBLIC_KEYS_FILE = keyFile('access-public-keys.json');}
  if ('SERVICE_TRUST_REGISTRY_FILE' in base) {env.SERVICE_TRUST_REGISTRY_FILE = keyFile('service-trust-registry.json');}
  if (kid) {
    env.SERVICE_SIGNING_KEY_FILE = keyFile(`${name}-private.pem`);
    env.SERVICE_SIGNING_KID = kid;
  }
  if (name === 'auth-service') {
    env.ACCESS_JWT_PRIVATE_KEY_FILE = keyFile('auth-access-private.pem');
    env.ACCESS_JWT_KID = 'auth-access-dev-v1';
  }
  if (owner) {
    const creds = JSON.parse(fs.readFileSync(path.join(ROOT, 'secrets', 'db-credentials.dev.json'), 'utf8')).owners[owner];
    env.DB_USER = creds.runtimeUser;
    env.DB_PASSWORD = creds.runtimePassword;
    env.DB_NAME = `${owner}_db`; // services only accept their canonical schema (shared-utils loadDbConfig)
    env.DB_HOST = '127.0.0.1';
    env.DB_PORT = process.env.DB_PORT || '3306';
  }
  if (name === 'payment-service') {
    env.CHECKOUT_ENCRYPTION_KEYS_FILE = keyFile('checkout-encryption-keys.json');
    env.CHECKOUT_ACTIVE_KEY_ID = Object.keys(JSON.parse(fs.readFileSync(keyFile('checkout-encryption-keys.json'), 'utf8')).keys)[0];
  }
  if (name === 'payment-service') {
    // Non-functional placeholders so readiness can pass without provider access.
    // Any call to the real provider with these fails authentication; no real credentials here.
    env.MIDTRANS_ENV = 'sandbox';
    env.MIDTRANS_SERVER_KEY = 'SB-Mid-server-PLACEHOLDER';
    env.MIDTRANS_SIGNATURE_SECRET_KEY = 'SB-Mid-server-PLACEHOLDER';
    env.MIDTRANS_ENABLED_PAYMENTS = 'bca_va';
  }
  return { ...env, ...(extra[name] || {}) };
}

function get(port, p, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: p, timeout: timeoutMs }, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
  });
}

async function startStack({ only, extraEnv = {}, readyTimeoutMs = 30000 } = {}) {
  const children = new Map();
  const services = REGISTRY.filter(([name]) => !only || only.includes(name));
  const spawnOne = ([name, , owner, kid]) => spawn(process.execPath, ['src/server.js'], {
    cwd: path.join(ROOT, 'apps', name),
    env: { PATH: process.env.PATH, ...buildEnv(name, owner, kid, extraEnv) },
    stdio: process.env.STACK_STDIO === 'inherit' ? 'inherit' : 'ignore'
  });
  const waitReady = async (port) => {
    const deadline = Date.now() + readyTimeoutMs;
    let code = null;
    while (Date.now() < deadline) {
      code = await get(port, '/health/ready');
      if (code === 200) {break;}
      await new Promise((r) => setTimeout(r, 200));
    }
    return code;
  };
  const stop = async (name) => {
    const child = children.get(name);
    if (!child || child.exitCode !== null) {return;}
    child.kill('SIGTERM');
    await new Promise((resolve) => {
      const t = setTimeout(() => { child.kill('SIGKILL'); resolve(); }, 8000);
      child.once('exit', () => { clearTimeout(t); resolve(); });
    });
  };
  const stopAll = async () => { for (const name of [...children.keys()]) {await stop(name);} };
  const restart = async (name) => {
    const svc = services.find((x) => x[0] === name);
    children.set(name, spawnOne(svc));
    return waitReady(svc[1]);
  };
  try {
    for (const svc of services) {
      if ((await get(svc[1], '/health/live')) !== null) {throw new Error(`port ${svc[1]} already in use; refusing to start ${svc[0]}`);}
      children.set(svc[0], spawnOne(svc));
    }
    const status = {};
    for (const [name, port] of services) {status[name] = { port, ready: await waitReady(port) };}
    return { status, stop, restart, stopAll, base: 'http://127.0.0.1:3000' };
  } catch (err) {
    await stopAll();
    throw err;
  }
}

module.exports = { REGISTRY, startStack, get, buildEnv };
