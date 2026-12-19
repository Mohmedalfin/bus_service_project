import { existsSync } from 'node:fs';
import { ConfigError } from './errors.js';
import { getService } from './registry.js';

const NODE_ENVS = ['development', 'test']; // production deployment is not supported yet
const LOG_LEVELS = ['debug', 'info', 'warn', 'error'];
const LOOPBACK_HOSTS = ['127.0.0.1', 'localhost', '::1'];

// Strict integer: digits only, so "80abc", "-1", "3.5", "1e3" and "" are rejected.
export function parseStrictInt(raw, { min, max }) {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : null;
}

// Phase 00 validates only the common baseline. Feature-specific variables
// (DB_*, *_SERVICE_URL, keys, provider secrets) are validated fail-closed by
// the owning phase when the feature is activated.
export function loadServiceConfig(serviceId, env = process.env) {
  const service = getService(serviceId);
  const problems = [];

  const nodeEnv = env.NODE_ENV;
  if (!NODE_ENVS.includes(nodeEnv)) problems.push({ name: 'NODE_ENV', reason: `must be one of ${NODE_ENVS.join('|')}` });

  const host = env.HOST;
  if (!LOOPBACK_HOSTS.includes(host)) problems.push({ name: 'HOST', reason: 'must be a loopback address' });

  const port = parseStrictInt(env.PORT, { min: 1, max: 65535 });
  if (port === null) problems.push({ name: 'PORT', reason: 'must be an integer between 1 and 65535' });

  const logLevel = env.LOG_LEVEL ?? 'info';
  if (!LOG_LEVELS.includes(logLevel)) problems.push({ name: 'LOG_LEVEL', reason: `must be one of ${LOG_LEVELS.join('|')}` });

  const shutdownTimeoutMs = env.SHUTDOWN_TIMEOUT_MS === undefined ? 10000 : parseStrictInt(env.SHUTDOWN_TIMEOUT_MS, { min: 1000, max: 60000 });
  if (shutdownTimeoutMs === null) problems.push({ name: 'SHUTDOWN_TIMEOUT_MS', reason: 'must be an integer between 1000 and 60000' });

  if (problems.length > 0) throw new ConfigError(problems);
  return Object.freeze({ serviceId: service.id, nodeEnv, host, port, logLevel, shutdownTimeoutMs });
}

// Loads one app-local env file. Variables already present in process.env win.
export function loadEnvFileIfPresent(path) {
  if (!existsSync(path)) return false;
  process.loadEnvFile(path);
  return true;
}
