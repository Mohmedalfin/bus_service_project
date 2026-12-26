const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { resolveBackendRuntime } = require('../scripts/resolve-backend-runtime');

const rootDir = path.resolve(__dirname, '..');
const recommended = fs.readFileSync(path.join(rootDir, '.nvmrc'), 'utf8').trim();

test('Backend launcher keeps a working current runtime', () => {
  assert.equal(resolveBackendRuntime({ rootDir, currentExecutable: 'working-node', probe: () => true }), 'working-node');
});

test('Backend launcher falls back to installed pinned Node when the current native addon crashes', () => {
  const installed = path.join('nvm-fixture', `v${recommended}`, 'node.exe');
  const probes = [];
  const resolved = resolveBackendRuntime({ rootDir, platform: 'win32', currentExecutable: 'node20', nvmHome: 'nvm-fixture',
    exists: (file) => file === installed,
    probe: (file) => { probes.push(file); return file === installed; } });
  assert.equal(resolved, installed);
  assert.deepEqual(probes, ['node20', installed]);
});

test('Backend launcher stops if no installed runtime can load Argon2', () => {
  assert.throws(() => resolveBackendRuntime({ rootDir, platform: 'win32', currentExecutable: 'broken-node',
    nvmHome: 'nvm-fixture', exists: () => true, probe: () => false }), /Argon2 could not load/);
  assert.throws(() => resolveBackendRuntime({ rootDir, platform: 'win32', currentExecutable: 'broken-node',
    nvmHome: 'nvm-fixture', exists: () => false, probe: () => false }), /Argon2 could not load/);
});
