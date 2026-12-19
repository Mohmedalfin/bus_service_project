const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { loadConfig, SERVICE_NAME, DEFAULT_PORT } = require('../src/config/env');
const { createApp } = require('../src/app');

test(`${SERVICE_NAME} scaffold exposes health endpoints and rejects unimplemented routes`, async () => {
  const config = loadConfig({
    loadEnvFile: false,
    env: { NODE_ENV: 'test', LOG_LEVEL: 'silent' }
  });
  assert.equal(config.port, DEFAULT_PORT);

  const app = createApp({ config });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const liveRes = await fetch(`${baseUrl}/health/live`);
    assert.equal(liveRes.status, 200);
    assert.deepEqual(await liveRes.json(), { status: 'UP' });

    const readyRes = await fetch(`${baseUrl}/health/ready`);
    assert.equal(readyRes.status, 503);
    assert.deepEqual(await readyRes.json(), { status: 'NOT_READY' });

    const apiRes = await fetch(`${baseUrl}/api/v1/unimplemented`);
    assert.equal(apiRes.status, 404);
    const apiBody = await apiRes.json();
    assert.equal(apiBody.error.code, 'NOT_FOUND');

    const internalRes = await fetch(`${baseUrl}/internal/v1/unimplemented`);
    assert.equal(internalRes.status, 404);
    const internalBody = await internalRes.json();
    assert.equal(internalBody.error.code, 'NOT_FOUND');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
