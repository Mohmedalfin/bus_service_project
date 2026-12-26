import { addDays, formatDateLong, wibDateKey } from '@travel-booking/ui';

// Jendela check-in (BR-CHK-03). Hanya untuk tampilan; server yang memutuskan.
export const CHECKIN_WINDOW_MS = 60 * 60000;

export const opensAt = (trip) => Date.parse(trip.departure_at) - CHECKIN_WINDOW_MS;

// soon: belum dibuka, open: sedang dibuka, done: sudah berangkat.
export function dutyState(trip, now) {
  if (trip.status !== 'PUBLISHED' || now >= Date.parse(trip.departure_at)) {
    return 'done';
  }
  return now >= opensAt(trip) ? 'open' : 'soon';
}

const dayLabel = (key, today) => (key === today ? 'Hari ini' : key === addDays(today, 1) ? 'Besok' : formatDateLong(key));

// Yang sedang dibuka dipisah ke atas; sisanya per tanggal WIB, dan yang sudah berangkat paling bawah di harinya.
export function groupDuties(trips, now) {
  const today = wibDateKey(new Date(now));
  const open = [];
  const days = new Map();
  for (const trip of trips) {
    const state = dutyState(trip, now);
    if (state === 'open') {
      open.push(trip);
    } else {
      const key = wibDateKey(new Date(trip.departure_at));
      days.set(key, [...(days.get(key) || []), { ...trip, state }]);
    }
  }
  const last = (item) => Number(item.state === 'done');
  return { open, days: [...days].map(([key, items]) => ({ key, label: dayLabel(key, today), items: items.sort((a, b) => last(a) - last(b)) })) };
}
