import { addDays, BOOKING_STATUS_LABEL, isDateKey } from '@travel-booking/ui';

// Periode, hitungan, dan pembagian halaman laporan (PRD-10 §5). Semua tanggal WIB; rentang [from, to).
export const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
export const FIRST_YEAR = 2020;

const two = (n) => String(n).padStart(2, '0');
const short = (month) => MONTHS[month - 1].slice(0, 3);
const split = (key) => key.split('-').map(Number);
const monthStart = (year, month) => (month > 12 ? `${year + 1}-01-01` : `${year}-${two(month)}-01`);
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
const earlier = (a, b) => (a < b ? a : b);

// "1–26 Des 2026", "1 Jan–26 Des 2025", atau "26 Des 2026"; `to` tidak termasuk.
function rangeText(from, to) {
  const [y, m, d] = split(from);
  const [y2, m2, d2] = split(addDays(to, -1));
  if (m === m2) {
    return `${d === d2 ? d : `${d}–${d2}`} ${short(m)} ${y}`;
  }
  return `${d} ${short(m)}–${d2} ${short(m2)} ${y2}`;
}

const lastFullMonth = (today) => addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7);

// Pilihan dari alamat: ?bulan=YYYY-MM atau ?tahun=YYYY. Bawaan: bulan terakhir yang sudah selesai.
export function readSelection(params, today) {
  const year = params.get('tahun');
  if (/^\d{4}$/.test(year || '') && Number(year) >= FIRST_YEAR && year <= today.slice(0, 4)) {
    return { kind: 'tahunan', year: Number(year) };
  }
  const asked = params.get('bulan');
  const valid = isDateKey(`${asked}-01`) && asked <= today.slice(0, 7) && Number(asked.slice(0, 4)) >= FIRST_YEAR;
  const [y, month] = split(valid ? asked : lastFullMonth(today));
  return { kind: 'bulanan', year: y, month };
}

export function toParams({ kind, year, month }) {
  return kind === 'tahunan' ? { tahun: String(year) } : { bulan: `${year}-${two(month)}` };
}

// Memindahkan pilihan ke tahun atau jenis lain tanpa melewati bulan berjalan.
export function moveSelection(selection, changes, today) {
  const next = { month: Number(lastFullMonth(today).slice(5)), ...selection, ...changes };
  const [year, month] = split(today);
  return { ...next, month: next.year === year ? Math.min(next.month, month) : next.month };
}

/** Rentang yang perlu diminta. `parts`: batang grafik (hari atau bulan); `future`: belum berjalan, tidak diminta. */
export function planReport({ kind, year, month }, today) {
  const annual = kind === 'tahunan';
  const from = annual ? `${year}-01-01` : monthStart(year, month);
  const full = annual ? `${year + 1}-01-01` : monthStart(year, month + 1);
  const to = earlier(full, addDays(today, 1));
  const running = to < full;
  // Periode berjalan dibandingkan dengan jumlah hari yang sama, bukan dengan periode penuh (AD-16).
  const prevFrom = annual ? `${year - 1}-01-01` : `${addDays(from, -1).slice(0, 7)}-01`;
  const prevTo = running ? earlier(from, addDays(prevFrom, daysBetween(from, to))) : from;
  const starts = annual ? MONTHS.map((_, i) => monthStart(year, i + 1)) : Array.from({ length: daysBetween(from, full) }, (_, i) => addDays(from, i));
  const parts = starts.map((start, i) => ({
    from: start, to: earlier(starts[i + 1] || full, to), future: start >= to,
    label: annual ? short(i + 1) : String(i + 1), name: annual ? `${MONTHS[i]} ${year}` : rangeText(start, addDays(start, 1))
  }));
  const [prevYear, prevMonth] = split(prevFrom);
  const partial = (a, b, name) => (running ? rangeText(a, b).replace(/ \d{4}$/, '') : name);
  return {
    key: annual ? String(year) : from.slice(0, 7), kind, annual, from, to, running, parts,
    title: annual ? `Tahun ${year}` : `${MONTHS[month - 1]} ${year}`,
    file: `laporan-${kind}-${annual ? year : from.slice(0, 7)}`,
    column: annual ? String(year) : partial(from, to, short(month)),
    previous: {
      from: prevFrom, to: prevTo,
      title: running ? rangeText(prevFrom, prevTo) : annual ? String(prevYear) : `${short(prevMonth)} ${prevYear}`,
      column: annual ? String(prevYear) : partial(prevFrom, prevTo, short(prevMonth))
    }
  };
}

export const COUNTS = ['booking_created', 'booking_confirmed', 'seats_sold', 'tickets_issued', 'checkins'];
const ADDITIVE = [...COUNTS, 'payment_gross_idr', 'payment_cases_new'];
const STATUSES = Object.keys(BOOKING_STATUS_LABEL);

// Hanya metrik yang dapat dijumlahkan antarperiode; jumlah laporan selalu sama dengan jumlah barisnya.
export function sumMetrics(list) {
  const total = Object.fromEntries(ADDITIVE.map((key) => [key, list.reduce((sum, m) => sum + m[key], 0)]));
  return { ...total, breakdown: Object.fromEntries(STATUSES.map((s) => [s, list.reduce((sum, m) => sum + m.booking_status_breakdown[s], 0)])) };
}

const isEmpty = (total) => ADDITIVE.every((key) => total[key] === 0);

// Kinerja per rute atau armada, nilai kursi terbesar dahulu. Nama diambil dari perjalanan terakhir.
export function groupTrips(trips, key, describe) {
  const groups = new Map();
  for (const trip of [...trips].sort((a, b) => a.departure_at.localeCompare(b.departure_at))) {
    const group = groups.get(trip[key]) || { id: trip[key], trips: 0, filled: 0, capacity: 0, value: 0 };
    const filled = trip.capacity - trip.available_seats;
    group.trips += 1;
    group.filled += filled;
    group.capacity += trip.capacity;
    group.value += filled * trip.unit_price;
    groups.set(trip[key], Object.assign(group, describe(trip)));
  }
  return [...groups.values()].sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
}

export const addGroups = (groups) => groups.reduce((sum, g) => ({ trips: sum.trips + g.trips, filled: sum.filled + g.filled, capacity: sum.capacity + g.capacity, value: sum.value + g.value }), { trips: 0, filled: 0, capacity: 0, value: 0 });

const WEEK = 7;

/** `metrics`: jawaban PUB-46 untuk setiap bagian yang sudah berjalan, urut seperti plan.parts. */
export function buildReport(plan, { metrics, previous, trips, routes, madeAt }) {
  const parts = plan.parts.map((part, i) => ({ ...part, total: part.future ? null : sumMetrics([metrics[i]]) }));
  const rows = plan.annual ? parts.map((part) => ({ name: part.name.replace(/ \d{4}$/, ''), total: part.total })) : [];
  for (let i = 0; !plan.annual && i < parts.length; i += WEEK) {
    const week = parts.slice(i, i + WEEK);
    rows.push({ name: rangeText(week[0].from, addDays(week.at(-1).from, 1)).replace(/ \d{4}$/, ''), total: week[0].future ? null : sumMetrics(metrics.slice(i, i + WEEK)) });
  }
  const total = sumMetrics(metrics);
  const before = sumMetrics([previous]);
  const latest = metrics.at(-1);
  const codes = new Map(routes.map((route) => [route.id, route.route_code]));
  return {
    ...plan, parts, rows, total, madeAt,
    before: isEmpty(before) ? null : before, // AD-17: tanpa pembanding, kolom selisih tidak ditampilkan
    empty: isEmpty(total) && trips.length === 0,
    casesOpen: latest.payment_cases_open, timeUnknown: latest.payment_success_time_unknown, // keadaan saat laporan dibuat, bukan per periode
    routes: groupTrips(trips, 'route_id', (t) => ({ name: `${t.origin_city} ke ${t.destination_city}`, code: codes.get(t.route_id) })),
    fleets: groupTrips(trips, 'fleet_id', (t) => ({ name: t.fleet_name, code: t.fleet_code }))
  };
}

const decimal = (value, digits) => value.toLocaleString('id-ID', { maximumFractionDigits: digits });

export function changeText(now, before) {
  if (!before) {
    return '–';
  }
  const change = ((now - before) / before) * 100;
  return `${change > 0 ? '+' : change < 0 ? '−' : ''}${decimal(Math.abs(change), 1)}%`;
}

export function shareText(part, whole) {
  const share = (part / whole) * 100;
  return share > 0 && share < 0.1 ? '<0,1%' : `${decimal(share, 1)}%`;
}

// "350", "200 rb", "12,5 jt", "1,25 M"
export function compact(amount) {
  const [size, unit, digits] = [[1e9, ' M', 2], [1e6, ' jt', 1], [1e3, ' rb', 0]].find(([limit]) => amount >= limit) || [1, '', 0];
  return `${decimal(amount / size, digits)}${unit}`;
}

// Garis bantu grafik: paling banyak empat, pada kelipatan 1, 2, atau 5.
export function axisSteps(top) {
  const power = 10 ** Math.floor(Math.log10(Math.max(top, 1) / 4));
  const step = Math.max(1, [1, 2, 5, 10].map((n) => n * power).find((s) => top / s <= 4));
  return Array.from({ length: Math.max(1, Math.ceil(top / step)) + 1 }, (_, i) => i * step);
}

// Ukuran cetak dalam px pada kertas A4 (styles/report.css): baris tabel, judul + kepala + jumlah, dan isi per halaman.
// PAGE sedikit di bawah ruang sebenarnya (1007) karena teks yang diperkecil di layar sempit tidak persis sebanding.
const ROW = 29;
const TABLE = 100;
const PAGE = 960;
const MIN_ROWS = 3;
export const tailHeight = (statusRows) => 265 + Math.max(statusRows, MIN_ROWS) * ROW;

/** Membagi tabel panjang ke beberapa halaman tanpa memotong baris; `tail` adalah bagian penutup yang utuh. */
export function paginate(tables, tail) {
  const pages = [[]];
  let left = PAGE;
  const turn = () => { pages.push([]); left = PAGE; };
  for (const table of tables) {
    for (let start = 0; start < table.rows.length;) {
      if (left < TABLE + Math.min(table.rows.length - start, MIN_ROWS) * ROW) {
        turn();
      }
      const rows = table.rows.slice(start, start + Math.floor((left - TABLE) / ROW));
      pages.at(-1).push({ ...table, rows, continued: start > 0, last: start + rows.length === table.rows.length });
      left -= TABLE + rows.length * ROW;
      start += rows.length;
    }
  }
  if (left < tail) {
    turn();
  }
  return pages;
}
