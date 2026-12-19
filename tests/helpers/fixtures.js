'use strict';
const crypto = require('node:crypto');
const argon2 = require('argon2');
const { getOwnerCredentials, openDedicatedConnection } = require('../../scripts/db/cli-utils');

const BASE = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';
const PASSWORD = `E2e-${crypto.randomBytes(9).toString('hex')}!aA1`; // per-run synthetic secret, never logged

async function api(method, path, { token, body, key, headers = {}, raw = false, base = BASE } = {}) {
  const h = { accept: 'application/json', ...headers };
  if (token) {h.authorization = `Bearer ${token}`;}
  if (body !== undefined) {h['content-type'] = 'application/json';}
  if (key) {h['idempotency-key'] = key;}
  const res = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-JSON */ }
  return raw ? { status: res.status, headers: res.headers, text, json } : { status: res.status, json, headers: res.headers };
}

// Inserts a synthetic ADMIN/OPERATOR directly with the User owner's runtime account
// (public registration only creates CUSTOMERs). Emails are namespaced per run.
async function seedStaff(ns, role, label) {
  const creds = getOwnerCredentials('user', 'dev', 'runtime');
  const conn = await openDedicatedConnection({ host: '127.0.0.1', port: Number(process.env.DB_PORT || 3306), user: creds.user, password: creds.password, database: 'user_db' });
  try {
    const email = `${label}.${ns}@e2e.example.test`;
    const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
    const id = crypto.randomUUID();
    await conn.execute(
      `INSERT INTO users (id, email, password_hash, full_name, phone, role, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, NULL, ?, 'ACTIVE', UTC_TIMESTAMP(6), UTC_TIMESTAMP(6))`,
      [id, email, hash, `E2E ${label}`, role]
    );
    return { id, email };
  } finally {
    await conn.end();
  }
}

async function login(email) {
  const r = await api('POST', '/api/v1/auth/login', { body: { email, password: PASSWORD } });
  if (r.status !== 200) {throw new Error(`login failed for fixture (${r.status})`);}
  return { token: r.json.data.access_token, user: r.json.data.user };
}

async function registerCustomer(ns, label) {
  const email = `${label}.${ns}@e2e.example.test`;
  const r = await api('POST', '/api/v1/auth/register', { key: crypto.randomUUID(), body: { full_name: `E2E ${label}`, email, password: PASSWORD, phone: '+6281200000000' } });
  if (![200, 201].includes(r.status)) {throw new Error(`register failed (${r.status})`);}
  return { email, ...(await login(email)) };
}

module.exports = { BASE, PASSWORD, api, seedStaff, login, registerCustomer };
