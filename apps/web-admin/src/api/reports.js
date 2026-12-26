import { ApiError, apiRequest } from '@travel-booking/ui';
import { dayStart } from '../lib/schedule.js';
import { buildReport } from '../lib/report.js';
import { listRoutes } from './masters.js';
import { listAll } from './resource.js';
import { listSchedules } from './schedules.js';

// PUB-46. from/to tanggal WIB [from, to).
export async function getDashboard({ from, to }, { token, signal }) {
  const { data, meta } = await apiRequest({ path: '/admin/dashboard', query: { from, to }, token, signal });
  return { ...data, sources: meta.sources };
}

const PARALLEL = 4;

// Paling banyak `PARALLEL` permintaan sekaligus; kegagalan pertama menghentikan sisanya.
async function runAll(tasks) {
  const results = [];
  let next = 0;
  let stopped = false;
  async function worker() {
    while (next < tasks.length && !stopped) {
      const index = next;
      next += 1;
      try {
        results[index] = await tasks[index]();
      } catch (error) {
        stopped = true;
        throw error;
      }
    }
  }
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  return results;
}

// AD-15: laporan tidak boleh berisi angka yang kurang.
async function completeMetrics(range, options) {
  const { metrics, partial } = await getDashboard(range, options);
  if (partial) {
    throw new ApiError({ status: 503, code: 'REPORT_INCOMPLETE' });
  }
  return metrics;
}

// Perjalanan yang sudah berangkat. DEPARTED diminta dahulu supaya jadwal yang selesai di antara dua permintaan tidak luput.
async function departedTrips({ from, to }, options) {
  const range = { from: new Date(dayStart(from)).toISOString(), to: new Date(dayStart(to)).toISOString() };
  const trips = new Map();
  for (const status of ['DEPARTED', 'COMPLETED']) {
    for (const trip of await listAll(listSchedules, { ...options, ...range, status })) {
      trips.set(trip.schedule_id, trip);
    }
  }
  return [...trips.values()];
}

// Laporan periode yang sudah berakhir, selama sesi ini saja (AD-21). Laporan disimpan utuh bersama waktu pembuatannya.
let saved = { token: null, reports: new Map() };

export const forgetReport = (key) => saved.reports.delete(key);

export async function loadReport(plan, { token, signal }) {
  if (saved.token !== token) {
    saved = { token, reports: new Map() };
  }
  const { reports } = saved;
  if (reports.has(plan.key)) {
    return reports.get(plan.key);
  }
  const madeAt = Date.now();
  const options = { token, signal };
  const [previous, trips, routes, ...metrics] = await runAll([
    () => completeMetrics(plan.previous, options),
    () => departedTrips(plan, options),
    () => listAll(listRoutes, options), // hanya untuk kode rute; jadwal menyimpan nama kotanya sendiri
    ...plan.parts.filter((part) => !part.future).map((part) => () => completeMetrics(part, options))
  ]);
  const report = buildReport(plan, { metrics, previous, trips, routes, madeAt });
  if (!plan.running) {
    reports.set(plan.key, report);
  }
  return report;
}
