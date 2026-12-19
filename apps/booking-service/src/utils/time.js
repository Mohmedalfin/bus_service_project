const { AppError, formatUtcTimestamp } = require('@travel-booking/shared-utils');

const ISO_WITH_TZ_REGEX = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/;

function parseIsoTimestampToMysqlUtc(raw, fieldName = 'timestamp') {
  if (typeof raw !== 'string') {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: `Field ${fieldName} harus berupa timestamp ISO-8601.`,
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

  const date = new Date(parsedMs);
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  const frac = (match[7] || '000000').padEnd(6, '0');
  if (match[8] === 'Z') {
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
  return BigInt(Date.parse(`${match[1]}Z`)) * 1000n + BigInt(match[2]);
}

function addMsToMysqlUtc(mysqlUtcStr, deltaMs) {
  const micros = mysqlUtcToEpochMicros(mysqlUtcStr) + BigInt(Math.trunc(deltaMs)) * 1000n;
  const ms = Number(micros / 1000n);
  const subMs = Number(micros % 1000n);
  const date = new Date(ms);
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  const frac = `${pad(date.getUTCMilliseconds(), 3)}${pad(subMs, 3)}`;
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}.${frac}`;
}

function addSecondsToMysqlUtc(mysqlUtcStr, seconds) {
  return addMsToMysqlUtc(mysqlUtcStr, seconds * 1000);
}

module.exports = {
  parseIsoTimestampToMysqlUtc,
  mysqlUtcToEpochMicros,
  addMsToMysqlUtc,
  addSecondsToMysqlUtc
};
