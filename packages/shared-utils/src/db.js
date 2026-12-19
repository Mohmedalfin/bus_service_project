const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');
const mysql = require('mysql2/promise');
const { ConfigError, parseStrictInt, parseLoopbackHost } = require('./config');

const MAX_SAFE_IDR = Number.MAX_SAFE_INTEGER; // 9007199254740991
const STRICT_SQL_MODE = [
  'ONLY_FULL_GROUP_BY',
  'STRICT_TRANS_TABLES',
  'NO_ZERO_IN_DATE',
  'NO_ZERO_DATE',
  'ERROR_FOR_DIVISION_BY_ZERO',
  'NO_ENGINE_SUBSTITUTION'
].join(',');

const SESSION_INIT_SQL = `SET SESSION time_zone = '+00:00', SESSION transaction_isolation = 'READ-COMMITTED', SESSION sql_mode = '${STRICT_SQL_MODE}'`;
const initializedConnections = new WeakSet();

function parseMoneyBigInt(raw, fieldName = 'amount', { allowZero = false } = {}) {
  if (raw === undefined || raw === null) {
    throw new RangeError(`${fieldName} is required`);
  }
  const str = typeof raw === 'bigint' ? raw.toString() : String(raw).trim();
  if (!/^\d+$/.test(str)) {
    throw new RangeError(`${fieldName} must be an exact non-negative integer`);
  }
  const big = BigInt(str);
  const minVal = allowZero ? 0n : 1n;
  if (big < minVal || big > BigInt(MAX_SAFE_IDR)) {
    throw new RangeError(`${fieldName} out of safe IDR range (${minVal}..${MAX_SAFE_IDR})`);
  }
  return Number(big);
}

function formatUtcTimestamp(raw) {
  if (raw === null || raw === undefined) {
    return null;
  }
  const str = String(raw).trim();
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(?:Z)?$/.exec(str);
  if (!match) {
    throw new RangeError('Invalid UTC DATETIME(6) string format');
  }
  const frac = (match[3] || '000000').padEnd(6, '0');
  return `${match[1]}T${match[2]}.${frac}Z`;
}

function splitSqlStatements(sqlText) {
  const statements = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < sqlText.length; i += 1) {
    const ch = sqlText[i];
    const next = sqlText[i + 1];

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        current += ch;
      }
      continue;
    }

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }

    if (!inSingle && !inDouble && !inBacktick) {
      if (ch === '-' && next === '-' && (sqlText[i + 2] === ' ' || sqlText[i + 2] === '\t' || sqlText[i + 2] === '\r' || sqlText[i + 2] === '\n')) {
        inLineComment = true;
        i += 1;
        continue;
      }
      if (ch === '/' && next === '*') {
        inBlockComment = true;
        i += 1;
        continue;
      }
    }

    if (ch === '\'' && !inDouble && !inBacktick) {
      if (inSingle && next === '\'') {
        current += '\'\'';
        i += 1;
        continue;
      }
      if (inSingle && sqlText[i - 1] === '\\') {
        current += ch;
        continue;
      }
      inSingle = !inSingle;
      current += ch;
      continue;
    }

    if (ch === '"' && !inSingle && !inBacktick) {
      if (inDouble && sqlText[i - 1] === '\\') {
        current += ch;
        continue;
      }
      inDouble = !inDouble;
      current += ch;
      continue;
    }

    if (ch === '`' && !inSingle && !inDouble) {
      inBacktick = !inBacktick;
      current += ch;
      continue;
    }

    if (ch === ';' && !inSingle && !inDouble && !inBacktick) {
      const trimmed = current.trim();
      if (trimmed.length > 0) {
        statements.push(trimmed);
      }
      current = '';
      continue;
    }

    current += ch;
  }

  const tail = current.trim();
  if (tail.length > 0) {
    statements.push(tail);
  }
  return statements;
}

function readEnvFile(appDir) {
  if (!appDir) {
    return {};
  }
  const envPath = path.join(appDir, '.env');
  if (!fs.existsSync(envPath)) {
    return {};
  }
  return dotenv.parse(fs.readFileSync(envPath, 'utf8'));
}

function loadDbConfig({
  expectedSchema,
  appDir,
  env = process.env,
  loadEnvFile = true,
  allowRoot = false
}) {
  if (!expectedSchema || !/^[a-z0-9_]+$/.test(expectedSchema)) {
    throw new ConfigError('DB_NAME', 'expectedSchema must be a valid canonical schema identifier');
  }

  const fileValues = loadEnvFile ? readEnvFile(appDir) : {};
  const merged = { ...fileValues, ...env };

  const host = parseLoopbackHost(merged.DB_HOST ?? '127.0.0.1', 'DB_HOST');
  const port = parseStrictInt(merged.DB_PORT ?? 3306, 'DB_PORT', { min: 1, max: 65535 });
  const database = String(merged.DB_NAME ?? '').trim();
  if (database !== expectedSchema) {
    throw new ConfigError('DB_NAME', `must exactly match owner schema ${expectedSchema}`);
  }

  const user = String(merged.DB_USER ?? '').trim();
  if (!user) {
    throw new ConfigError('DB_USER', 'value is required for activated database');
  }
  if (!allowRoot && user.toLowerCase() === 'root') {
    throw new ConfigError('DB_USER', 'root account is forbidden for runtime database access');
  }

  const password = merged.DB_PASSWORD === undefined || merged.DB_PASSWORD === null
    ? ''
    : String(merged.DB_PASSWORD);
  if (!allowRoot && password.length === 0) {
    throw new ConfigError('DB_PASSWORD', 'value is required for activated runtime database');
  }

  const connectionLimit = parseStrictInt(
    merged.DB_CONNECTION_LIMIT ?? 5,
    'DB_CONNECTION_LIMIT',
    { min: 1, max: 50 }
  );
  const queueLimit = parseStrictInt(
    merged.DB_QUEUE_LIMIT ?? 20,
    'DB_QUEUE_LIMIT',
    { min: 1, max: 500 }
  );
  const connectTimeout = parseStrictInt(
    merged.DB_CONNECT_TIMEOUT_MS ?? 5000,
    'DB_CONNECT_TIMEOUT_MS',
    { min: 500, max: 30000 }
  );

  return Object.freeze({
    host,
    port,
    database,
    user,
    password,
    connectionLimit,
    queueLimit,
    connectTimeout
  });
}

async function ensureConnectionSession(connection) {
  if (!initializedConnections.has(connection)) {
    await connection.query(SESSION_INIT_SQL);
    initializedConnections.add(connection);
  }
}

function createOwnerPool(dbConfig) {
  if (!dbConfig || !dbConfig.database || !dbConfig.user) {
    throw new ConfigError('DB_CONFIG', 'valid owner database configuration is required');
  }

  const pool = mysql.createPool({
    host: dbConfig.host,
    port: dbConfig.port,
    database: dbConfig.database,
    user: dbConfig.user,
    password: dbConfig.password,
    connectionLimit: dbConfig.connectionLimit,
    queueLimit: dbConfig.queueLimit,
    connectTimeout: dbConfig.connectTimeout,
    waitForConnections: true,
    multipleStatements: false,
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
    timezone: 'Z'
  });

  async function withConnection(work) {
    const conn = await pool.getConnection();
    let destroyConn = false;
    try {
      await ensureConnectionSession(conn);
      return await work(conn);
    } catch (err) {
      if (err && (err.fatal || err.code === 'PROTOCOL_CONNECTION_LOST' || err.code === 'ECONNRESET')) {
        destroyConn = true;
      }
      throw err;
    } finally {
      if (destroyConn && typeof conn.destroy === 'function') {
        conn.destroy();
      } else {
        conn.release();
      }
    }
  }

  async function withTransaction(work) {
    return withConnection(async (conn) => {
      await conn.beginTransaction();
      try {
        const result = await work(conn);
        await conn.commit();
        return result;
      } catch (primaryErr) {
        try {
          await conn.rollback();
        } catch (_rollbackErr) {
          // Preserve primary error; connection cleanup handled by withConnection.
        }
        throw primaryErr;
      }
    });
  }

  async function probeDatabase() {
    return withConnection(async (conn) => {
      const [rows] = await conn.execute(
        'SELECT 1 AS ok, DATABASE() AS current_schema, @@session.time_zone AS session_tz, @@session.transaction_isolation AS session_isolation, UTC_TIMESTAMP(6) AS db_utc'
      );
      return rows[0];
    });
  }

  async function closeDatabase() {
    await pool.end();
  }

  return Object.freeze({
    config: Object.freeze({
      host: dbConfig.host,
      port: dbConfig.port,
      database: dbConfig.database,
      user: dbConfig.user,
      connectionLimit: dbConfig.connectionLimit,
      queueLimit: dbConfig.queueLimit,
      connectTimeout: dbConfig.connectTimeout
    }),
    withConnection,
    withTransaction,
    probeDatabase,
    closeDatabase
  });
}

module.exports = {
  MAX_SAFE_IDR,
  STRICT_SQL_MODE,
  SESSION_INIT_SQL,
  parseMoneyBigInt,
  formatUtcTimestamp,
  splitSqlStatements,
  loadDbConfig,
  ensureConnectionSession,
  createOwnerPool
};
