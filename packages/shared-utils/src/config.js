const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');

const ALLOWED_NODE_ENVS = Object.freeze(['development', 'test']);
const ALLOWED_LOG_LEVELS = Object.freeze(['debug', 'info', 'warn', 'error', 'silent']);
const ALLOWED_LOOPBACK_HOSTS = Object.freeze(['127.0.0.1', '::1', 'localhost']);

class ConfigError extends Error {
  constructor(variableName, reason) {
    // Never include raw env values in error messages to avoid secret leakage.
    super(`Invalid configuration for ${variableName}: ${reason}`);
    this.name = 'ConfigError';
    this.variableName = variableName;
  }
}

function parseStrictInt(raw, name, { min, max }) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    throw new ConfigError(name, 'value is required');
  }
  const str = String(raw).trim();
  if (!/^\d+$/.test(str)) {
    throw new ConfigError(name, 'must be a strict non-negative integer');
  }
  const parsed = Number(str);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new ConfigError(name, `must be between ${min} and ${max}`);
  }
  return parsed;
}

function parseEnum(raw, name, allowed) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    throw new ConfigError(name, 'value is required');
  }
  const value = String(raw).trim();
  if (!allowed.includes(value)) {
    throw new ConfigError(name, `must be one of: ${allowed.join(', ')}`);
  }
  return value;
}

function parseLoopbackHost(raw, name) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    throw new ConfigError(name, 'value is required');
  }
  const value = String(raw).trim();
  if (!ALLOWED_LOOPBACK_HOSTS.includes(value)) {
    throw new ConfigError(name, 'must bind to a loopback host in local baseline');
  }
  return value;
}

function readAppEnvFile(appDir) {
  if (!appDir) {
    return {};
  }
  const envPath = path.join(appDir, '.env');
  if (!fs.existsSync(envPath)) {
    return {};
  }
  const content = fs.readFileSync(envPath, 'utf8');
  return dotenv.parse(content);
}

function loadAppConfig({
  serviceName,
  appDir,
  defaultPort,
  env = process.env,
  loadEnvFile = true
}) {
  if (!serviceName || typeof serviceName !== 'string') {
    throw new ConfigError('SERVICE_NAME', 'serviceName must be provided');
  }

  const fileValues = loadEnvFile ? readAppEnvFile(appDir) : {};
  const merged = { ...fileValues, ...env };

  const nodeEnv = parseEnum(merged.NODE_ENV ?? 'development', 'NODE_ENV', ALLOWED_NODE_ENVS);
  const host = parseLoopbackHost(merged.HOST ?? '127.0.0.1', 'HOST');
  const port = parseStrictInt(merged.PORT ?? defaultPort, 'PORT', { min: 1, max: 65535 });
  const logLevel = parseEnum(merged.LOG_LEVEL ?? 'info', 'LOG_LEVEL', ALLOWED_LOG_LEVELS);
  const shutdownTimeoutMs = parseStrictInt(
    merged.SHUTDOWN_TIMEOUT_MS ?? 10000,
    'SHUTDOWN_TIMEOUT_MS',
    { min: 100, max: 60000 }
  );

  return Object.freeze({
    serviceName,
    nodeEnv,
    host,
    port,
    logLevel,
    shutdownTimeoutMs
  });
}

module.exports = {
  ConfigError,
  ALLOWED_NODE_ENVS,
  ALLOWED_LOG_LEVELS,
  ALLOWED_LOOPBACK_HOSTS,
  parseStrictInt,
  parseEnum,
  parseLoopbackHost,
  loadAppConfig
};
