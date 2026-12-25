const path = require('node:path');
const { spawn } = require('node:child_process');
const { SERVICE_REGISTRY } = require('../packages/shared-utils');
const { resolveBackendRuntime } = require('./resolve-backend-runtime');

const ROOT_DIR = path.resolve(__dirname, '..');
const children = [];
let stopping = false;

let runtime;
try {
  runtime = resolveBackendRuntime({ rootDir: ROOT_DIR });
} catch (error) {
  process.stderr.write(`Backend startup stopped: ${error.message}\n`);
  process.exit(1);
}
if (runtime !== process.execPath) {
  process.stdout.write('Using the installed project Node runtime from .nvmrc; global Node selection is unchanged.\n');
}

for (const svc of SERVICE_REGISTRY) {
  const entryFile = path.join(ROOT_DIR, svc.dir, 'src', 'server.js');
  const child = spawn(runtime, [entryFile], {
    cwd: path.join(ROOT_DIR, svc.dir),
    env: process.env,
    stdio: 'inherit'
  });
  children.push(child);
  child.once('error', () => failStartup(svc.id));
  child.once('exit', () => {
    if (!stopping) {
      failStartup(svc.id);
    }
  });
}

function shutdownAll(signal) {
  stopping = true;
  for (const child of children) {
    if (child.exitCode === null) {
      try {
        child.kill(signal);
      } catch (_err) {
        // Ignore already-stopped process.
      }
    }
  }
}

function failStartup(serviceId) {
  if (stopping) {
    return;
  }
  process.stderr.write(`Backend stopped: ${serviceId} exited unexpectedly. Check the service startup error above.\n`);
  process.exitCode = 1;
  shutdownAll('SIGTERM');
}

process.once('SIGINT', () => shutdownAll('SIGINT'));
process.once('SIGTERM', () => shutdownAll('SIGTERM'));
