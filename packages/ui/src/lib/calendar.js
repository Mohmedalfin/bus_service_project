// Perhitungan kalender murni atas kunci tanggal "YYYY-MM-DD" (tanpa zona waktu perangkat).
import { addDays } from './format.js';

const MONTH_NAMES = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
export const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

export const monthOf = (key) => key.slice(0, 7);
export const monthLabel = (month) => `${MONTH_NAMES[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;

export function addMonths(month, n) {
  const d = new Date(`${month}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
}

// Hari yang sama pada bulan lain, dijepit ke akhir bulan (31 Jan + 1 -> 28/29 Feb).
export function shiftMonth(key, n) {
  const month = addMonths(monthOf(key), n);
  const last = addDays(`${addMonths(month, 1)}-01`, -1);
  const same = `${month}-${key.slice(8)}`;
  return same > last ? last : same;
}

// Minggu-minggu satu bulan, Senin lebih dulu; sel di luar bulan = null.
export function monthWeeks(month) {
  const first = `${month}-01`;
  const lead = (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7;
  const cells = Array(lead).fill(null);
  for (let key = first; monthOf(key) === month; key = addDays(key, 1)) {
    cells.push(key);
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}
