const fs = require('node:fs');
const crypto = require('node:crypto');

const MIN_RSA_MODULUS_BITS = 2048;

function validateRsaPublicKeyPem(pem, label) {
  if (typeof pem !== 'string' || !pem.includes('BEGIN PUBLIC KEY')) {
    throw new Error(`Invalid RSA public key PEM for ${label}`);
  }
  const keyObj = crypto.createPublicKey(pem);
  if (keyObj.asymmetricKeyType !== 'rsa') {
    throw new Error(`Public key for ${label} must be RSA`);
  }
  const modulusLength = keyObj.asymmetricKeyDetails && keyObj.asymmetricKeyDetails.modulusLength;
  if (!modulusLength || modulusLength < MIN_RSA_MODULUS_BITS) {
    throw new Error(`RSA key for ${label} must be at least ${MIN_RSA_MODULUS_BITS} bits`);
  }
  return pem;
}

function createPublicKeyRing(keysByKid) {
  if (!keysByKid || typeof keysByKid !== 'object' || Array.isArray(keysByKid)) {
    throw new Error('Public key ring must be an object mapping kid to PEM');
  }
  const normalized = Object.create(null);
  const entries = Object.entries(keysByKid);
  if (entries.length === 0) {
    throw new Error('Public key ring must contain at least one key');
  }
  for (const [kid, pem] of entries) {
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(kid)) {
      throw new Error(`Invalid kid format: ${kid}`);
    }
    normalized[kid] = validateRsaPublicKeyPem(pem, `kid:${kid}`);
  }
  return Object.freeze({
    getKey(kid) {
      if (typeof kid !== 'string') {
        return null;
      }
      return Object.prototype.hasOwnProperty.call(normalized, kid) ? normalized[kid] : null;
    },
    kids: Object.freeze(Object.keys(normalized))
  });
}

function loadPublicKeyRingFromFile(filePath) {
  if (!filePath || typeof filePath !== 'string') {
    throw new Error('Public key ring file path is required');
  }
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const keys = parsed && parsed.keys ? parsed.keys : parsed;
  return createPublicKeyRing(keys);
}

function createServiceTrustRegistry(rawRegistry) {
  if (!rawRegistry || typeof rawRegistry !== 'object' || !rawRegistry.callers) {
    throw new Error('Service trust registry must define callers map');
  }
  const callers = Object.create(null);
  for (const [callerName, spec] of Object.entries(rawRegistry.callers)) {
    if (!/^[a-z0-9-]{2,64}$/.test(callerName)) {
      throw new Error(`Invalid caller name in trust registry: ${callerName}`);
    }
    if (!spec || !Array.isArray(spec.scopes) || !spec.keys) {
      throw new Error(`Invalid trust registry entry for caller ${callerName}`);
    }
    callers[callerName] = Object.freeze({
      scopes: new Set(spec.scopes),
      keyRing: createPublicKeyRing(spec.keys)
    });
  }

  return Object.freeze({
    getCaller(callerName) {
      if (typeof callerName !== 'string') {
        return null;
      }
      return Object.prototype.hasOwnProperty.call(callers, callerName) ? callers[callerName] : null;
    }
  });
}

function loadServiceTrustRegistryFromFile(filePath) {
  if (!filePath || typeof filePath !== 'string') {
    throw new Error('Service trust registry file path is required');
  }
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return createServiceTrustRegistry(parsed);
}

function validateRsaPrivateKeyPem(pem, label) {
  if (typeof pem !== 'string' || !pem.includes('PRIVATE KEY')) {
    throw new Error(`Invalid RSA private key PEM for ${label}`);
  }
  const keyObj = crypto.createPrivateKey(pem);
  if (keyObj.asymmetricKeyType !== 'rsa') {
    throw new Error(`Private key for ${label} must be RSA`);
  }
  const modulusLength = keyObj.asymmetricKeyDetails && keyObj.asymmetricKeyDetails.modulusLength;
  if (!modulusLength || modulusLength < MIN_RSA_MODULUS_BITS) {
    throw new Error(`RSA private key for ${label} must be at least ${MIN_RSA_MODULUS_BITS} bits`);
  }
  return pem;
}

function loadRsaPrivateKeyFromFile(filePath, label = 'private_key') {
  if (!filePath || typeof filePath !== 'string') {
    throw new Error(`Private key file path is required for ${label}`);
  }
  const pem = fs.readFileSync(filePath, 'utf8');
  return validateRsaPrivateKeyPem(pem, label);
}

module.exports = {
  MIN_RSA_MODULUS_BITS,
  validateRsaPublicKeyPem,
  validateRsaPrivateKeyPem,
  loadRsaPrivateKeyFromFile,
  createPublicKeyRing,
  loadPublicKeyRingFromFile,
  createServiceTrustRegistry,
  loadServiceTrustRegistryFromFile
};
