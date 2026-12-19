const LEVEL_PRIORITY = Object.freeze({
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100
});

const ALLOWED_FIELDS = Object.freeze([
  'event',
  'request_id',
  'correlation_id',
  'method',
  'path',
  'status_code',
  'duration_ms',
  'error_code',
  'host',
  'port',
  'signal',
  'reason'
]);

const SENSITIVE_VALUE_PATTERNS = [
  /bearer\s+[a-z0-9._-]+/i,
  /-----begin\s+[a-z\s]*key-----/i,
  /sb-mid-server-[a-z0-9_-]+/i
];

function stripControlChars(input) {
  let out = '';
  for (let i = 0; i < input.length && out.length < 256; i += 1) {
    const code = input.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      out += ' ';
    } else {
      out += input[i];
    }
  }
  return out;
}

function sanitizeString(value) {
  const cleaned = stripControlChars(String(value));

  for (const pattern of SENSITIVE_VALUE_PATTERNS) {
    if (pattern.test(cleaned)) {
      return '[REDACTED]';
    }
  }
  return cleaned;
}

function createLogger({ serviceName, level = 'info', sink }) {
  const minPriority = LEVEL_PRIORITY[level] ?? LEVEL_PRIORITY.info;
  const writeLine = sink || ((entry, lvl) => {
    const line = `${JSON.stringify(entry)}\n`;
    if (lvl === 'error' || lvl === 'warn') {
      process.stderr.write(line);
    } else {
      process.stdout.write(line);
    }
  });

  function log(lvl, fields = {}) {
    const priority = LEVEL_PRIORITY[lvl] ?? LEVEL_PRIORITY.info;
    if (priority < minPriority) {
      return;
    }

    const entry = {
      timestamp: new Date().toISOString(),
      service: sanitizeString(serviceName),
      level: lvl
    };

    for (const key of ALLOWED_FIELDS) {
      if (fields[key] === undefined || fields[key] === null) {
        continue;
      }
      const val = fields[key];
      if (typeof val === 'number' || typeof val === 'boolean') {
        entry[key] = val;
      } else {
        entry[key] = sanitizeString(val);
      }
    }

    writeLine(entry, lvl);
  }

  return Object.freeze({
    debug: (fields) => log('debug', fields),
    info: (fields) => log('info', fields),
    warn: (fields) => log('warn', fields),
    error: (fields) => log('error', fields)
  });
}

module.exports = {
  createLogger,
  ALLOWED_FIELDS,
  LEVEL_PRIORITY
};
