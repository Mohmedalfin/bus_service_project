const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const SEARCH_ROOTS = ['packages', 'apps', 'tests'];

function collectTestFiles(dir, results) {
  if (!fs.existsSync(dir)) {
    return;
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'database') {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectTestFiles(fullPath, results);
    } else if (entry.isFile() && entry.name.endsWith('.test.js')) {
      results.push(fullPath);
    }
  }
}

const files = [];
for (const root of SEARCH_ROOTS) {
  collectTestFiles(path.join(ROOT_DIR, root), files);
}
files.sort();

if (files.length === 0) {
  process.stderr.write('No test files found.\n');
  process.exit(1);
}

const result = spawnSync(process.execPath, ['--test', ...files], {
  cwd: ROOT_DIR,
  stdio: 'inherit'
});

process.exit(result.status ?? 1);
