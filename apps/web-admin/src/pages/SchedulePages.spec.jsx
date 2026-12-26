import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { fail, jsonResponse, mockFetch, mockMatchMedia, ok } from '@travel-booking/ui/testing';
import { App } from '../App.jsx';
import { SessionProvider } from '../session/SessionProvider.jsx';

const ADMIN = { id: 'a1', email: 'admin@example.test', full_name: 'Admin Demo', phone: null, role: 'ADMIN', status: 'ACTIVE' };
const seats = ['1A', '1B', '1C', '1D'].map((seat_label, i) => ({ seat_label, sort_order: i + 1 }));
const BUS = { id: 'f1', fleet_code: 'BUS-001', name: 'Bus Satu', vehicle_type: 'BUS', capacity: 4, status: 'ACTIVE', seats };
const BUS2 = { ...BUS, id: 'f2', fleet_code: 'BUS-002', name: 'Bus Dua' };
const ROUTE = { id: 'r1', route_code: 'BDG-YOG', origin_city: 'Bandung', destination_city: 'Yogyakarta', boarding_point: 'Leuwi Panjang', dropping_point: 'Giwangan', status: 'ACTIVE' };
const BACK = { ...ROUTE, id: 'r2', route_code: 'YOG-BDG', origin_city: 'Yogyakarta', destination_city: 'Bandung', boarding_point: 'Giwangan' };
const OPERATORS = [{ id: 'o1', full_name: 'Rina Kartika', status: 'ACTIVE' }, { id: 'o2', full_name: 'Bagas Adi', status: 'ACTIVE' }, { id: 'o3', full_name: 'Dewi Nonaktif', status: 'DISABLED' }];
// Sekarang = Sabtu 26 Des 2026 pukul 09.00 WIB.
const NOW = Date.parse('2026-12-26T02:00:00Z');
const trip = (extra) => ({
  schedule_id: 's1', route_id: 'r1', fleet_id: 'f1', origin_city: 'Bandung', destination_city: 'Yogyakarta', boarding_point: 'Leuwi Panjang', dropping_point: 'Giwangan',
  fleet_code: 'BUS-001', fleet_name: 'Bus Satu', vehicle_type: 'BUS', departure_at: '2026-12-27T01:00:00.000Z', arrival_at: '2026-12-27T07:00:00.000Z', unit_price: 150000, currency: 'IDR',
  capacity: 4, available_seats: 4, bookable: false, status: 'DRAFT', published_at: null, cancelled_at: null, ...extra
});
// Bentuk asli Transport dan User Service: keterangan halaman di meta.pagination.
const page = (data, has_more = false) => jsonResponse(200, { data, meta: { pagination: { page: 1, limit: 20, has_more } } });

const BASE = {
  'GET /users/me': () => ok(ADMIN),
  'GET /admin/fleets': () => page([BUS, BUS2]),
  'GET /admin/fleets/f1': () => ok(BUS),
  'GET /admin/routes': () => page([ROUTE, BACK]),
  'GET /admin/routes/r1': () => ok(ROUTE),
  'GET /admin/schedules': () => page([]),
  'GET /admin/schedules/s1/operators': () => page([]),
  'GET /admin/users/operators': () => page(OPERATORS),
  'GET /admin/bookings': () => page([])
};
function open(path, routes = {}, { wide = true } = {}) {
  const sent = [];
  const queries = [];
  const table = { ...BASE, ...routes };
  mockMatchMedia(true, { wide });
  mockFetch((url, init) => {
    const { pathname, searchParams } = new URL(url, 'http://x');
    const key = `${init.method || 'GET'} ${pathname.replace('/api/v1', '')}`;
    const query = Object.fromEntries(searchParams);
    const body = init.body ? JSON.parse(init.body) : undefined;
    if (init.method !== 'GET') { sent.push({ key, body }); } else { queries.push({ key, query }); }
    if (!table[key]) { throw new Error(`tidak ditiru: ${key}`); }
    return table[key](body, query);
  });
  render(<MemoryRouter initialEntries={[path]}><SessionProvider><App /></SessionProvider></MemoryRouter>);
  return { sent, queries, user: userEvent.setup() };
}
const pick = async (user, field, option) => {
  await user.click(screen.getByRole('combobox', { name: field }));
  await user.click(screen.getByRole('option', { name: option }));
};
const saveButton = () => screen.getByRole('button', { name: 'Simpan sebagai Draf' });

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  window.scrollTo = vi.fn();
  sessionStorage.setItem('tb.admin-session.v1', JSON.stringify({ accessToken: 'saved.tok.en', expiresAt: NOW + 3600000 }));
});
afterEach(() => { sessionStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('papan', () => {
  it('memuat semua halaman mulai sebelum rentang, dan menampilkan lajur tiap armada aktif', async () => {
    const { queries } = open('/jadwal', { 'GET /admin/schedules': (_b, q) => (q.page === '2' ? page([trip({ schedule_id: 's2', fleet_id: 'f2', status: 'PUBLISHED', available_seats: 1 })]) : page([trip(), trip({ schedule_id: 's3', status: 'CANCELLED' })], true)) });
    const draft = await screen.findByRole('link', { name: /Bandung ke Yogyakarta, berangkat Min, 27 Des 08:00, tiba 14:00, draf/ });
    expect(draft).toHaveAttribute('href', '/jadwal/s1');
    expect(screen.getByRole('link', { name: /terisi 3 dari 4 kursi/ })).toHaveAttribute('href', '/jadwal/s2');
    const board = screen.getByRole('region', { name: 'Papan armada' });
    expect(within(board).getAllByRole('link')).toHaveLength(2);
    expect(within(board).getByText('Bus Dua')).toBeInTheDocument();
    expect(screen.getByText('Sab, 26 Des sampai Sen, 28 Des 2026')).toBeInTheDocument();
    const asked = queries.filter((q) => q.key === 'GET /admin/schedules').map((q) => q.query);
    expect(asked.map((q) => q.page)).toEqual(['1', '2']);
    expect(asked[0]).toMatchObject({ limit: '100', from: '2026-12-18T17:00:00.000Z', to: '2026-12-28T17:00:00.000Z' });
  });

  it('gagal memuat tidak ditampilkan sebagai papan kosong', async () => {
    let down = true;
    const { user } = open('/jadwal', { 'GET /admin/schedules': () => (down ? fail(503, 'UPSTREAM_UNAVAILABLE') : page([trip()])) });
    expect(await screen.findByText('Papan tidak dapat dimuat')).toBeInTheDocument();
    down = false;
    await user.click(screen.getByRole('button', { name: 'Coba Lagi' }));
    expect(await screen.findByRole('link', { name: /Bandung ke Yogyakarta/ })).toBeInTheDocument();
  });

  it('rentang, geser hari, dan status dikirim ke server', async () => {
    const { user, queries } = open('/jadwal');
    await screen.findByRole('region', { name: 'Papan armada' });
    await user.click(screen.getByRole('button', { name: 'Hari berikutnya' }));
    await pick(user, /Rentang/, '7 hari');
    await pick(user, /Status jadwal/, 'Dijual');
    expect(await screen.findByText('Min, 27 Des sampai Sab, 2 Jan 2027')).toBeInTheDocument();
    await waitFor(() => expect(queries.at(-1).query).toMatchObject({ status: 'PUBLISHED', to: '2027-01-02T17:00:00.000Z' }));
  });
});

describe('daftar', () => {
  it('di ponsel jadwal dibuka sebagai daftar mulai hari ini', async () => {
    const { queries } = open('/jadwal', { 'GET /admin/schedules': () => page([trip({ status: 'COMPLETED', available_seats: 0, arrival_at: '2026-12-27T18:00:00.000Z' })]) }, { wide: false });
    const row = (await screen.findByText('Min, 27 Des, 08:00')).closest('tr');
    expect(row).toHaveTextContent('tiba 01:00 +1 hari');
    expect(row).toHaveTextContent('Rp150.000');
    expect(row).toHaveTextContent('Selesai');
    expect(screen.queryByRole('region', { name: 'Papan armada' })).not.toBeInTheDocument();
    expect(queries.find((q) => q.key === 'GET /admin/schedules').query).toEqual({ page: '1', limit: '20', from: '2026-12-25T17:00:00.000Z' });
  });
});

describe('form jadwal', () => {
  it('mengirim draf dalam UTC lalu memuat ulang papan', async () => {
    let rows = [];
    const { user, sent } = open('/jadwal', { 'GET /admin/schedules': () => page(rows), 'POST /admin/schedules': () => { rows = [trip()]; return ok(trip(), 201); } });
    await user.click(await screen.findByRole('button', { name: 'Buat Jadwal' }));
    expect(screen.getByRole('heading', { name: 'Jadwal baru' })).toHaveFocus();
    await user.click(await screen.findByRole('button', { name: 'Simpan sebagai Draf' }));
    expect(screen.getByText('Pilih armada.')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /^Armada/ })).toHaveAccessibleDescription('Pilih armada.');
    expect(sent).toEqual([]);
    await pick(user, /^Armada/, /Bus Satu/);
    await pick(user, /^Rute/, /Bandung ke Yogyakarta/);
    await pick(user, /Jam berangkat/, '20:15 WIB');
    expect(screen.getByRole('combobox', { name: /Jam tiba/ })).toHaveTextContent('02:15');
    await user.type(screen.getByLabelText('Harga per kursi (Rp)'), '0150000');
    expect(screen.getByLabelText('Harga per kursi (Rp)')).toHaveValue('150.000');
    expect(await screen.findByText('Armada kosong pada jam ini.')).toBeInTheDocument();
    await user.click(saveButton());
    expect(await screen.findByText('Draf jadwal disimpan')).toBeInTheDocument();
    expect(sent).toEqual([{ key: 'POST /admin/schedules', body: { route_id: 'r1', fleet_id: 'f1', departure_at: '2026-12-27T13:15:00.000Z', arrival_at: '2026-12-27T19:15:00.000Z', unit_price: 150000 } }]);
    expect(await screen.findByRole('link', { name: /Bandung ke Yogyakarta/ })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Buat Jadwal' })).toHaveFocus());
  });

  it('bentrok terlihat sebelum disimpan dan hilang setelah memilih armada lain', async () => {
    const taken = trip({ status: 'PUBLISHED' });
    const { user } = open('/jadwal?form=baru', { 'GET /admin/schedules': (_b, q) => page(q.fleet_id === 'f2' ? [] : [taken]) });
    await screen.findByRole('button', { name: 'Simpan sebagai Draf' });
    await pick(user, /^Armada/, /Bus Satu/);
    expect(await screen.findByRole('alert')).toHaveTextContent('Bentrok dengan jadwal Min, 27 Des 08:00 sampai Min, 27 Des 14:00.');
    expect(saveButton()).toBeDisabled();
    expect(screen.getAllByText('Bentrok').length).toBeGreaterThan(0);
    await pick(user, /^Armada/, /Bus Dua/);
    expect(await screen.findByText('Armada kosong pada jam ini.')).toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
  });

  it('mengingatkan bila armada terakhir tiba di kota lain, tanpa menahan', async () => {
    const before = trip({ status: 'PUBLISHED', departure_at: '2026-12-26T10:00:00.000Z', arrival_at: '2026-12-26T16:00:00.000Z' });
    const { user } = open('/jadwal?form=baru', { 'GET /admin/schedules': () => page([before]) });
    await screen.findByRole('button', { name: 'Simpan sebagai Draf' });
    await pick(user, /^Armada/, /Bus Satu/);
    await pick(user, /^Rute/, /Bandung ke Yogyakarta/);
    expect(await screen.findByText('Armada ini terakhir tiba di Yogyakarta, sedangkan jadwal berangkat dari Bandung.')).toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
    await pick(user, /^Rute/, /Yogyakarta ke Bandung/);
    expect(screen.getByText('Armada kosong pada jam ini dan sudah berada di Yogyakarta.')).toBeInTheDocument();
  });

  it('bentrok yang baru diketahui server ditampilkan di form dan isian tetap ada', async () => {
    const { user } = open('/jadwal?form=s1', { 'GET /admin/schedules/s1': () => ok(trip()), 'PATCH /admin/schedules/s1': () => fail(409, 'FLEET_SCHEDULE_OVERLAP') });
    await screen.findByText('Armada kosong pada jam ini.');
    expect(screen.getByRole('heading', { name: 'Ubah draf' })).toBeInTheDocument();
    await user.click(saveButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('Armada ini sudah punya jadwal lain pada rentang waktu tersebut.');
    expect(screen.getByRole('heading', { name: 'Ubah draf' })).toHaveFocus();
    expect(screen.getByLabelText('Harga per kursi (Rp)')).toHaveValue('150.000');
  });

  it('jawaban hilang tidak dikirim ulang; admin diminta memeriksa', async () => {
    const { user, sent } = open('/jadwal?form=baru', { 'POST /admin/schedules': () => { throw new TypeError('Failed to fetch'); } });
    await screen.findByRole('button', { name: 'Simpan sebagai Draf' });
    await pick(user, /^Armada/, /Bus Satu/);
    await pick(user, /^Rute/, /Bandung ke Yogyakarta/);
    await user.type(screen.getByLabelText('Harga per kursi (Rp)'), '150000');
    await screen.findByText('Armada kosong pada jam ini.');
    await user.click(saveButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('Periksa daftarnya dulu');
    expect(sent).toHaveLength(1);
  });

  it('waktu yang sudah lewat dan urutan terbalik menahan penyimpanan', async () => {
    const { user } = open('/jadwal?form=s1', { 'GET /admin/schedules/s1': () => ok(trip({ departure_at: '2026-12-26T01:00:00.000Z', arrival_at: '2026-12-26T07:00:00.000Z' })) });
    expect(await screen.findByRole('alert')).toHaveTextContent('Waktu berangkat sudah lewat.');
    await pick(user, /Jam tiba/, '07:00 WIB');
    expect(screen.getByRole('alert')).toHaveTextContent('Waktu tiba harus setelah waktu berangkat.');
    expect(saveButton()).toBeDisabled();
  });

  it('jadwal yang sudah terbit tidak dapat diubah; Escape menutup panel', async () => {
    const { user } = open('/jadwal?form=s1', { 'GET /admin/schedules/s1': () => ok(trip({ status: 'PUBLISHED' })), 'GET /trips/s1/seats': () => ok({ schedule_id: 's1', bookable: true, seats: [] }) });
    expect(await screen.findByText('Bukan draf lagi')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(await screen.findByRole('heading', { level: 1, name: /Bandung ke Yogyakarta/ })).toBeInTheDocument();
  });
});

describe('detail jadwal', () => {
  it('terbit: konfirmasi menyebut yang terkunci, lalu layar memakai jawaban server', async () => {
    const taken = seats.map((s, i) => ({ schedule_seat_id: `x${i}`, ...s, availability: i === 0 ? 'UNAVAILABLE' : 'AVAILABLE' }));
    const { user, sent } = open('/jadwal/s1', {
      'GET /admin/schedules/s1': () => ok(trip()),
      'POST /admin/schedules/s1/publish': () => ok(trip({ status: 'PUBLISHED', available_seats: 3, published_at: '2026-12-26T02:00:00.000Z' })),
      'GET /trips/s1/seats': () => ok({ schedule_id: 's1', bookable: true, seats: taken })
    });
    expect(await screen.findByText('Tidak bentrok dengan jadwal lain')).toBeInTheDocument();
    expect(screen.getByText('Semua kursi kosong')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Terbitkan Jadwal' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Terbitkan jadwal ini?' });
    expect(dialog).toHaveTextContent('rute, armada, waktu, dan harga Rp150.000 tidak dapat diubah');
    await user.click(within(dialog).getByRole('button', { name: 'Terbitkan' }));
    expect(await screen.findByText('Jadwal diterbitkan')).toBeInTheDocument();
    expect(sent).toEqual([{ key: 'POST /admin/schedules/s1/publish', body: {} }]);
    expect(await screen.findByText('3 kosong. Biru = terjual atau sedang ditahan')).toBeInTheDocument();
    expect(screen.getByText('1 dari 4')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ubah Draf' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Batalkan/ })).not.toBeInTheDocument();
    expect(screen.getByText(/belum dapat dibatalkan dari sistem/)).toBeInTheDocument();
  });

  it('syarat yang belum terpenuhi disebut dan tombol terbit ditahan', async () => {
    open('/jadwal/s1', { 'GET /admin/schedules/s1': () => ok(trip({ departure_at: '2026-12-26T02:10:00.000Z' })), 'GET /admin/routes/r1': () => ok({ ...ROUTE, status: 'INACTIVE' }) });
    expect(await screen.findByText('Rute sudah nonaktif')).toBeInTheDocument();
    expect(screen.getByText('Kurang dari 15 menit sebelum berangkat')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Terbitkan Jadwal' })).toBeDisabled();
  });

  it('penolakan server saat terbit dijelaskan di dialog dan status tidak berubah', async () => {
    const { user } = open('/jadwal/s1', { 'GET /admin/schedules/s1': () => ok(trip()), 'POST /admin/schedules/s1/publish': () => fail(409, 'INVALID_STATE') });
    await screen.findByText('Siap diterbitkan');
    await user.click(screen.getByRole('button', { name: 'Terbitkan Jadwal' }));
    await user.click(screen.getByRole('button', { name: 'Terbitkan' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('belum memenuhi syarat terbit');
    expect(screen.getByText('Draf')).toBeInTheDocument();
  });

  it('batalkan draf', async () => {
    const { user, sent } = open('/jadwal/s1', { 'GET /admin/schedules/s1': () => ok(trip()), 'POST /admin/schedules/s1/cancel': () => ok(trip({ status: 'CANCELLED' })) });
    await user.click(await screen.findByRole('button', { name: 'Batalkan Draf' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Batalkan Draf' }));
    expect(await screen.findByText(/tidak dapat dibuka kembali\.$/, { selector: '.hint' })).toBeInTheDocument();
    expect(sent.map((s) => s.key)).toEqual(['POST /admin/schedules/s1/cancel']);
    expect(screen.queryByText('Denah kursi')).not.toBeInTheDocument();
  });

  it('petugas: nama digabung, hanya yang aktif dapat ditugaskan, lalu dilepas', async () => {
    let ids = ['o3'];
    const { user, sent } = open('/jadwal/s1', {
      'GET /admin/schedules/s1': () => ok(trip()),
      'GET /admin/schedules/s1/operators': () => page(ids.map((operator_id) => ({ operator_id, assigned_at: '2026-12-26T01:00:00.000Z' }))),
      'PUT /admin/schedules/s1/operators/o1': () => { ids = ['o3', 'o1']; return ok({ assigned: true }); },
      'DELETE /admin/schedules/s1/operators/o3': () => { ids = ['o1']; return ok({ assigned: false }); }
    });
    expect(await screen.findByText('Akun nonaktif, tidak dapat memindai tiket')).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: /Tambah petugas/ }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Pilih petugas', 'Rina Kartika', 'Bagas Adi']);
    await user.click(screen.getByRole('option', { name: 'Rina Kartika' }));
    expect(await screen.findByRole('button', { name: 'Lepas Rina Kartika' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Lepas Dewi Nonaktif' }));
    await waitFor(() => expect(screen.queryByText('Dewi Nonaktif')).not.toBeInTheDocument());
    expect(sent.map((s) => s.key)).toEqual(['PUT /admin/schedules/s1/operators/o1', 'DELETE /admin/schedules/s1/operators/o3']);
  });

  it('sudah berangkat: hanya dilihat; pesanan disaring per jadwal', async () => {
    const { queries } = open('/jadwal/s1', {
      'GET /admin/schedules/s1': () => ok(trip({ status: 'DEPARTED', published_at: '2026-12-20T02:00:00.000Z' })),
      'GET /admin/schedules/s1/operators': () => page([{ operator_id: 'o1' }]),
      'GET /admin/bookings': () => jsonResponse(200, { data: [{ id: '9f3a77c1-0000-4000-8000-000000000000', status: 'PAYMENT_EXCEPTION', seat_count: 2, total_amount: 300000, created_at: '2026-12-22T02:00:00.000Z' }], meta: { page: 1, limit: 20, has_more: true } })
    });
    expect(await screen.findByText('BKG-9F3A77C1')).toBeInTheDocument();
    expect(screen.getByText('Bermasalah')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Berikutnya' })).toBeEnabled(); // bentuk Aggregation: has_more langsung di meta
    expect(await screen.findByText('Rina Kartika')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Lepas/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(queries.find((q) => q.key === 'GET /admin/bookings').query).toMatchObject({ schedule_id: 's1' });
  });

  it('alamat tidak dikenal', async () => {
    open('/jadwal/s9', { 'GET /admin/schedules/s9': () => fail(404, 'NOT_FOUND') });
    expect(await screen.findByRole('heading', { level: 1, name: 'Jadwal tidak ditemukan' })).toBeInTheDocument();
  });
});
