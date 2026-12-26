const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function resolveBackendRuntime({ rootDir, currentExecutable = process.execPath, platform = process.platform,
  nvmHome = process.env.NVM_HOME, exists = fs.existsSync, probe } = {}) {
  const recommended = fs.readFileSync(path.join(rootDir, '.nvmrc'), 'utf8').trim();
  const canLoadArgon2 = probe || ((executable) => spawnSync(executable, ['-e', "require('argon2')"], {
    cwd: rootDir, stdio: 'ignore', timeout: 10000
  }).status === 0);

  // Probe in a child: a failing native addon can terminate Node without throwing.
  if (canLoadArgon2(currentExecutable)) {
    return currentExecutable;
  }
  if (platform === 'win32' && nvmHome && /^\d+\.\d+\.\d+$/.test(recommended)) {
    const installed = path.join(nvmHome, `v${recommended}`, 'node.exe');
    if (exists(installed) && canLoadArgon2(installed)) {
      return installed;
    }
  }
  throw new Error(`Argon2 could not load. Install/use Node ${recommended} from .nvmrc, run npm ci, then npm run start:all.`);
}

module.exports = { resolveBackendRuntime };
