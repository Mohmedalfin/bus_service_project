const { AppError, formatUtcTimestamp } = require('@travel-booking/shared-utils');

const ISO_WITH_TZ_REGEX = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/;
const WIB_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

function formatDateToMysqlUtc(date) {
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  const y = date.getUTCFullYear();
  const m = pad(date.getUTCMonth() + 1);
  const d = pad(date.getUTCDate());
  const hh = pad(date.getUTCHours());
  const mm = pad(date.getUTCMinutes());
  const ss = pad(date.getUTCSeconds());
  const ms = pad(date.getUTCMilliseconds(), 3);
  return `${y}-${m}-${d} ${hh}:${mm}:${ss}.${ms}000`;
}

function parseIsoTimestampToMysqlUtc(raw, fieldName = 'timestamp') {
  if (typeof raw !== 'string') {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: `Field ${fieldName} harus berupa timestamp ISO-8601 UTC/ber-offset.`,
      statusCode: 422,
      retryable: false,
      details: [{ field: fieldName, reason: 'INVALID_TIMESTAMP' }]
    });
  }
  const trimmed = raw.trim();
  const match = ISO_WITH_TZ_REGEX.exec(trimmed);
  if (!match) {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: `Format timestamp ${fieldName} tidak valid.`,
      statusCode: 422,
      retryable: false,
      details: [{ field: fieldName, reason: 'INVALID_TIMESTAMP' }]
    });
  }

  const parsedMs = Date.parse(trimmed);
  if (!Number.isFinite(parsedMs)) {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: `Nilai timestamp ${fieldName} tidak valid.`,
      statusCode: 422,
      retryable: false,
      details: [{ field: fieldName, reason: 'INVALID_TIMESTAMP' }]
    });
  }

  // Preserve sub-millisecond precision if UTC 'Z' was supplied; otherwise normalize to UTC milliseconds.
  const date = new Date(parsedMs);
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  const frac = (match[7] || '000000').padEnd(6, '0');
  if (match[8] === 'Z') {
    // Verify calendar date did not overflow (e.g. Feb 30).
    if (
      date.getUTCFullYear() !== Number(match[1]) ||
      date.getUTCMonth() + 1 !== Number(match[2]) ||
      date.getUTCDate() !== Number(match[3])
    ) {
      throw new AppError({
        code: 'VALIDATION_FAILED',
        message: `Tanggal pada ${fieldName} tidak valid.`,
        statusCode: 422,
        retryable: false,
        details: [{ field: fieldName, reason: 'INVALID_TIMESTAMP' }]
      });
    }
    return `${match[1]}-${match[2]}-${match[3]} ${match[4]}:${match[5]}:${match[6]}.${frac}`;
  }

  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}.${frac}`;
}

function mysqlUtcToEpochMicros(mysqlUtcStr) {
  const iso = formatUtcTimestamp(mysqlUtcStr);
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})\.(\d{6})Z$/.exec(iso);
  if (!match) {
    throw new RangeError('Invalid MySQL UTC timestamp string');
  }
  const wholeSecMs = Date.parse(`${match[1]}Z`);
  return BigInt(wholeSecMs) * 1000n + BigInt(match[2]);
}

function addSecondsToMysqlUtc(mysqlUtcStr, seconds) {
  const micros = mysqlUtcToEpochMicros(mysqlUtcStr) + BigInt(seconds) * 1_000_000n;
  const ms = Number(micros / 1000n);
  const subMsMicros = Number(micros % 1000n);
  const date = new Date(ms);
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  const frac = `${pad(date.getUTCMilliseconds(), 3)}${pad(subMsMicros, 3)}`;
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}.${frac}`;
}

// Convert YYYY-MM-DD in WIB (UTC+07:00) into UTC half-open [startUtc, endUtc) DATETIME(6) strings.
function wibDateToUtcRange(dateStr, fieldName = 'date') {
  if (typeof dateStr !== 'string' || !WIB_DATE_REGEX.test(dateStr.trim())) {
    throw new AppError({
      code: 'INVALID_QUERY',
      message: `Query parameter ${fieldName} harus berformat YYYY-MM-DD.`,
      statusCode: 400,
      retryable: false
    });
  }
  const [, yStr, mStr, dStr] = WIB_DATE_REGEX.exec(dateStr.trim());
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const utcMidnight = Date.UTC(y, m - 1, d, 0, 0, 0, 0);
  const check = new Date(utcMidnight);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() + 1 !== m || check.getUTCDate() !== d) {
    throw new AppError({
      code: 'INVALID_QUERY',
      message: `Tanggal pada ${fieldName} tidak valid.`,
      statusCode: 400,
      retryable: false
    });
  }

  const startMs = utcMidnight - WIB_OFFSET_MS;
  const endMs = startMs + 24 * 60 * 60 * 1000;
  return {
    startUtc: formatDateToMysqlUtc(new Date(startMs)),
    endUtc: formatDateToMysqlUtc(new Date(endMs))
  };
}

function isRetryableLockError(err) {
  return Boolean(
    err &&
    (err.code === 'ER_LOCK_DEADLOCK' ||
      err.code === 'ER_LOCK_WAIT_TIMEOUT' ||
      err.errno === 1213 ||
      err.errno === 1205)
  );
}

async function withDeadlockRetry(fn, { maxRetries = 2 } = {}) {
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await fn(attempt);
    } catch (err) {
      if (!isRetryableLockError(err) || attempt >= maxRetries) {
        throw err;
      }
      const delayMs = 10 + Math.floor(Math.random() * 25) * (attempt + 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  return undefined;
}

module.exports = {
  formatDateToMysqlUtc,
  parseIsoTimestampToMysqlUtc,
  mysqlUtcToEpochMicros,
  addSecondsToMysqlUtc,
  wibDateToUtcRange,
  isRetryableLockError,
  withDeadlockRetry
};
