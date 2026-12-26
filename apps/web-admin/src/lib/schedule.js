import { addDays, cityCode, dayDifference, formatDateLong, formatTime, wibDateKey } from '@travel-booking/ui';

// Hitungan papan dan pemeriksaan bantu form jadwal. Server tetap penentu (AD-01).
export const DAY_MS = 86400000;
export const BOOKING_CUTOFF_MS = 15 * 60000; // syarat terbit di Transport Service (BOOKING_CUTOFF_SECONDS)

// Isian form memakai waktu WIB "YYYY-MM-DDTHH:mm"; API memakai instan UTC.
export const toIso = (local) => new Date(`${local}:00+07:00`).toISOString();
export const toLocal = (iso) => `${wibDateKey(new Date(iso))}T${formatTime(iso)}`;
export const dayStart = (key) => Date.parse(`${key}T00:00:00+07:00`);

// "Sab, 26 Des" untuk tempat sempit; tahun hanya disebut di label rentang.
export const shortDate = (key) => formatDateLong(key).slice(0, -5);
export const shortDateOf = (iso) => shortDate(wibDateKey(new Date(iso)));

export const filled = (schedule) => schedule.capacity - schedule.available_seats; // termasuk kursi yang ditahan (AD-08)

export function nextDayMark(schedule) {
  const days = dayDifference(schedule.departure_at, schedule.arrival_at);
  return days > 0 ? ` +${days} hari` : '';
}

// Letak batang perjalanan pada rentang [from, to) dalam persen; null bila tidak terlihat. cut*: terpotong tepi papan.
export function barPosition({ departure_at, arrival_at }, from, to) {
  const start = Date.parse(departure_at);
  const end = Date.parse(arrival_at);
  if (end <= from || start >= to || end <= start) {
    return null;
  }
  const at = (ms) => ((ms - from) / (to - from)) * 100;
  const left = at(Math.max(start, from));
  return { left, width: at(Math.min(end, to)) - left, cutLeft: start < from, cutRight: end > to };
}

export const barLabel = ({ origin_city, destination_city }) => `${cityCode(origin_city)} → ${cityCode(destination_city)}`;

export function seatText(schedule) {
  if (schedule.status === 'DRAFT') {
    return 'Draf';
  }
  return schedule.available_seats === 0 ? 'Penuh' : `${filled(schedule)}/${schedule.capacity}`;
}

// Selang [berangkat, tiba): tiba pukul 14.00 tidak bentrok dengan berangkat pukul 14.00.
export function findClash(trips, { id, departure_at, arrival_at }) {
  const start = Date.parse(departure_at);
  const end = Date.parse(arrival_at);
  return trips.find((t) => t.schedule_id !== id && t.status !== 'CANCELLED' && start < Date.parse(t.arrival_at) && Date.parse(t.departure_at) < end) || null;
}

// Kota tempat armada terakhir tiba sebelum berangkat; null bila tidak ada perjalanan sebelumnya pada data yang dimuat.
export function lastCity(trips, { id, departure_at }) {
  const start = Date.parse(departure_at);
  const before = trips.filter((t) => t.schedule_id !== id && t.status !== 'CANCELLED' && Date.parse(t.arrival_at) <= start);
  return before.sort((a, b) => Date.parse(b.arrival_at) - Date.parse(a.arrival_at))[0]?.destination_city || null;
}

// Armada aktif, ditambah armada nonaktif yang masih punya perjalanan pada rentang ini supaya jadwalnya tidak hilang dari papan.
export function buildLanes(fleets, schedules) {
  const lanes = fleets.filter((f) => f.status === 'ACTIVE').map((f) => ({ id: f.id, name: f.name, code: f.fleet_code }));
  const known = new Set(lanes.map((lane) => lane.id));
  for (const s of schedules) {
    if (!known.has(s.fleet_id)) {
      known.add(s.fleet_id);
      lanes.push({ id: s.fleet_id, name: s.fleet_name, code: `${s.fleet_code}, nonaktif` });
    }
  }
  return lanes.map((lane) => ({ ...lane, trips: schedules.filter((s) => s.fleet_id === lane.id) }));
}

const STEP_MINUTES = 15;
const HOURS = Array.from({ length: (24 * 60) / STEP_MINUTES }, (_, i) => `${String(Math.floor((i * STEP_MINUTES) / 60)).padStart(2, '0')}:${String((i * STEP_MINUTES) % 60).padStart(2, '0')}`);
// Jam per 15 menit. Jam lain yang sudah tersimpan tetap ikut supaya draf tidak berubah hanya karena dibuka.
export const timeOptions = (current) => (HOURS.includes(current) ? HOURS : [...HOURS, current].sort()).map((t) => ({ value: t, label: `${t} WIB` }));

// Menggeser waktu lokal sebanyak selisih dua waktu lokal lain, sehingga lama perjalanan tetap saat waktu berangkat diubah.
export const shiftLocal = (local, before, after) => toLocal(new Date(Date.parse(toIso(local)) + Date.parse(toIso(after)) - Date.parse(toIso(before))).toISOString());

export const rangeLabel = (from, days) => `${shortDate(from)} sampai ${formatDateLong(addDays(from, days - 1))}`;
