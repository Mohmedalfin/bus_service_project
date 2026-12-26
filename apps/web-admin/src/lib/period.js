import { addDays, isDateKey } from '@travel-booking/ui';
import { dayStart } from './schedule.js';

// Saringan tanggal di alamat: ?periode=hari | 7 | 30 | semua | YYYY-MM-DD (satu tanggal).
export const PERIODS = [
  { value: 'hari', label: 'Hari ini' },
  { value: '7', label: '7 hari terakhir' },
  { value: '30', label: '30 hari terakhir' },
  { value: 'semua', label: 'Semua tanggal' }
];

export const readPeriod = (raw, fallback) => (isDateKey(raw) || PERIODS.some((p) => p.value === raw) ? raw : fallback);

// Tanggal WIB [from, to) untuk API; kosong berarti tanpa batas tanggal.
export function periodDates(period, today) {
  if (period === 'semua') {
    return {};
  }
  if (isDateKey(period)) {
    return { from: period, to: addDays(period, 1) };
  }
  return { from: addDays(today, period === 'hari' ? 0 : 1 - Number(period)), to: addDays(today, 1) };
}

// Payment Service meminta instan UTC, bukan tanggal WIB seperti Aggregation.
export const toInstants = (dates) => Object.fromEntries(Object.entries(dates).map(([key, value]) => [key, new Date(dayStart(value)).toISOString()]));
