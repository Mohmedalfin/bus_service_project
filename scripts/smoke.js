// Starts all 9 scaffolds on registry ports, checks health, always stops them.
import { spawn } from 'node:child_process';
import { SERVICES } from '@bus/common';

const children = [];
const env = { ...process.env, NODE_ENV: 'test', HOST: '127.0.0.1', LOG_LEVEL: 'error' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitUp(port) {
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`http://127.0.0.1:${port}/health/live`)).status === 200) return true; } catch { /* retry */ }
    await sleep(100);
  }
  return false;
}

let failed = false;
try {
  for (const s of SERVICES) {
    children.push(spawn('node', ['src/server.js'], { cwd: `apps/${s.id}`, env: { ...env, PORT: String(s.port) }, stdio: 'ignore' }));
  }
  for (const s of SERVICES) {
    const up = await waitUp(s.port);
    const ready = up ? (await fetch(`http://127.0.0.1:${s.port}/health/ready`)).status : null;
    const pass = up && ready === 503;
    if (!pass) failed = true;
    console.log(`${pass ? 'PASS' : 'FAIL'} ${s.id}:${s.port} live=${up} ready=${ready}`);
  }
} finally {
  for (const c of children) c.kill('SIGTERM');
  await sleep(300);
}
process.exit(failed ? 1 : 0);
