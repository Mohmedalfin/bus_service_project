const { AppError, formatUtcTimestamp } = require('@travel-booking/shared-utils');

const ISO_WITH_TZ_REGEX = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/;
const MIDTRANS_TS_REGEX = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

function parseIsoTimestampToMysqlUtc(raw, fieldName = 'timestamp') {
  if (typeof raw !== 'string') {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: `Field ${fieldName} harus berupa timestamp ISO-8601.`,
      statusCode: 422,
      retryable: false
    });
  }
  const trimmed = raw.trim();
  const match = ISO_WITH_TZ_REGEX.exec(trimmed);
  if (!match) {
    throw new AppError({
      code: 'VALIDATION_FAILED',
      message: `Format timestamp ${fieldName} tidak valid.`,
      statusCode: 422,
      retryable: false
    });
  }
  const parsedMs = Date.parse(trimmed);
  if (!Number.isFinite(parsedMs)) {
    throw new AppError({ code: 'VALIDATION_FAILED', message: `Timestamp ${fieldName} tidak valid.`, statusCode: 422, retryable: false });
  }
  const date = new Date(parsedMs);
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  const frac = (match[7] || '000000').padEnd(6, '0');
  if (match[8] === 'Z') {
    return `${match[1]}-${match[2]}-${match[3]} ${match[4]}:${match[5]}:${match[6]}.${frac}`;
  }
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}.${frac}`;
}

// Parse Midtrans "YYYY-MM-DD HH:mm:ss" (WIB +07:00) or ISO-8601 into MySQL UTC DATETIME(6).
function parseProviderTimestampToMysqlUtc(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') {
    return null;
  }
  const trimmed = raw.trim();
  if (ISO_WITH_TZ_REGEX.test(trimmed)) {
    return parseIsoTimestampToMysqlUtc(trimmed, 'provider_timestamp');
  }
  const match = MIDTRANS_TS_REGEX.exec(trimmed);
  if (!match) {
    return null;
  }
  const isoWib = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}+07:00`;
  return parseIsoTimestampToMysqlUtc(isoWib, 'provider_timestamp');
}

function formatMysqlUtcToMidtransWib(mysqlUtcStr) {
  const iso = formatUtcTimestamp(mysqlUtcStr);
  const ms = Date.parse(iso) + WIB_OFFSET_MS;
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} +0700`;
}

function mysqlUtcToEpochMicros(mysqlUtcStr) {
  const iso = formatUtcTimestamp(mysqlUtcStr);
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})\.(\d{6})Z$/.exec(iso);
  if (!match) {
    throw new RangeError('Invalid MySQL UTC timestamp');
  }
  return BigInt(Date.parse(`${match[1]}Z`)) * 1000n + BigInt(match[2]);
}

function addMsToMysqlUtc(mysqlUtcStr, deltaMs) {
  const micros = mysqlUtcToEpochMicros(mysqlUtcStr) + BigInt(Math.trunc(deltaMs)) * 1000n;
  const ms = Number(micros / 1000n);
  const subMs = Number(micros % 1000n);
  const d = new Date(ms);
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  const frac = `${pad(d.getUTCMilliseconds(), 3)}${pad(subMs, 3)}`;
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}.${frac}`;
}

function addSecondsToMysqlUtc(mysqlUtcStr, seconds) {
  return addMsToMysqlUtc(mysqlUtcStr, seconds * 1000);
}

module.exports = {
  parseIsoTimestampToMysqlUtc,
  parseProviderTimestampToMysqlUtc,
  formatMysqlUtcToMidtransWib,
  mysqlUtcToEpochMicros,
  addMsToMysqlUtc,
  addSecondsToMysqlUtc
};
