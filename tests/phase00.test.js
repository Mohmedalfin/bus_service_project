const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');
const { SERVICE_REGISTRY } = require('../packages/shared-utils');

const ROOT_DIR = path.resolve(__dirname, '..');

test('workspace registry defines 9 unique services on ports 3000-3008 with valid manifests', () => {
  assert.equal(SERVICE_REGISTRY.length, 9);
  const ports = new Set();
  const ids = new Set();

  for (const svc of SERVICE_REGISTRY) {
    assert.equal(ports.has(svc.port), false, `duplicate port ${svc.port}`);
    assert.equal(ids.has(svc.id), false, `duplicate id ${svc.id}`);
    ports.add(svc.port);
    ids.add(svc.id);

    const pkgPath = path.join(ROOT_DIR, svc.dir, 'package.json');
    assert.equal(fs.existsSync(pkgPath), true, `missing ${pkgPath}`);
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    assert.equal(pkg.name, `@travel-booking/${svc.id}`);
    assert.equal(pkg.private, true);
    assert.ok(pkg.dependencies && pkg.dependencies.express);
  }
});

test('per-app .env.example enforces DB, JWT private key, and Midtrans isolation with no real secrets', () => {
  for (const svc of SERVICE_REGISTRY) {
    const envPath = path.join(ROOT_DIR, svc.dir, '.env.example');
    assert.equal(fs.existsSync(envPath), true, `missing ${envPath}`);
    const parsed = dotenv.parse(fs.readFileSync(envPath, 'utf8'));

    assert.equal(parsed.HOST, '127.0.0.1');
    assert.equal(parsed.PORT, String(svc.port));

    if (svc.ownerDb) {
      assert.equal(parsed.DB_NAME, svc.ownerDb);
      assert.equal(parsed.DB_USER, '');
      assert.equal(parsed.DB_PASSWORD, '');
    } else {
      assert.equal(parsed.DB_NAME, undefined, `${svc.id} must not declare DB_NAME`);
      assert.equal(parsed.DB_USER, undefined, `${svc.id} must not declare DB_USER`);
      assert.equal(parsed.DB_PASSWORD, undefined, `${svc.id} must not declare DB_PASSWORD`);
    }

    if (svc.id === 'auth-service') {
      assert.ok('ACCESS_JWT_PRIVATE_KEY_FILE' in parsed);
      assert.equal(parsed.ACCESS_JWT_PRIVATE_KEY_FILE, '');
    } else {
      assert.equal(parsed.ACCESS_JWT_PRIVATE_KEY_FILE, undefined, `${svc.id} must not own JWT private key`);
    }

    if (svc.id === 'payment-service') {
      assert.equal(parsed.MIDTRANS_ENV, 'sandbox');
      assert.equal(parsed.MIDTRANS_SERVER_KEY, '');
      assert.equal(parsed.MIDTRANS_SIGNATURE_SECRET_KEY, '');
    } else {
      assert.equal(parsed.MIDTRANS_SERVER_KEY, undefined, `${svc.id} must not declare MIDTRANS_SERVER_KEY`);
      assert.equal(parsed.MIDTRANS_SIGNATURE_SECRET_KEY, undefined, `${svc.id} must not declare MIDTRANS_SIGNATURE_SECRET_KEY`);
    }
  }
});

test('.gitignore protects secrets, nested .env, keys, and Postman environments while allowing examples', () => {
  const content = fs.readFileSync(path.join(ROOT_DIR, '.gitignore'), 'utf8');
  for (const rule of [
    'node_modules/',
    '.env',
    '.env.*',
    '!.env.example',
    'keys/',
    'secrets/',
    '*.pem',
    '*.key',
    'postman/*.postman_environment.json',
    '!postman/*.example.postman_environment.json'
  ]) {
    assert.equal(content.includes(rule), true, `missing .gitignore rule: ${rule}`);
  }
});
