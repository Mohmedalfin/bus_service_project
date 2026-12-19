const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
// Allowlist of metadata. Anything else is dropped, so bodies, headers, URLs and
// secrets cannot leak by accident (PRD-06 §11).
const ALLOWED_FIELDS = ['request_id', 'correlation_id', 'status', 'duration_ms', 'error_code', 'host', 'port'];
const MAX_STRING = 200;

export function createLogger({ service, level = 'info', stream = process.stdout }) {
  const threshold = LEVELS[level] ?? LEVELS.info;

  function log(lvl, event, fields = {}) {
    if (LEVELS[lvl] < threshold) return;
    const record = { ts: new Date().toISOString(), level: lvl, service, event };
    for (const key of ALLOWED_FIELDS) {
      const value = fields[key];
      if (typeof value === 'number' || typeof value === 'boolean') record[key] = value;
      else if (typeof value === 'string') record[key] = value.slice(0, MAX_STRING);
    }
    stream.write(`${JSON.stringify(record)}\n`);
  }

  return {
    debug: (event, fields) => log('debug', event, fields),
    info: (event, fields) => log('info', event, fields),
    warn: (event, fields) => log('warn', event, fields),
    error: (event, fields) => log('error', event, fields),
  };
}
