const { SERVICE_REGISTRY } = require('./registry');
const {
  ConfigError,
  ALLOWED_NODE_ENVS,
  ALLOWED_LOG_LEVELS,
  ALLOWED_LOOPBACK_HOSTS,
  parseStrictInt,
  parseEnum,
  parseLoopbackHost,
  loadAppConfig
} = require('./config');
const { createLogger, ALLOWED_FIELDS, LEVEL_PRIORITY } = require('./logger');
const { SAFE_ID_REGEX, normalizeHeaderId, createRequestContextMiddleware } = require('./request-context');
const { AppError, notFoundHandler, createErrorHandler } = require('./errors');
const { createHealthRouter } = require('./health');
const { createBaseApp } = require('./app-factory');
const { startServiceServer } = require('./server');
const {
  MAX_SAFE_IDR,
  STRICT_SQL_MODE,
  SESSION_INIT_SQL,
  parseMoneyBigInt,
  formatUtcTimestamp,
  splitSqlStatements,
  loadDbConfig,
  ensureConnectionSession,
  createOwnerPool
} = require('./db');
const security = require('./security/key-registry');
const accessJwt = require('./security/access-jwt');
const serviceJws = require('./security/service-jws');
const actorJws = require('./security/actor-jws');
const httpJson = require('./http-json');

module.exports = {
  SERVICE_REGISTRY,
  ConfigError,
  ALLOWED_NODE_ENVS,
  ALLOWED_LOG_LEVELS,
  ALLOWED_LOOPBACK_HOSTS,
  parseStrictInt,
  parseEnum,
  parseLoopbackHost,
  loadAppConfig,
  createLogger,
  ALLOWED_FIELDS,
  LEVEL_PRIORITY,
  SAFE_ID_REGEX,
  normalizeHeaderId,
  createRequestContextMiddleware,
  AppError,
  notFoundHandler,
  createErrorHandler,
  createHealthRouter,
  createBaseApp,
  startServiceServer,
  MAX_SAFE_IDR,
  STRICT_SQL_MODE,
  SESSION_INIT_SQL,
  parseMoneyBigInt,
  formatUtcTimestamp,
  splitSqlStatements,
  loadDbConfig,
  ensureConnectionSession,
  createOwnerPool,
  ...security,
  ...accessJwt,
  ...serviceJws,
  ...actorJws,
  ...httpJson
};
