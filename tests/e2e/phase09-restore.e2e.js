'use strict';
// E2E-09: migration replay + backup/restore rehearsal into an ISOLATED throw-away schema.
// Guards: source must end with `_db_test`; target must start with `restore_check_`; the dev
// and test schemas are never written. Needs provisioner credentials (DB_PROVISION_USER/PASSWORD).
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const mysql = require('mysql2/promise');

const OWNERS = ['user', 'transport', 'booking', 'payment', 'ticket'];
const HOST = '127.0.0.1';
const PORT = Number(process.env.DB_PORT || 3306);
const USER = process.env.DB_PROVISION_USER || 'root';
const PASS = process.env.DB_PROVISION_PASSWORD || '';
const run = crypto.randomBytes(3).toString('hex');
const targets = [];
let conn;

function guard(source, target) {
  assert.match(source, /^[a-z]+_db_test$/, 'source must be an isolated *_db_test schema');
  assert.match(target, /^restore_check_[a-z]+_[0-9a-f]{6}$/, 'target must be a restore_check_ schema');
}
const cli = (bin, args, input) => spawnSync(bin, ['-h', HOST, '-P', String(PORT), '-u', USER, ...(PASS ? [`-p${PASS}`] : []), ...args], { input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

describe('E2E-09 migration replay and isolated restore rehearsal', () => {
  before(async () => { conn = await mysql.createConnection({ host: HOST, port: PORT, user: USER, password: PASS }); });
  after(async () => {
    for (const t of targets) { guard('x_db_test', t); await conn.query(`DROP DATABASE IF EXISTS \`${t}\``); }
    await conn.end();
  });

  it('migration replay on *_test is a no-op: ledgers and 32-table inventory unchanged', () => {
    const before = cli('mysql', ['-N', '-e', "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema LIKE '%\\_db\\_test'"]).stdout.trim();
    const r = spawnSync(process.execPath, ['scripts/db/migrate.js', '--env=test'], { encoding: 'utf8', env: { ...process.env } });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    const after = cli('mysql', ['-N', '-e', "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema LIKE '%\\_db\\_test'"]).stdout.trim();
    assert.equal(before, after);
    assert.equal(after, '32');
  });

  for (const owner of OWNERS) {
    it(`${owner}: dump → restore into isolated schema reproduces tables and row counts`, async () => {
      const source = `${owner}_db_test`;
      const target = `restore_check_${owner}_${run}`;
      guard(source, target);
      targets.push(target);
      await conn.query(`CREATE DATABASE \`${target}\` CHARACTER SET utf8mb4`);
      const dump = cli('mysqldump', ['--single-transaction', '--routines', '--no-tablespaces', source]);
      assert.equal(dump.status, 0, dump.stderr);
      assert.ok(!/DROP DATABASE|CREATE DATABASE|USE `/.test(dump.stdout), 'dump must not touch other schemas');
      const restore = cli('mysql', [target], dump.stdout);
      assert.equal(restore.status, 0, restore.stderr);
      const [src] = await conn.query('SELECT table_name AS t FROM information_schema.tables WHERE table_schema = ? ORDER BY 1', [source]);
      const [dst] = await conn.query('SELECT table_name AS t FROM information_schema.tables WHERE table_schema = ? ORDER BY 1', [target]);
      assert.equal(src.length, dst.length);
      assert.deepEqual(dst.map((x) => x.t), src.map((x) => x.t));
      for (const { t } of src) {
        const [[a]] = await conn.query(`SELECT COUNT(*) AS n FROM \`${source}\`.\`${t}\``);
        const [[b]] = await conn.query(`SELECT COUNT(*) AS n FROM \`${target}\`.\`${t}\``);
        assert.equal(Number(b.n), Number(a.n), `${source}.${t} rows`);
      }
    });
  }
});
