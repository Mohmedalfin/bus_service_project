'use strict';
// INTG-04 / INTG-AC02: registry-driven HTTP assertions for all 48 public routes (via Gateway)
// and all 33 internal routes (direct to owners, deny-by-default). Success-path business effects
// are asserted in phase09-core / owner suites; here every route proves: routing reaches the owner for the
// permitted role, 401 without token, 403 for every other role, and no 5xx on malformed input.
const { before, after, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { startStack } = require('../helpers/stack');
const { api, seedStaff, registerCustomer, login } = require('../helpers/fixtures');
const { PUBLIC_ROUTES } = require('../../apps/api-gateway/src/routes/public-registry');
const { SERVICE_REGISTRY } = require('../../packages/shared-utils');

const ns = crypto.randomBytes(3).toString('hex');
const uuid = () => crypto.randomUUID();
const fill = (p) => p.replace(/:[A-Za-z_]+/g, () => uuid());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ROLES = ['ADMIN', 'CUSTOMER', 'OPERATOR'];
const allowed = {
  ADMIN: ['ADMIN', 'CUSTOMER_OR_ADMIN', 'AUTHENTICATED', 'OPTIONAL'],
  CUSTOMER: ['CUSTOMER', 'CUSTOMER_OR_ADMIN', 'AUTHENTICATED', 'OPTIONAL'],
  OPERATOR: ['OPERATOR', 'AUTHENTICATED', 'OPTIONAL']
};
let stack; const tokens = {};

const protectedRoutes = PUBLIC_ROUTES.filter((r) => !['GUEST', 'PROVIDER', 'OPTIONAL'].includes(r.authPolicy));
const send = (r, token) => api(r.method, fill(r.path), { token, key: uuid(), body: ['POST', 'PUT', 'PATCH'].includes(r.method) ? {} : undefined, raw: true });

describe('Phase 09 route contract over HTTP', () => {
  before(async () => {
    stack = await startStack();
    tokens.ADMIN = (await login((await seedStaff(ns, 'ADMIN', 'ra')).email)).token;
    tokens.OPERATOR = (await login((await seedStaff(ns, 'OPERATOR', 'ro')).email)).token;
    tokens.CUSTOMER = (await registerCustomer(ns, 'rc')).token;
  });
  after(async () => { if (stack) {await stack.stopAll();} });

  it('public: no token → 401 AUTH_REQUIRED on every protected route (paced under the invalid_auth limit)', async () => {
    let n = 0;
    for (const r of protectedRoutes) {
      if (n > 0 && n % 25 === 0) {await sleep(62000);}
      n += 1;
      const res = await send(r, undefined);
      assert.equal(res.status, 401, `${r.id} ${r.method} ${r.path}`);
    }
  });

  it('public: every disallowed role gets 403 (never reaches the owner)', async () => {
    for (const r of protectedRoutes) {
      for (const role of ROLES.filter((x) => !allowed[x].includes(r.authPolicy))) {
        const res = await send(r, tokens[role]);
        assert.equal(res.status, 403, `${r.id} as ${role}`);
      }
    }
  });

  it('public: an allowed role reaches the owner and never gets 401/403/5xx on empty or unknown input', async () => {
    const outcomes = {};
    for (const r of protectedRoutes) {
      const role = ROLES.find((x) => allowed[x].includes(r.authPolicy));
      const res = await send(r, tokens[role]);
      outcomes[r.id] = res.status;
      assert.ok(![401, 403].includes(res.status), `${r.id} as ${role} → ${res.status}`);
      assert.ok(res.status < 500, `${r.id} as ${role} → ${res.status} ${(res.text || '').slice(0, 120)}`);
    }
    assert.equal(Object.keys(outcomes).length, protectedRoutes.length);
  });

  it('public: OPTIONAL (guest-readable) routes answer without a token and never 5xx', async () => {
    for (const r of PUBLIC_ROUTES.filter((x) => x.authPolicy === 'OPTIONAL')) {
      const res = await api('GET', fill(r.path.replace(/\?.*$/, '')), { raw: true });
      assert.ok(res.status < 500 && res.status !== 401 && res.status !== 403, `${r.id} → ${res.status}`);
    }
  });

  it('public: wrong methods and path variants are never 2xx or 5xx', async () => {
    for (const r of PUBLIC_ROUTES.filter((x) => x.method === 'GET').slice(0, 10)) {
      const res = await api('DELETE', fill(r.path), { token: tokens.ADMIN, key: uuid(), raw: true });
      assert.ok([400, 404, 405].includes(res.status), `${r.id} DELETE → ${res.status}`);
    }
    for (const p of ['/api/v1//admin/fleets', '/api/v1/admin/fleets/', '/API/V1/admin/fleets', '/api/v1/admin/%66leets', '/api/v1/admin/fleets%00', '/api/v1/admin/fleets%2f..%2f..%2finternal', '/api/v1/admin/%252e%252e/fleets', '/api/v2/admin/fleets']) {
      const res = await api('GET', p, { token: tokens.ADMIN, raw: true });
      assert.ok(res.status === 400 || res.status === 404 || (res.status === 200 && p === '/api/v1/admin/%66leets') || res.status === 308, `${p} → ${res.status}`);
      assert.ok(res.status < 500, `${p} → ${res.status}`);
    }
  });

  it('public: PUB-38 webhook rejects unsigned/forged bodies and malformed JSON without 5xx', async () => {
    for (const body of ['{}', '{"order_id":"x"}', JSON.stringify({ order_id: 'x', status_code: '200', gross_amount: '1.00', transaction_status: 'settlement', signature_key: 'bad' })]) {
      const res = await api('POST', '/api/v1/webhooks/midtrans', { headers: { 'content-type': 'application/json' }, body: JSON.parse(body), raw: true });
      assert.ok([400, 401, 422].includes(res.status), `${body.slice(0, 30)} → ${res.status}`);
    }
    const bad = await fetch('http://127.0.0.1:3000/api/v1/webhooks/midtrans', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{not json' });
    assert.ok([400, 401].includes(bad.status), `malformed → ${bad.status}`);
  });

  it('internal: all 33 INT routes deny by default on their owner (no / garbage service assertion → 401/403, never 2xx/5xx)', async () => {
    const portOf = Object.fromEntries(SERVICE_REGISTRY.map((s) => [path.basename(s.dir), s.port]));
    let count = 0;
    for (const app of fs.readdirSync(path.join(__dirname, '..', '..', 'apps'))) {
      const file = path.join(__dirname, '..', '..', 'apps', app, 'src/routes/internal.routes.js');
      if (!fs.existsSync(file)) {continue;}
      const src = fs.readFileSync(file, 'utf8');
      for (const m of src.matchAll(/router\.(get|post|put|patch|delete)\(\s*'([^']+)'[\s\S]*?expectedScope: '(INT-\d+)'/g)) {
        const url = `http://127.0.0.1:${portOf[app]}/internal/v1${fill(m[2])}`;
        for (const headers of [{}, { 'x-service-authorization': 'Bearer garbage.garbage.garbage' }]) {
          const res = await fetch(url, { method: m[1].toUpperCase(), headers: { ...headers, ...(m[1] !== 'get' ? { 'content-type': 'application/json' } : {}) }, body: m[1] === 'get' ? undefined : '{}' });
          assert.ok([401, 403].includes(res.status), `${m[3]} ${m[1]} ${m[2]} ${Object.keys(headers).length ? 'garbage' : 'none'} → ${res.status}`);
        }
        count += 1;
      }
    }
    assert.equal(count, 33);
  });
});
