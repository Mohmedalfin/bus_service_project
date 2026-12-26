import { describe, expect, it } from 'vitest';
import { axisSteps, buildReport, changeText, compact, groupTrips, moveSelection, paginate, planReport, readSelection, shareText, tailHeight } from './report.js';

const TODAY = '2026-12-26';
const read = (query) => readSelection(new URLSearchParams(query), TODAY);
const month = (year, m) => planReport({ kind: 'bulanan', year, month: m }, TODAY);
const year = (y) => planReport({ kind: 'tahunan', year: y }, TODAY);
const range = ({ from, to }) => [from, to];

describe('pilihan periode', () => {
  it.each([
    ['', { kind: 'bulanan', year: 2026, month: 11 }],
    ['bulan=2026-12', { kind: 'bulanan', year: 2026, month: 12 }],
    ['bulan=2027-01', { kind: 'bulanan', year: 2026, month: 11 }], // belum berjalan
    ['bulan=2026-13', { kind: 'bulanan', year: 2026, month: 11 }],
    ['bulan=ngawur', { kind: 'bulanan', year: 2026, month: 11 }],
    ['tahun=2025', { kind: 'tahunan', year: 2025 }],
    ['tahun=2027', { kind: 'bulanan', year: 2026, month: 11 }],
    ['tahun=1999', { kind: 'bulanan', year: 2026, month: 11 }]
  ])('alamat "%s"', (query, expected) => expect(read(query)).toEqual(expected));

  it('bawaan di bulan Januari adalah Desember tahun lalu', () => {
    expect(readSelection(new URLSearchParams(), '2027-01-03')).toEqual({ kind: 'bulanan', year: 2026, month: 12 });
  });

  it('pindah tahun tidak pernah memilih bulan yang belum berjalan', () => {
    expect(moveSelection({ kind: 'bulanan', year: 2026, month: 11 }, { year: 2027 }, '2027-02-10')).toMatchObject({ year: 2027, month: 2 });
    expect(moveSelection({ kind: 'tahunan', year: 2025 }, { kind: 'bulanan' }, TODAY)).toMatchObject({ kind: 'bulanan', year: 2025, month: 11 });
  });
});

describe('rentang laporan', () => {
  it('bulan selesai dibandingkan dengan bulan sebelumnya secara penuh', () => {
    const plan = month(2026, 11);
    expect(range(plan)).toEqual(['2026-11-01', '2026-12-01']);
    expect(range(plan.previous)).toEqual(['2026-10-01', '2026-11-01']);
    expect(plan).toMatchObject({ running: false, title: 'November 2026', file: 'laporan-bulanan-2026-11', column: 'Nov', previous: { title: 'Okt 2026', column: 'Okt' } });
    expect(plan.parts).toHaveLength(30);
    expect(range(plan.parts.at(-1))).toEqual(['2026-11-30', '2026-12-01']);
  });

  it('bulan berjalan sampai hari ini dan dibandingkan dengan jumlah hari yang sama', () => {
    const plan = month(2026, 12);
    expect(range(plan)).toEqual(['2026-12-01', '2026-12-27']);
    expect(range(plan.previous)).toEqual(['2026-11-01', '2026-11-27']);
    expect(plan).toMatchObject({ running: true, column: '1–26 Des', previous: { title: '1–26 Nov 2026', column: '1–26 Nov' } });
    expect(plan.parts.filter((p) => p.future)).toHaveLength(5);
  });

  it('pembanding tidak melewati akhir bulan yang lebih pendek; hari terakhir bulan tidak lagi berjalan', () => {
    expect(range(planReport({ kind: 'bulanan', year: 2026, month: 3 }, '2026-03-30').previous)).toEqual(['2026-02-01', '2026-03-01']);
    expect(planReport({ kind: 'bulanan', year: 2026, month: 3 }, '2026-03-31').running).toBe(false);
  });

  it('Januari dibandingkan dengan Desember tahun sebelumnya', () => {
    expect(range(month(2026, 1).previous)).toEqual(['2025-12-01', '2026-01-01']);
    expect(month(2026, 1).previous.title).toBe('Des 2025');
  });

  it('tahun: dua belas bulan, tahun berjalan berhenti di hari ini', () => {
    expect(range(year(2025))).toEqual(['2025-01-01', '2026-01-01']);
    const plan = year(2026);
    expect(range(plan)).toEqual(['2026-01-01', '2026-12-27']);
    expect(range(plan.previous)).toEqual(['2025-01-01', '2025-12-27']);
    expect(plan).toMatchObject({ file: 'laporan-tahunan-2026', column: '2026', previous: { title: '1 Jan–26 Des 2025', column: '2025' } });
    expect(range(plan.parts[11])).toEqual(['2026-12-01', '2026-12-27']);
  });

  it('tahun kabisat', () => expect(month(2024, 2).parts).toHaveLength(29));
});

const STATUSES = ['CREATING', 'PENDING_PAYMENT', 'CONFIRMING', 'CLOSING', 'CONFIRMED', 'EXPIRED', 'CANCELLED', 'FAILED', 'PAYMENT_EXCEPTION'];
const metrics = (n, extra) => ({
  booking_created: n, booking_confirmed: n, seats_sold: n, tickets_issued: n, checkins: n, payment_gross_idr: n * 1000, payment_cases_new: n, payment_cases_open: 4, payment_success_time_unknown: 2,
  booking_status_breakdown: Object.fromEntries(STATUSES.map((s) => [s, s === 'CONFIRMED' ? n : 0])), ...extra
});
const trip = (extra) => ({ schedule_id: 's', route_id: 'r1', fleet_id: 'f1', fleet_name: 'Bus Satu', fleet_code: 'BUS-1', origin_city: 'Bandung', destination_city: 'Solo', departure_at: '2026-11-02T01:00:00Z', capacity: 40, available_seats: 10, unit_price: 100000, ...extra });
const make = (plan, { days = plan.parts.filter((p) => !p.future).map((_, i) => metrics(i + 1)), previous = metrics(10), trips = [trip()] } = {}) => buildReport(plan, { metrics: days, previous, trips, routes: [{ id: 'r1', route_code: 'BDG-SLO' }], madeAt: 1 });

describe('isi laporan', () => {
  it('jumlah sama dengan jumlah barisnya; minggu yang belum berjalan kosong, bukan nol', () => {
    const report = make(month(2026, 12));
    expect(report.rows.map((r) => r.name)).toEqual(['1–7 Des', '8–14 Des', '15–21 Des', '22–28 Des', '29–31 Des']);
    expect(report.rows.map((r) => r.total && r.total.booking_created)).toEqual([28, 77, 126, 22 + 23 + 24 + 25 + 26, null]);
    expect(report.total.booking_created).toBe(351);
    expect(report.total.breakdown.CONFIRMED).toBe(351);
    expect(report.total.payment_gross_idr).toBe(351000);
    expect(report.parts.at(-1).total).toBeNull();
  });

  it('kasus terbuka dan pembayaran tanpa waktu pasti tidak dijumlahkan antarhari', () => {
    expect(make(month(2026, 11))).toMatchObject({ casesOpen: 4, timeUnknown: 2 });
  });

  it('pembanding kosong menghilangkan selisih; periode kosong ditandai', () => {
    expect(make(month(2026, 11), { previous: metrics(0) }).before).toBeNull();
    const none = month(2026, 11).parts.map(() => metrics(0));
    expect(make(month(2026, 11), { days: none, trips: [] }).empty).toBe(true);
    expect(make(month(2026, 11), { days: none }).empty).toBe(false);
  });

  it('kinerja dikelompokkan menurut id, memakai nama terbaru, dan diurutkan menurut nilai kursi', () => {
    const groups = groupTrips([
      trip({ departure_at: '2026-11-09T01:00:00Z', fleet_name: 'Bus Satu Baru', available_seats: 40 }), trip(), trip({ fleet_id: 'f2', fleet_name: 'Bus Dua', unit_price: 200000 })
    ], 'fleet_id', (t) => ({ name: t.fleet_name }));
    expect(groups).toEqual([
      { id: 'f2', name: 'Bus Dua', trips: 1, filled: 30, capacity: 40, value: 6000000 },
      { id: 'f1', name: 'Bus Satu Baru', trips: 2, filled: 30, capacity: 80, value: 3000000 }
    ]);
  });
});

describe('teks dan skala', () => {
  it('selisih dan bagian', () => {
    expect([changeText(125, 100), changeText(80, 100), changeText(100, 100), changeText(5, 0)]).toEqual(['+25%', '−20%', '0%', '–']);
    expect([shareText(1, 3), shareText(1, 5000)]).toEqual(['33,3%', '<0,1%']);
  });

  it('nominal ringkas', () => expect([350, 200000, 12500000, 1250000000].map(compact)).toEqual(['350', '200 rb', '12,5 jt', '1,25 M']));

  it.each([[0, [0, 1]], [3, [0, 1, 2, 3]], [12500000, [0, 5000000, 10000000, 15000000]], [400000, [0, 100000, 200000, 300000, 400000]]])('garis bantu untuk %i', (top, steps) => expect(axisSteps(top)).toEqual(steps));
});

describe('pembagian halaman', () => {
  const table = (title, n) => ({ title, rows: Array.from({ length: n }, (_, i) => i) });
  const flat = (pages, title) => pages.flat().filter((t) => t.title === title).flatMap((t) => t.rows);

  it('operasional biasa cukup satu halaman tambahan', () => expect(paginate([table('rute', 5), table('armada', 5)], tailHeight(5))).toHaveLength(1));

  it('tabel panjang dilanjutkan tanpa kehilangan atau mengulang baris, jumlah hanya di bagian terakhir', () => {
    const pages = paginate([table('rute', 60), table('armada', 40)], tailHeight(9));
    expect(pages.length).toBeGreaterThan(3);
    expect(flat(pages, 'rute')).toEqual(table('', 60).rows);
    expect(flat(pages, 'armada')).toEqual(table('', 40).rows);
    for (const title of ['rute', 'armada']) {
      const parts = pages.flat().filter((t) => t.title === title);
      expect(parts.map((t) => t.last)).toEqual(parts.map((_, i) => i === parts.length - 1));
      expect(parts[0].continued).toBe(false);
    }
  });

  it('tanpa perjalanan tetap ada halaman untuk bagian penutup', () => expect(paginate([table('rute', 0)], tailHeight(0))).toEqual([[]]));
});
