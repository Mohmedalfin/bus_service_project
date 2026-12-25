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
