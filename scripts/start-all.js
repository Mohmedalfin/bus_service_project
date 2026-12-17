const path = require('node:path');
const { spawn } = require('node:child_process');
const { SERVICE_REGISTRY } = require('../packages/shared-utils');

const ROOT_DIR = path.resolve(__dirname, '..');
const children = [];

for (const svc of SERVICE_REGISTRY) {
  const entryFile = path.join(ROOT_DIR, svc.dir, 'src', 'server.js');
  const child = spawn(process.execPath, [entryFile], {
    cwd: path.join(ROOT_DIR, svc.dir),
    env: process.env,
    stdio: 'inherit'
  });
  children.push(child);
}

function shutdownAll(signal) {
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

process.once('SIGINT', () => shutdownAll('SIGINT'));
process.once('SIGTERM', () => shutdownAll('SIGTERM'));
