const path = require('node:path');
const { spawn } = require('node:child_process');
const { SERVICE_REGISTRY } = require('../packages/shared-utils');

const ROOT_DIR = path.resolve(__dirname, '..');
const START_TIMEOUT_MS = 10000;
const POLL_INTERVAL_MS = 150;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForLive(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;

  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status === 200) {
        return res;
      }
      lastError = new Error(`Unexpected status ${res.status}`);
    } catch (err) {
      lastError = err;
    }
    await delay(POLL_INTERVAL_MS);
  }

  throw new Error(`Timed out waiting for ${url}: ${lastError ? lastError.message : 'no response'}`);
}

async function stopChild(child) {
  if (!child || child.exitCode !== null) {
    return;
  }
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch (_err) {
        // Process already exited.
      }
      resolve();
    }, 3000);
    timer.unref();

    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });

    try {
      child.kill('SIGTERM');
    } catch (_err) {
      clearTimeout(timer);
      resolve();
    }
  });
}

async function main() {
  const children = [];
  const results = [];

  try {
    for (const svc of SERVICE_REGISTRY) {
      const entryFile = path.join(ROOT_DIR, svc.dir, 'src', 'server.js');
      const child = spawn(process.execPath, [entryFile], {
        cwd: ROOT_DIR,
        env: {
          ...process.env,
          NODE_ENV: 'test',
          HOST: '127.0.0.1',
          PORT: String(svc.port),
          LOG_LEVEL: 'error',
          SHUTDOWN_TIMEOUT_MS: '3000'
        },
        stdio: ['ignore', 'pipe', 'pipe']
      });
      children.push({ svc, child });
    }

    for (const { svc } of children) {
      const baseUrl = `http://127.0.0.1:${svc.port}`;
      const liveRes = await waitForLive(`${baseUrl}/health/live`, START_TIMEOUT_MS);
      const liveBody = await liveRes.json();
      if (liveBody.status !== 'UP') {
        throw new Error(`${svc.id} /health/live returned unexpected body`);
      }

      const readyRes = await fetch(`${baseUrl}/health/ready`);
      const readyBody = await readyRes.json();
      if (readyRes.status !== 503 || readyBody.status !== 'NOT_READY') {
        throw new Error(`${svc.id} /health/ready expected 503 NOT_READY, got ${readyRes.status}`);
      }

      const notFoundRes = await fetch(`${baseUrl}/api/v1/unimplemented`);
      if (notFoundRes.status !== 404) {
        throw new Error(`${svc.id} /api/v1/unimplemented expected 404, got ${notFoundRes.status}`);
      }

      results.push({ id: svc.id, port: svc.port, live: 200, ready: 503, unknown: 404 });
    }

    process.stdout.write(`SMOKE PASS: ${results.length}/${SERVICE_REGISTRY.length} services verified\n`);
    for (const row of results) {
      process.stdout.write(`  - ${row.id} (127.0.0.1:${row.port}): live=${row.live}, ready=${row.ready}, unknown=${row.unknown}\n`);
    }
  } finally {
    await Promise.all(children.map(({ child }) => stopChild(child)));
  }
}

main().catch((err) => {
  process.stderr.write(`SMOKE FAIL: ${err.message}\n`);
  process.exit(1);
});
