'use strict';
// INTG-09 / NFR-06 proposed target (NOT an SLA): p95 <= 1000 ms for public search/detail through the
// Gateway, 20 concurrent clients, 100 seeded published schedules, Midtrans excluded.
// Opt-in: `npm run test:perf`. Prints one JSON report (no secrets). Exit 1 only on errors, not on target miss.
const crypto = require('node:crypto');
const os = require('node:os');
const { startStack } = require('../helpers/stack');
const { api, seedStaff, login } = require('../helpers/fixtures');

const AGG = 'http://127.0.0.1:3008'; // Aggregation boundary: Gateway search is rate-limited to 60/min/IP by design
const SCHEDULES = Number(process.env.PERF_SCHEDULES || 100);
const CONCURRENCY = Number(process.env.PERF_CONCURRENCY || 20);
const WARMUP = 30; // WARMUP+SAMPLES must stay < 240: Aggregation->owner calls hit INTERNAL_RATE_LIMIT (240/min); error_rate is reported, never hidden
const must = (r, what) => { if (![200, 201].includes(r.status)) {throw new Error(`${what} failed: ${r.status} ${r.json && r.json.error && r.json.error.code}`);} return r; };
// Pace seeding below the owners' INTERNAL_RATE_LIMIT (240/min): each admin call costs ~2 User identity lookups (observed: faster pacing yields Transport 503 UPSTREAM_UNAVAILABLE).
const seed = async (...a) => { await new Promise((r) => setTimeout(r, 800)); return must(await api(...a), a[1]); };
const SAMPLES = Number(process.env.PERF_SAMPLES || 150);
const pct = (a, p) => a[Math.min(a.length - 1, Math.ceil((p / 100) * a.length) - 1)];

async function measure(label, makePath) {
  const times = []; let errors = 0; let next = 0;
  const total = WARMUP + SAMPLES;
  const started = process.hrtime.bigint();
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (next < total) {
      const i = next++;
      const t0 = process.hrtime.bigint();
      const r = await api('GET', makePath(i), { base: AGG });
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      if (i >= WARMUP) { if (r.status !== 200) {errors += 1;} else {times.push(ms);} }
    }
  }));
  const elapsed = Number(process.hrtime.bigint() - started) / 1e9;
  times.sort((a, b) => a - b);
  return { endpoint: label, samples: SAMPLES, errors, error_rate: errors / SAMPLES, p50_ms: +pct(times, 50).toFixed(1), p95_ms: +pct(times, 95).toFixed(1), p99_ms: +pct(times, 99).toFixed(1), throughput_rps: +((WARMUP + SAMPLES) / elapsed).toFixed(1) };
}

(async () => {
  const stack = await startStack();
  try {
    const ns = crypto.randomBytes(3).toString('hex');
    // admin_mutation is limited to 30/min per actor by design; spread seeding over several admins instead of weakening it.
    const ADMINS = Math.ceil((SCHEDULES * 3) / 25) + 1;
    const tokens = [];
    for (let a = 0; a < ADMINS; a += 1) {
      if (a > 0 && a % 8 === 0) {await new Promise((r) => setTimeout(r, 62000));} // login limit: 10/min per IP
      tokens.push((await login((await seedStaff(ns, 'ADMIN', `perfadmin${a}`)).email)).token);
    }
    const tokenFor = (n) => tokens[n % tokens.length];
    const token = tokens[0];
    const origin = `PerfA${ns}`; const dest = `PerfB${ns}`;
    const route = (await seed('POST', '/api/v1/admin/routes', { token, key: crypto.randomUUID(), body: { route_code: `PR${ns}`, origin_city: origin, destination_city: dest, boarding_point: 'A', dropping_point: 'B' } })).json.data.id;
    const ids = [];
    const base = new Date(Date.now() + 5 * 86400e3); base.setUTCHours(0, 0, 0, 0);
    for (let i = 0; i < SCHEDULES; i += 1) {
      const fleet = (await seed('POST', '/api/v1/admin/fleets', { token: tokenFor(i), key: crypto.randomUUID(), body: { fleet_code: `PF${ns}${i}`, name: `Perf ${i}`, vehicle_type: 'BUS', capacity: 4, seats: ['1A', '1B', '2A', '2B'].map((l, n) => ({ seat_label: l, sort_order: n + 1 })) } })).json.data.id;
      const dep = new Date(base.getTime() + (i % 20) * 3600e3 + Math.floor(i / 20) * 0); // all on one UTC day
      const sc = await seed('POST', '/api/v1/admin/schedules', { token: tokenFor(i + 1), key: crypto.randomUUID(), body: { route_id: route, fleet_id: fleet, departure_at: dep.toISOString().replace('.000Z', 'Z'), arrival_at: new Date(dep.getTime() + 3600e3).toISOString().replace('.000Z', 'Z'), unit_price: 150000 } });
      const id = sc.json.data.schedule_id;
      await seed('POST', `/api/v1/admin/schedules/${id}/publish`, { token: tokenFor(i + 2), key: crypto.randomUUID(), body: {} });
      ids.push(id);
    }
    const day = base.toISOString().slice(0, 10);
    const wait = () => new Promise((r) => setTimeout(r, 62000)); // let the per-minute internal limiter window reset
    const results = [
      await measure('GET /api/v1/trips (search)', () => `/api/v1/trips?origin_city=${origin}&destination_city=${dest}&date=${day}&page=1&limit=20`),
      await wait(),
      await measure('GET /api/v1/trips/:id (detail)', (i) => `/api/v1/trips/${ids[i % ids.length]}`),
      await wait(),
      await measure('GET /api/v1/trips/:id/seats', (i) => `/api/v1/trips/${ids[i % ids.length]}/seats`)
    ].filter((x) => x && x.endpoint);
    const report = { run_at: new Date().toISOString(), node: process.version, cpu: os.cpus()[0].model, cpus: os.cpus().length, mem_gb: +(os.totalmem() / 2 ** 30).toFixed(1), mysql: 'local 8.0 (same host)', schedules: SCHEDULES, concurrency: CONCURRENCY, warmup: WARMUP, results, target_p95_ms: 1000, target_met: results.every((r) => r.p95_ms <= 1000 && r.errors === 0) };
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    process.exitCode = results.some((r) => r.errors > 0) ? 1 : 0;
  } finally {
    await stack.stopAll();
  }
})().catch((e) => { process.stderr.write(`${e.message}\n`); process.exitCode = 1; });
