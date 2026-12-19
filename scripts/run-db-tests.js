const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const DB_TEST_DIR = path.join(ROOT_DIR, 'tests', 'database');

if (!fs.existsSync(DB_TEST_DIR)) {
  process.stderr.write('No database tests directory found.\n');
  process.exit(1);
}

const files = fs.readdirSync(DB_TEST_DIR)
  .filter((name) => name.endsWith('.test.js'))
  .sort()
  .map((name) => path.join(DB_TEST_DIR, name));

if (files.length === 0) {
  process.stderr.write('No database test files found.\n');
  process.exit(1);
}

// Suites share test schemas and recovery job queues; keep suites isolated in time.
// Concurrency scenarios still run parallel requests/connections inside each suite.
const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...files], {
  cwd: ROOT_DIR,
  env: { ...process.env, NODE_ENV: 'test' },
  stdio: 'inherit'
});

process.exit(result.status ?? 1);
