const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT_DIR = path.resolve(__dirname, '..');
const KEYS_DIR = path.join(ROOT_DIR, 'keys');

function generateRsaKeyPair() {
  return crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });
}

function writeFileSecure(filePath, content, { mode = 0o600 } = {}) {
  fs.writeFileSync(filePath, content, { encoding: 'utf8', mode });
}

function main() {
  const force = process.argv.includes('--force');
  fs.mkdirSync(KEYS_DIR, { recursive: true });

  const accessPrivPath = path.join(KEYS_DIR, 'auth-access-private.pem');
  const authSvcPrivPath = path.join(KEYS_DIR, 'auth-service-private.pem');
  const transportSvcPrivPath = path.join(KEYS_DIR, 'transport-service-private.pem');
  const bookingSvcPrivPath = path.join(KEYS_DIR, 'booking-service-private.pem');
  const paymentSvcPrivPath = path.join(KEYS_DIR, 'payment-service-private.pem');
  const ticketSvcPrivPath = path.join(KEYS_DIR, 'ticket-service-private.pem');
  const ticketValSvcPrivPath = path.join(KEYS_DIR, 'ticket-validation-service-private.pem');
  const checkoutKeysPath = path.join(KEYS_DIR, 'checkout-encryption-keys.json');
  const accessPubRingPath = path.join(KEYS_DIR, 'access-public-keys.json');
  const trustRegistryPath = path.join(KEYS_DIR, 'service-trust-registry.json');

  if (!force && fs.existsSync(ticketSvcPrivPath) && fs.existsSync(ticketValSvcPrivPath) && fs.existsSync(checkoutKeysPath)) {
    ensureAggregationKey();
    process.stdout.write('Dev keys already exist in keys/. Pass --force to regenerate.\n');
    return;
  }

  const accessPair = generateRsaKeyPair();
  const authSvcPair = generateRsaKeyPair();
  const transportSvcPair = generateRsaKeyPair();
  const bookingSvcPair = generateRsaKeyPair();
  const paymentSvcPair = generateRsaKeyPair();
  const ticketSvcPair = generateRsaKeyPair();
  const ticketValSvcPair = generateRsaKeyPair();

  writeFileSecure(accessPrivPath, accessPair.privateKey, { mode: 0o600 });
  writeFileSecure(authSvcPrivPath, authSvcPair.privateKey, { mode: 0o600 });
  writeFileSecure(transportSvcPrivPath, transportSvcPair.privateKey, { mode: 0o600 });
  writeFileSecure(bookingSvcPrivPath, bookingSvcPair.privateKey, { mode: 0o600 });
  writeFileSecure(paymentSvcPrivPath, paymentSvcPair.privateKey, { mode: 0o600 });
  writeFileSecure(ticketSvcPrivPath, ticketSvcPair.privateKey, { mode: 0o600 });
  writeFileSecure(ticketValSvcPrivPath, ticketValSvcPair.privateKey, { mode: 0o600 });

  writeFileSecure(
    checkoutKeysPath,
    `${JSON.stringify({ keys: { 'chk-dev-v1': crypto.randomBytes(32).toString('base64') } }, null, 2)}\n`,
    { mode: 0o600 }
  );

  writeFileSecure(
    accessPubRingPath,
    `${JSON.stringify({ keys: { 'auth-access-dev-v1': accessPair.publicKey } }, null, 2)}\n`,
    { mode: 0o644 }
  );

  const serviceTrustRegistry = {
    callers: {
      'auth-service': {
        scopes: ['INT-01', 'INT-02'],
        keys: { 'auth-svc-dev-v1': authSvcPair.publicKey }
      },
      'transport-service': {
        scopes: ['INT-03'],
        keys: { 'transport-svc-dev-v1': transportSvcPair.publicKey }
      },
      'booking-service': {
        scopes: ['INT-03', 'INT-07', 'INT-08', 'INT-09', 'INT-10', 'INT-11', 'INT-21', 'INT-22', 'INT-23', 'INT-26', 'INT-27', 'INT-33'],
        keys: { 'booking-svc-dev-v1': bookingSvcPair.publicKey }
      },
      'payment-service': {
        scopes: ['INT-03', 'INT-15', 'INT-16'],
        keys: { 'payment-svc-dev-v1': paymentSvcPair.publicKey }
      },
      'ticket-service': {
        scopes: ['INT-03', 'INT-12', 'INT-13', 'INT-17', 'INT-18'],
        keys: { 'ticket-svc-dev-v1': ticketSvcPair.publicKey }
      },
      'ticket-validation-service': {
        scopes: ['INT-03', 'INT-13', 'INT-28', 'INT-29'],
        keys: { 'ticket-val-svc-dev-v1': ticketValSvcPair.publicKey }
      }
    }
  };
  writeFileSecure(trustRegistryPath, `${JSON.stringify(serviceTrustRegistry, null, 2)}\n`, { mode: 0o644 });
  ensureAggregationKey({ force });

  process.stdout.write('Generated local development RSA-2048 & AES-256 keys in keys/ (gitignored).\n');
}

function ensureAggregationKey({ force = false } = {}) {
  const privatePath = path.join(KEYS_DIR, 'aggregation-service-private.pem');
  if (force || !fs.existsSync(privatePath)) { writeFileSecure(privatePath, generateRsaKeyPair().privateKey); }
  const publicKey = crypto.createPublicKey(fs.readFileSync(privatePath)).export({ type: 'spki', format: 'pem' });
  const registryPath = path.join(KEYS_DIR, 'service-trust-registry.json');
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
  const existing = registry.callers['aggregation-service'];
  if (existing && existing.keys['agg-svc-dev-v1'] && existing.keys['agg-svc-dev-v1'] !== publicKey) {
    throw new Error('Aggregation key differs from the existing trust registry');
  }
  registry.callers['aggregation-service'] = {
    scopes: ['INT-03', 'INT-04', 'INT-05', 'INT-06', 'INT-12', 'INT-14', 'INT-18', 'INT-19', 'INT-20', 'INT-24', 'INT-25', 'INT-30', 'INT-31', 'INT-32'],
    keys: { ...(existing ? existing.keys : {}), 'agg-svc-dev-v1': publicKey }
  };
  writeFileSecure(registryPath, `${JSON.stringify(registry, null, 2)}\n`, { mode: 0o644 });
}

if (require.main === module) {
  main();
}

module.exports = { main };
