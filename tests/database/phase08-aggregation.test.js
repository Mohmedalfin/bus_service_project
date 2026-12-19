const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

test('Phase 08: eight Gateway reads against real owners/MySQL, role/ownership, issued manifest, metrics, no writes or mutation scopes', () => {
  const env = { ...process.env, TEST_AGGREGATION: '1', RUN_MIDTRANS_SANDBOX: '0' };
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, ['--test', path.join(__dirname, 'phase07-ticket.test.js')], {
    env,
    encoding: 'utf8', timeout: 60000
  });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /AGGREGATION_ASSERTIONS_PASS/);
});
