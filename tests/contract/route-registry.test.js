'use strict';
// INTG-04 / RD-D13: static contract audit of PRD-05 route tables against the actual
// Gateway registry and owner internal routers. This proves registry parity only;
// HTTP success/denial/state-effect assertions remain in owner tests and E2E (NOT covered here).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PUBLIC_ROUTES } = require('../../apps/api-gateway/src/routes/public-registry');

const ROOT = path.join(__dirname, '..', '..');
const prd = fs.readFileSync(path.join(ROOT, 'docs/prd/05-api-contract.md'), 'utf8');

function prdPublic() {
  const rows = new Map();
  for (const m of prd.matchAll(/^\| (PUB-\d+) \| (GET|POST|PUT|PATCH|DELETE) `([^`]+)` \|/gm)) {
    rows.set(m[1], { method: m[2], path: `/api/v1${m[3]}` });
  }
  return rows;
}

function prdInternal() {
  const rows = new Map();
  for (const m of prd.matchAll(/^\| (INT-\d+) \|(?: [A-Za-z/, ]+ \|)? (GET|POST|PUT|PATCH|DELETE) `([^`]+)` \|/gm)) {
    rows.set(m[1], { method: m[2], path: m[3] });
  }
  const c = prd.match(/INT-33 \(Booking → Payment\): `(POST) (\/internal\/v1)?([^`]+)`/);
  if (c) {rows.set('INT-33', { method: c[1], path: c[3] });}
  return rows;
}

function codeInternal() {
  const rows = new Map();
  const apps = fs.readdirSync(path.join(ROOT, 'apps'));
  for (const app of apps) {
    const file = path.join(ROOT, 'apps', app, 'src/routes/internal.routes.js');
    if (!fs.existsSync(file)) {continue;}
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/router\.(get|post|put|patch|delete)\(\s*'([^']+)'[\s\S]*?expectedScope: '(INT-\d+)'/g)) {
      assert.ok(!rows.has(m[3]), `duplicate implementation of ${m[3]}`);
      rows.set(m[3], { method: m[1].toUpperCase(), path: m[2], owner: app });
    }
  }
  return rows;
}

test('PRD-05 declares 47 public routes and the gateway registry matches exactly (id, method, path)', () => {
  const doc = prdPublic();
  assert.equal(doc.size, 47);
  assert.equal(PUBLIC_ROUTES.length, 47);
  for (const r of PUBLIC_ROUTES) {
    const d = doc.get(r.id);
    assert.ok(d, `${r.id} missing in PRD-05`);
    assert.deepEqual({ method: r.method, path: r.path }, d, r.id);
  }
});

test('no public route exposes /internal/v1 and (method,path) pairs are unique', () => {
  const seen = new Set();
  for (const r of PUBLIC_ROUTES) {
    assert.ok(r.path.startsWith('/api/v1/'), r.id);
    assert.ok(!r.path.includes('/internal'), r.id);
    const key = `${r.method} ${r.path.replace(/:[A-Za-z_]+/g, ':p')}`;
    assert.ok(!seen.has(key), `duplicate ${key}`);
    seen.add(key);
  }
});

test('PRD-05 declares 33 internal routes and each is implemented exactly once with matching method/path', () => {
  const doc = prdInternal();
  const code = codeInternal();
  assert.equal(doc.size, 33);
  assert.equal(code.size, 33);
  for (const [id, d] of doc) {
    const c = code.get(id);
    assert.ok(c, `${id} not implemented`);
    const normalize = (p) => p.replace(/^\/internal\/v1/, '');
    assert.deepEqual({ method: c.method, path: normalize(c.path) }, { method: d.method, path: normalize(d.path) }, id);
  }
});

test('internal route count per owner follows Phase 09 §6.3', () => {
  const expected = { 'user-service': 3, 'transport-service': 11, 'booking-service': 6, 'payment-service': 6, 'ticket-service': 7 };
  const counts = {};
  for (const c of codeInternal().values()) {counts[c.owner] = (counts[c.owner] ?? 0) + 1;}
  assert.deepEqual(counts, expected);
});
