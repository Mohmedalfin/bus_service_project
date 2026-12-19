const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const {
  ConfigError,
  loadAppConfig,
  createLogger,
  createBaseApp,
  startServiceServer
} = require('../src');

test('loadAppConfig parses valid isolated config and returns frozen object', () => {
  const cfg = loadAppConfig({
    serviceName: 'test-service',
    defaultPort: 3001,
    loadEnvFile: false,
    env: {
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: '3099',
      LOG_LEVEL: 'silent',
      SHUTDOWN_TIMEOUT_MS: '5000'
    }
  });

  assert.equal(cfg.serviceName, 'test-service');
  assert.equal(cfg.nodeEnv, 'test');
  assert.equal(cfg.host, '127.0.0.1');
  assert.equal(cfg.port, 3099);
  assert.equal(cfg.logLevel, 'silent');
  assert.equal(cfg.shutdownTimeoutMs, 5000);
  assert.equal(Object.isFrozen(cfg), true);
});

test('loadAppConfig rejects invalid numeric, host, and enum values without leaking value', () => {
  const secretMarker = 'SUPER_SECRET_INVALID_999';

  assert.throws(
    () => loadAppConfig({ serviceName: 's', defaultPort: 3000, loadEnvFile: false, env: { PORT: '3000abc' } }),
    (err) => err instanceof ConfigError && err.variableName === 'PORT' && !err.message.includes('3000abc')
  );

  assert.throws(
    () => loadAppConfig({ serviceName: 's', defaultPort: 3000, loadEnvFile: false, env: { PORT: '-1' } }),
    (err) => err instanceof ConfigError && err.variableName === 'PORT'
  );

  assert.throws(
    () => loadAppConfig({ serviceName: 's', defaultPort: 3000, loadEnvFile: false, env: { PORT: '70000' } }),
    (err) => err instanceof ConfigError && err.variableName === 'PORT'
  );

  assert.throws(
    () => loadAppConfig({ serviceName: 's', defaultPort: 3000, loadEnvFile: false, env: { NODE_ENV: secretMarker } }),
    (err) => err instanceof ConfigError && err.variableName === 'NODE_ENV' && !err.message.includes(secretMarker)
  );

  assert.throws(
    () => loadAppConfig({ serviceName: 's', defaultPort: 3000, loadEnvFile: false, env: { HOST: '0.0.0.0' } }),
    (err) => err instanceof ConfigError && err.variableName === 'HOST'
  );
});

test('loadAppConfig resolves .env relative to appDir independent of process CWD', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-env-test-'));
  try {
    fs.writeFileSync(path.join(tmpDir, '.env'), 'PORT=3111\nLOG_LEVEL=warn\n', 'utf8');
    const cfg = loadAppConfig({
      serviceName: 'cwd-test',
      appDir: tmpDir,
      defaultPort: 3001,
      env: {}
    });
    assert.equal(cfg.port, 3111);
    assert.equal(cfg.logLevel, 'warn');

    const overridden = loadAppConfig({
      serviceName: 'cwd-test',
      appDir: tmpDir,
      defaultPort: 3001,
      env: { PORT: '3112' }
    });
    assert.equal(overridden.port, 3112);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('logger enforces strict allowlist, strips control chars, and redacts sensitive markers', () => {
  const entries = [];
  const logger = createLogger({
    serviceName: 'log-test',
    level: 'info',
    sink: (entry) => entries.push(entry)
  });

  logger.info({
    event: 'test_event\ninjected',
    request_id: 'req-1',
    reason: 'Bearer secret.jwt.token',
    password: 'plaintext-password-must-not-appear',
    authorization: 'Bearer another-secret'
  });

  assert.equal(entries.length, 1);
  const serialized = JSON.stringify(entries[0]);
  assert.equal(entries[0].event, 'test_event injected');
  assert.equal(entries[0].reason, '[REDACTED]');
  assert.equal(serialized.includes('plaintext-password'), false);
  assert.equal(serialized.includes('secret.jwt.token'), false);
  assert.equal(serialized.includes('another-secret'), false);
});

test('createBaseApp serves health, sanitizes 404/500, and validates request metadata', async () => {
  const config = loadAppConfig({
    serviceName: 'http-test',
    defaultPort: 3000,
    loadEnvFile: false,
    env: { NODE_ENV: 'test', LOG_LEVEL: 'silent' }
  });
  const logger = createLogger({ serviceName: config.serviceName, level: 'silent' });
  const app = createBaseApp({
    config,
    logger,
    isReady: () => false,
    mountRoutes: (routerApp) => {
      routerApp.get('/test-boom', () => {
        throw new Error('SENSITIVE_DB_CONNECTION_STRING');
      });
    }
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const liveRes = await fetch(`${baseUrl}/health/live`);
    assert.equal(liveRes.status, 200);
    assert.equal(liveRes.headers.get('x-powered-by'), null);
    assert.deepEqual(await liveRes.json(), { status: 'UP' });

    const readyRes = await fetch(`${baseUrl}/health/ready`);
    assert.equal(readyRes.status, 503);
    assert.deepEqual(await readyRes.json(), { status: 'NOT_READY' });

    const notFoundRes = await fetch(`${baseUrl}/api/v1/bookings`, {
      headers: { 'x-correlation-id': 'valid-corr-123' }
    });
    assert.equal(notFoundRes.status, 404);
    assert.equal(notFoundRes.headers.get('x-correlation-id'), 'valid-corr-123');
    assert.ok(notFoundRes.headers.get('x-request-id'));
    const nfBody = await notFoundRes.json();
    assert.equal(nfBody.error.code, 'NOT_FOUND');
    assert.equal(nfBody.meta.correlation_id, 'valid-corr-123');

    const badCorrRes = await fetch(`${baseUrl}/internal/v1/secret`, {
      headers: { 'x-correlation-id': 'invalid header value!@#' }
    });
    assert.equal(badCorrRes.status, 404);
    assert.notEqual(badCorrRes.headers.get('x-correlation-id'), 'invalid header value!@#');

    const boomRes = await fetch(`${baseUrl}/test-boom`);
    assert.equal(boomRes.status, 500);
    const boomText = await boomRes.text();
    assert.equal(boomText.includes('SENSITIVE_DB_CONNECTION_STRING'), false);
    const boomBody = JSON.parse(boomText);
    assert.equal(boomBody.error.code, 'INTERNAL_ERROR');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('startServiceServer rejects when target port is already occupied', async () => {
  const blocker = http.createServer((_req, res) => res.end('ok'));
  await new Promise((resolve) => blocker.listen(0, '127.0.0.1', resolve));
  const occupiedPort = blocker.address().port;

  try {
    const config = loadAppConfig({
      serviceName: 'occupied-test',
      defaultPort: occupiedPort,
      loadEnvFile: false,
      env: { NODE_ENV: 'test', PORT: String(occupiedPort), LOG_LEVEL: 'silent' }
    });
    const logger = createLogger({ serviceName: config.serviceName, level: 'silent' });
    const app = createBaseApp({ config, logger });

    await assert.rejects(
      () => startServiceServer({ app, config, logger, installSignalHandlers: false }),
      (err) => err && err.code === 'EADDRINUSE'
    );
  } finally {
    await new Promise((resolve) => blocker.close(resolve));
  }
});
