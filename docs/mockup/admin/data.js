// Data simulasi. Bentuk field mengikuti respons admin di PRD-05; angka dashboard adalah contoh.
const DAY0 = Date.UTC(2026, 11, 24, 17); // Jumat 25 Des 2026 00:00 WIB
const HOUR = 3600000;
const at = (day, h, m = 0) => DAY0 + day * 24 * HOUR + h * HOUR + m * 60000;
const NOW = at(1, 9, 40);

const labels = (rows, cols) => Array.from({ length: rows }, (_, r) => cols.map((c) => `${r + 1}${c}`)).flat();
const FLEETS = [
  { id: 'f1', fleet_code: 'BUS-001', name: 'Executive 01', vehicle_type: 'BUS', status: 'ACTIVE', seats: labels(8, ['A', 'B', 'C', 'D']) },
  { id: 'f2', fleet_code: 'BUS-002', name: 'Executive 02', vehicle_type: 'BUS', status: 'ACTIVE', seats: labels(8, ['A', 'B', 'C', 'D']) },
  { id: 'f3', fleet_code: 'BUS-003', name: 'Ekonomi 01', vehicle_type: 'BUS', status: 'ACTIVE', seats: labels(10, ['A', 'B', 'C', 'D']) },
  { id: 'f4', fleet_code: 'BUS-004', name: 'Ekonomi 02', vehicle_type: 'BUS', status: 'INACTIVE', seats: labels(10, ['A', 'B', 'C', 'D']) },
  { id: 'f5', fleet_code: 'TRAVEL-001', name: 'HiAce 01', vehicle_type: 'TRAVEL', status: 'ACTIVE', seats: labels(3, ['A', 'B', 'C']) },
  { id: 'f6', fleet_code: 'TRAVEL-002', name: 'HiAce 02', vehicle_type: 'TRAVEL', status: 'ACTIVE', seats: labels(3, ['A', 'B', 'C']) }
];
const ROUTES = [
  { id: 'r1', route_code: 'JKT-SBY', origin_city: 'Jakarta', destination_city: 'Surabaya', boarding_point: 'Terminal Pulo Gebang', dropping_point: 'Terminal Bungurasih', status: 'ACTIVE' },
  { id: 'r2', route_code: 'JKT-SBY-TRV', origin_city: 'Jakarta', destination_city: 'Surabaya', boarding_point: 'Pool Cawang', dropping_point: 'Pool Wonokromo', status: 'ACTIVE' },
  { id: 'r3', route_code: 'MLG-YOG', origin_city: 'Malang', destination_city: 'Yogyakarta', boarding_point: 'Terminal Arjosari', dropping_point: 'Terminal Giwangan', status: 'ACTIVE' },
  { id: 'r4', route_code: 'SBY-JKT', origin_city: 'Surabaya', destination_city: 'Jakarta', boarding_point: 'Terminal Bungurasih', dropping_point: 'Terminal Pulo Gebang', status: 'ACTIVE' },
  { id: 'r5', route_code: 'SBY-JKT-TRV', origin_city: 'Surabaya', destination_city: 'Jakarta', boarding_point: 'Pool Wonokromo', dropping_point: 'Pool Cawang', status: 'ACTIVE' },
  { id: 'r6', route_code: 'SMG-SLO', origin_city: 'Semarang', destination_city: 'Solo', boarding_point: 'Terminal Mangkang', dropping_point: 'Terminal Tirtonadi', status: 'INACTIVE' },
  { id: 'r7', route_code: 'YOG-MLG', origin_city: 'Yogyakarta', destination_city: 'Malang', boarding_point: 'Terminal Giwangan', dropping_point: 'Terminal Arjosari', status: 'ACTIVE' }
];
const sch = (id, fleet_id, route_id, day, h, dur, unit_price, sold, status, operators = []) => ({ id, fleet_id, route_id, departure_at: at(day, h), arrival_at: at(day, h) + dur * HOUR, unit_price, sold, status, operators });
const SCHEDULES = [
  sch('s01', 'f1', 'r4', 0, 17, 12, 350000, 31, 'COMPLETED', ['o1']),
  sch('s02', 'f2', 'r1', 0, 22, 12, 350000, 32, 'DEPARTED', ['o2']),
  sch('s03', 'f3', 'r3', 1, 7, 8, 210000, 36, 'DEPARTED', ['o3']),
  sch('s04', 'f5', 'r5', 1, 13, 11, 420000, 8, 'PUBLISHED', ['o1']),
  sch('s05', 'f1', 'r1', 1, 17, 12, 350000, 27, 'PUBLISHED', ['o2']),
  sch('s06', 'f2', 'r4', 1, 20, 12, 350000, 32, 'PUBLISHED', ['o1', 'o2']),
  sch('s07', 'f6', 'r3', 1, 21, 8, 260000, 0, 'DRAFT'),
  sch('s08', 'f3', 'r7', 2, 7, 8, 210000, 18, 'PUBLISHED', ['o3']),
  sch('s09', 'f5', 'r2', 2, 13, 11, 420000, 0, 'DRAFT'),
  sch('s10', 'f1', 'r4', 2, 19, 12, 350000, 12, 'PUBLISHED'),
  sch('s11', 'f3', 'r3', 3, 7, 8, 210000, 0, 'DRAFT'),
  sch('s12', 'f2', 'r1', 3, 17, 12, 350000, 4, 'PUBLISHED'),
  sch('s13', 'f1', 'r1', 4, 17, 12, 350000, 0, 'DRAFT'),
  sch('s14', 'f6', 'r7', 2, 14, 8, 260000, 0, 'CANCELLED')
];
const OPERATORS = [
  { id: 'o1', full_name: 'Petugas Bungurasih', email: 'petugas.sby@example.test', phone: '+6281200000001', status: 'ACTIVE', created_at: at(-24, 9) },
  { id: 'o2', full_name: 'Petugas Pulo Gebang', email: 'petugas.jkt@example.test', phone: '+6281200000002', status: 'ACTIVE', created_at: at(-20, 10) },
  { id: 'o3', full_name: 'Petugas Arjosari', email: 'petugas.mlg@example.test', phone: null, status: 'ACTIVE', created_at: at(-12, 14) },
  { id: 'o4', full_name: 'Petugas Giwangan', email: 'petugas.yog@example.test', phone: '+6281200000004', status: 'DISABLED', created_at: at(-40, 8) }
];
const bk = (id, sid, seats, status, h, m, extra = {}) => ({ id, schedule_id: sid, seats, status, created_at: at(1, h, m), issuance_status: status === 'CONFIRMED' ? 'ISSUED' : 'NOT_REQUESTED', customer_id: `c1a7${id.slice(0, 4)}-0000-4000-8000-000000000000`, ...extra });
const BOOKINGS = [
  bk('9f3c21a4', 's05', ['4C', '4D'], 'PENDING_PAYMENT', 9, 31),
  bk('b7702e18', 's04', ['3B'], 'CONFIRMED', 9, 12),
  bk('41d8c0f9', 's10', ['1A', '1B', '1C'], 'CONFIRMED', 8, 54),
  bk('e05ab613', 's06', ['8D'], 'PAYMENT_EXCEPTION', 8, 20, { exception_reason: 'LATE_PAYMENT' }),
  bk('77c4d2be', 's08', ['5A', '5B'], 'CONFIRMED', 8, 5),
  bk('2a90ff51', 's05', ['7A'], 'EXPIRED', 7, 48, { close_reason: 'EXPIRY' }),
  bk('c83e1d07', 's12', ['2A', '2B', '2C', '2D'], 'CONFIRMED', 7, 30),
  bk('5be61fa2', 's05', ['6B'], 'CANCELLED', 6, 52, { close_reason: 'CUSTOMER_CANCEL' }),
  bk('d1409c3e', 's06', ['3A', '3B'], 'CONFIRMED', 6, 15)
];
const PAY_OF = { PENDING_PAYMENT: ['PENDING', 'pending'], CONFIRMED: ['SUCCESS', 'settlement'], PAYMENT_EXCEPTION: ['SUCCESS', 'settlement'], EXPIRED: ['EXPIRED', 'expire'], CANCELLED: ['CANCELLED', null] };
const PAYMENTS = BOOKINGS.map((b, i) => { const s = SCHEDULES.find((x) => x.id === b.schedule_id); const [status, provider_status] = PAY_OF[b.status]; const paid = status === 'SUCCESS'; return { id: `pay-${b.id}`, booking_id: b.id, status, provider_status, amount: s.unit_price * b.seats.length, provider_order_id: `TB-${b.id.toUpperCase()}`, provider_transaction_id: provider_status ? `${b.id}-trx-${i}` : null, booking_expires_at: b.created_at + 15 * 60000, created_at: b.created_at + 60000, paid_at: paid ? b.created_at + (b.status === 'PAYMENT_EXCEPTION' ? 19 : 4) * 60000 : null }; });
const CASES = [
  { id: 'case-1', booking_id: 'e05ab613', reason: 'LATE_PAYMENT', status: 'OPEN', amount: 350000, detected_at: at(1, 8, 40) },
  { id: 'case-2', booking_id: '6cc0a9d4', reason: 'PAYMENT_TIME_UNVERIFIED', status: 'NEEDS_REVIEW', amount: 420000, detected_at: at(0, 15, 22) }
];
const METRICS = {
  hari: { schedules_departure: 5, schedules_cancelled: 0, seats_sold: 103, booking_created: 19, booking_confirmed: 13, payment_gross_idr: 7350000, payment_success_time_unknown: 0, payment_cases_open: 2, tickets_issued: 23, checkins: 34, breakdown: { CONFIRMED: 13, PENDING_PAYMENT: 2, EXPIRED: 2, CANCELLED: 1, PAYMENT_EXCEPTION: 1 } },
  minggu: { schedules_departure: 24, schedules_cancelled: 2, seats_sold: 541, booking_created: 312, booking_confirmed: 241, payment_gross_idr: 158760000, payment_success_time_unknown: 1, payment_cases_open: 2, tickets_issued: 498, checkins: 463, breakdown: { CONFIRMED: 241, PENDING_PAYMENT: 2, EXPIRED: 41, CANCELLED: 22, FAILED: 4, PAYMENT_EXCEPTION: 2 } },
  bulan: { schedules_departure: 97, schedules_cancelled: 6, seats_sold: 2148, booking_created: 1236, booking_confirmed: 968, payment_gross_idr: 641320000, payment_success_time_unknown: 1, payment_cases_open: 2, tickets_issued: 2010, checkins: 1884, breakdown: { CONFIRMED: 968, PENDING_PAYMENT: 2, EXPIRED: 168, CANCELLED: 79, FAILED: 15, PAYMENT_EXCEPTION: 4 } }
};

/* ---------- Riwayat harian 2026 untuk laporan ---------- */
// Dibuat deterministik agar jumlah harian, bulanan, tahunan, per rute, dan per armada selalu cocok.
const YEAR_START = Date.UTC(2025, 11, 31, 17); // 1 Jan 2026 00:00 WIB
const TODAY_INDEX = Math.floor((NOW - YEAR_START) / (24 * HOUR));
const SEASON = [0.7, 0.62, 0.72, 0.82, 0.7, 0.8, 0.86, 0.68, 0.64, 0.66, 0.7, 0.84];
const LINES = [['f1', ['r1', 'r4'], 350000, 1.6], ['f2', ['r4', 'r1'], 350000, 1.7], ['f3', ['r3', 'r7'], 210000, 1.3], ['f5', ['r5', 'r2'], 420000, 1.5], ['f6', ['r7', 'r3'], 260000, 2.1]];
const noise = (n) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
const HISTORY = Array.from({ length: TODAY_INDEX + 4 }, (_, d) => {
  const date = new Date(YEAR_START + d * 24 * HOUR + 7 * HOUR); const weekend = [0, 5, 6].includes(date.getUTCDay()) ? 0.1 : 0;
  const trips = LINES.filter((l, i) => noise(d * 7 + i) < 1 / l[3]).map((l, i) => { const capacity = FLEETS.find((f) => f.id === l[0]).seats.length; const filled = Math.min(capacity, Math.round(capacity * (SEASON[date.getUTCMonth()] + weekend + (noise(d * 13 + i) - 0.5) * 0.3))); return { fleet_id: l[0], route_id: l[1][d % 2], capacity, filled, value: filled * l[2] }; });
  return { trips, seats: trips.reduce((t, x) => t + x.filled, 0), value: trips.reduce((t, x) => t + x.value, 0) };
});
// Pesanan dan pembayaran terjadi tiga hari sebelum berangkat.
const DAILY = Array.from({ length: TODAY_INDEX }, (_, d) => {
  const next = HISTORY[d + 3]; const now = HISTORY[d]; const confirmed = Math.round(next.seats / 2.2); const lost = Math.round(confirmed * (0.22 + noise(d) * 0.1)); const cancelled = Math.round(lost * 0.3); const failed = noise(d + 5) > 0.75 ? 1 : 0; const exception = noise(d + 9) > 0.985 ? 1 : 0;
  return { trips: now.trips, seats_sold: now.seats, checkins: Math.round(now.seats * 0.97), payment_gross_idr: next.value, tickets_issued: next.seats, booking_confirmed: confirmed, booking_created: confirmed + lost + failed + exception, payment_cases_new: exception, EXPIRED: lost - cancelled, CANCELLED: cancelled, FAILED: failed, PAYMENT_EXCEPTION: exception, PENDING_PAYMENT: 0, CONFIRMED: confirmed };
});
DAILY.push({ trips: [], ...METRICS.hari, payment_cases_new: 1, FAILED: 0, ...METRICS.hari.breakdown });
const SUM_KEYS = ['booking_created', 'booking_confirmed', 'seats_sold', 'tickets_issued', 'checkins', 'payment_gross_idr', 'payment_cases_new'];
const STATUS_KEYS = ['CONFIRMED', 'PENDING_PAYMENT', 'EXPIRED', 'CANCELLED', 'FAILED', 'PAYMENT_EXCEPTION'];
// Setara satu panggilan PUB-46: indeks hari [a, b).
function metricsBetween(a, b) {
  const days = DAILY.slice(Math.max(0, a), Math.max(0, b)); const sum = (k) => days.reduce((t, x) => t + x[k], 0);
  return { ...Object.fromEntries(SUM_KEYS.map((k) => [k, sum(k)])), breakdown: Object.fromEntries(STATUS_KEYS.map((k) => [k, sum(k)])), trips: days.flatMap((x) => x.trips) };
}
for (const [k, n] of [['minggu', 7], ['bulan', 30]]) { const m = metricsBetween(TODAY_INDEX + 1 - n, TODAY_INDEX + 1); Object.assign(METRICS[k], m, { schedules_departure: m.trips.length + METRICS.hari.schedules_departure }); }
