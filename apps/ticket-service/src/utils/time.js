const { AppError, formatUtcTimestamp } = require('@travel-booking/shared-utils');

const ISO_WITH_TZ_REGEX = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/;

function parseIsoTimestampToMysqlUtc(raw, fieldName = 'timestamp') {
  if (typeof raw !== 'string') {
    throw new AppError({ code: 'VALIDATION_FAILED', message: `Field ${fieldName} harus berupa timestamp ISO-8601.`, statusCode: 422, retryable: false });
  }
  const trimmed = raw.trim();
  const match = ISO_WITH_TZ_REGEX.exec(trimmed);
  if (!match) {
    throw new AppError({ code: 'VALIDATION_FAILED', message: `Format timestamp ${fieldName} tidak valid.`, statusCode: 422, retryable: false });
  }
  const parsedMs = Date.parse(trimmed);
  if (!Number.isFinite(parsedMs)) {
    throw new AppError({ code: 'VALIDATION_FAILED', message: `Nilai timestamp ${fieldName} tidak valid.`, statusCode: 422, retryable: false });
  }
  const date = new Date(parsedMs);
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  const frac = (match[7] || '000000').padEnd(6, '0');
  if (match[8] === 'Z') {
    return `${match[1]}-${match[2]}-${match[3]} ${match[4]}:${match[5]}:${match[6]}.${frac}`;
  }
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}.${frac}`;
}

function mysqlUtcToEpochMicros(mysqlUtcStr) {
  const iso = formatUtcTimestamp(mysqlUtcStr);
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})\.(\d{6})Z$/.exec(iso);
  if (!match) {
    throw new RangeError('Invalid MySQL UTC timestamp');
  }
  return BigInt(Date.parse(`${match[1]}Z`)) * 1000n + BigInt(match[2]);
}

module.exports = {
  parseIsoTimestampToMysqlUtc,
  mysqlUtcToEpochMicros
};
