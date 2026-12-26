import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { fail, jsonResponse, mockFetch, mockMatchMedia, ok } from '@travel-booking/ui/testing';
import { App } from '../App.jsx';
import { SessionProvider } from '../session/SessionProvider.jsx';

const ADMIN = { id: 'a1', email: 'admin@example.test', full_name: 'Admin Demo', phone: null, role: 'ADMIN', status: 'ACTIVE' };
const ROUTE = { id: 'r1', route_code: 'BDG-YOG', origin_city: 'Bandung', destination_city: 'Yogyakarta', boarding_point: 'Leuwi Panjang', dropping_point: 'Giwangan', status: 'ACTIVE' };
const OPERATOR = { id: 'o1', full_name: 'Petugas Satu', email: 'satu@example.test', phone: null, role: 'OPERATOR', status: 'ACTIVE', created_at: '2026-12-01T03:00:00.000Z' };
const seats = ['1A', '1B', '1C', '1D', '2A', '2B', '2C', '2D'].map((seat_label, i) => ({ seat_label, sort_order: i + 1 }));
const BUS = { id: 'f1', fleet_code: 'BUS-001', name: 'Bus Satu', vehicle_type: 'BUS', capacity: 8, status: 'ACTIVE', seats };
const VAN = { id: 'f2', fleet_code: 'TRV-001', name: 'Travel Dua', vehicle_type: 'TRAVEL', capacity: 3, status: 'INACTIVE', seats: seats.slice(0, 3) };

// Bentuk asli Transport dan User Service: keterangan halaman di meta.pagination.
const page = (data, has_more = false) => jsonResponse(200, { data, meta: { pagination: { page: 1, limit: 20, has_more } } });

// routes: { 'METODE /jalur': (body, init, url) => Response }. Panggilan mutasi dicatat di `sent`.
function open(path, routes, { wide = true } = {}) {
  const sent = [];
  mockMatchMedia(true, { wide });
  const fetchFn = mockFetch((url, init) => {
    const { pathname } = new URL(url, 'http://x');
    const key = `${init.method || 'GET'} ${pathname.replace('/api/v1', '')}`;
    if (key === 'GET /users/me') { return ok(ADMIN); }
    const body = init.body ? JSON.parse(init.body) : undefined;
    if (init.method !== 'GET') { sent.push({ key, body, idempotency: init.headers['Idempotency-Key'] }); }
    if (!routes[key]) { throw new Error(`tidak ditiru: ${key}`); }
    return routes[key](body, init, url);
  });
  render(<MemoryRouter initialEntries={[path]}><SessionProvider><App /></SessionProvider></MemoryRouter>);
  return { sent, fetchFn, user: userEvent.setup() };
}

beforeEach(() => {
  window.scrollTo = vi.fn();
  sessionStorage.setItem('tb.admin-session.v1', JSON.stringify({ accessToken: 'saved.tok.en', expiresAt: Date.now() + 60000 }));
});
afterEach(() => { sessionStorage.clear(); vi.unstubAllGlobals(); });

describe('rute', () => {
  it('menampilkan daftar dan halaman dari has_more', async () => {
    const { user, fetchFn } = open('/rute', { 'GET /admin/routes': (_b, _i, url) => (url.includes('page=2') ? page([{ ...ROUTE, id: 'r2', route_code: 'SBY-JKT', status: 'INACTIVE' }]) : page([ROUTE], true)) });
    expect(await screen.findByText('Leuwi Panjang')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sebelumnya' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));
    expect(await screen.findByText('SBY-JKT')).toBeInTheDocument();
    expect(screen.getByText('Nonaktif')).toBeInTheDocument();
    expect(screen.getByText('Halaman 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Berikutnya' })).toBeDisabled();
    const list = fetchFn.mock.calls.filter(([url]) => url.includes('/admin/routes'));
    expect(list.map(([url]) => url)).toEqual(['/api/v1/admin/routes?page=1&limit=20', '/api/v1/admin/routes?page=2&limit=20']);
    expect(list[0][1].headers.Authorization).toBe('Bearer saved.tok.en');
  });

  it('tambah: isian diperiksa dulu, lalu dikirim rapi dan daftar dimuat ulang', async () => {
    let rows = [];
    const { user, sent } = open('/rute', { 'GET /admin/routes': () => page(rows), 'POST /admin/routes': () => { rows = [ROUTE]; return ok(ROUTE, 201); } });
    expect(await screen.findByText('Belum ada rute')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tambah Rute' }));
    const dialog = screen.getByRole('dialog', { name: 'Tambah rute' });
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    expect(within(dialog).getByText('Titik turun wajib diisi.')).toBeInTheDocument();
    expect(sent).toEqual([]);
    await user.type(within(dialog).getByLabelText(/Kode/), 'bdg-yog');
    await user.type(within(dialog).getByLabelText('Kota asal'), 'Bandung');
    await user.type(within(dialog).getByLabelText('Kota tujuan'), 'bandung');
    await user.type(within(dialog).getByLabelText('Titik naik'), ' Leuwi Panjang ');
    await user.type(within(dialog).getByLabelText('Titik turun'), 'Giwangan');
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    expect(within(dialog).getByText('Kota tujuan harus berbeda dari kota asal.')).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText('Kota tujuan'));
    await user.type(within(dialog).getByLabelText('Kota tujuan'), 'Yogyakarta');
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByText('Rute ditambahkan')).toBeInTheDocument();
    expect(await screen.findByText('BDG-YOG')).toBeInTheDocument();
    expect(sent).toEqual([{ key: 'POST /admin/routes', body: { route_code: 'BDG-YOG', origin_city: 'Bandung', destination_city: 'Yogyakarta', boarding_point: 'Leuwi Panjang', dropping_point: 'Giwangan' }, idempotency: undefined }]);
  });

  it('ubah: kode tidak dikirim, status dapat dinonaktifkan', async () => {
    const { user, sent } = open('/rute', { 'GET /admin/routes': () => page([ROUTE]), 'PATCH /admin/routes/r1': () => ok(ROUTE) });
    await user.click(await screen.findByRole('button', { name: 'Ubah rute BDG-YOG' }));
    const dialog = screen.getByRole('dialog', { name: 'Ubah rute BDG-YOG' });
    expect(within(dialog).queryByLabelText(/Kode/)).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText('Kota asal')).toHaveValue('Bandung');
    await user.click(within(dialog).getByRole('button', { name: 'Nonaktif' }));
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByText('Rute diperbarui')).toBeInTheDocument();
    expect(sent[0].body).toEqual({ origin_city: 'Bandung', destination_city: 'Yogyakarta', boarding_point: 'Leuwi Panjang', dropping_point: 'Giwangan', status: 'INACTIVE' });
  });

  it('tukar arah memindahkan kota beserta titiknya dan menghapus pesan galat lama', async () => {
    const { user, sent } = open('/rute', { 'GET /admin/routes': () => page([ROUTE]), 'PATCH /admin/routes/r1': () => ok(ROUTE) });
    await user.click(await screen.findByRole('button', { name: 'Ubah rute BDG-YOG' }));
    const dialog = screen.getByRole('dialog', { name: 'Ubah rute BDG-YOG' });
    await user.clear(within(dialog).getByLabelText('Titik turun'));
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    expect(within(dialog).getByText('Titik turun wajib diisi.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Tukar asal dan tujuan' }));
    expect(within(dialog).queryByText('Titik turun wajib diisi.')).not.toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Titik naik'), 'Giwangan');
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByText('Rute diperbarui')).toBeInTheDocument();
    expect(sent[0].body).toEqual({ origin_city: 'Yogyakarta', destination_city: 'Bandung', boarding_point: 'Giwangan', dropping_point: 'Leuwi Panjang', status: 'ACTIVE' });
  });

  it.each([
    ['kode kembar dipasang pada isian kode', () => fail(409, 'CODE_CONFLICT'), 'Kode ini sudah dipakai.', true],
    ['tanpa jawaban: diminta memeriksa daftar, tidak dikirim ulang sendiri', () => { throw new TypeError('Failed to fetch'); }, 'Periksa daftarnya dulu', false]
  ])('%s', async (_name, answer, text, onField) => {
    const { user, sent } = open('/rute', { 'GET /admin/routes': () => page([ROUTE]), 'POST /admin/routes': answer });
    await user.click(await screen.findByRole('button', { name: 'Tambah Rute' }));
    for (const [label, value] of [[/Kode/, 'BDG-YOG'], ['Kota asal', 'A'], ['Kota tujuan', 'B'], ['Titik naik', 'C'], ['Titik turun', 'D']]) {
      await user.type(screen.getByLabelText(label), value);
    }
    await user.click(screen.getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByText(text, { exact: false })).toBeInTheDocument();
    expect(screen.getByLabelText(/Kode/).getAttribute('aria-invalid')).toBe(onField ? 'true' : null);
    expect(screen.getByLabelText('Titik naik')).toHaveValue('C');
    expect(sent).toHaveLength(1);
  });

  it('gagal memuat: pesan jelas dan dapat dicoba lagi', async () => {
    let down = true;
    const { user } = open('/rute', { 'GET /admin/routes': () => (down ? fail(503, 'UPSTREAM_UNAVAILABLE') : page([ROUTE])) });
    expect(await screen.findByText(/Layanan sedang tidak tersedia/)).toBeInTheDocument();
    down = false;
    await user.click(screen.getByRole('button', { name: 'Coba Lagi' }));
    expect(await screen.findByText('Leuwi Panjang')).toBeInTheDocument();
  });
});

describe('petugas', () => {
  async function fill(user) {
    await user.click(await screen.findByRole('button', { name: 'Tambah Petugas' }));
    await user.type(screen.getByLabelText('Nama lengkap'), 'Petugas Dua');
    await user.type(screen.getByLabelText('Email'), 'Dua@Example.test');
    await user.type(screen.getByLabelText('Kata sandi awal'), 'kata sandi uji');
  }

  it('coba lagi memakai Idempotency-Key yang sama; isian berubah memakai kunci baru; kata sandi tidak disimpan', async () => {
    const answers = [() => { throw new TypeError('Failed to fetch'); }, () => fail(503, 'UPSTREAM_UNAVAILABLE'), () => ok(OPERATOR, 201)];
    const { user, sent } = open('/petugas', { 'GET /admin/users/operators': () => page([OPERATOR]), 'POST /admin/users/operators': () => answers.shift()() });
    await fill(user);
    const submit = () => user.click(screen.getByRole('button', { name: 'Simpan' }));
    await submit();
    expect(await screen.findByText(/Tidak dapat terhubung/)).toBeInTheDocument();
    await submit();
    expect(await screen.findByText(/Layanan sedang tidak tersedia/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Telepon (opsional)'), '0812345678');
    await submit();
    expect(await screen.findByText('Petugas ditambahkan')).toBeInTheDocument();
    expect(sent[0].idempotency).toMatch(/^[0-9a-f-]{36}$/);
    expect(sent[1].idempotency).toBe(sent[0].idempotency);
    expect(sent[2].idempotency).not.toBe(sent[0].idempotency);
    expect(sent[0].body).toEqual({ full_name: 'Petugas Dua', email: 'dua@example.test', password: 'kata sandi uji' });
    expect(sent[2].body.phone).toBe('0812345678');
    expect(JSON.stringify({ ...sessionStorage, ...localStorage })).not.toContain('kata sandi uji');
    await user.click(screen.getByRole('button', { name: 'Tambah Petugas' }));
    expect(screen.getByLabelText('Kata sandi awal')).toHaveValue('');
  });

  it('email terpakai dipasang pada isian email', async () => {
    const { user } = open('/petugas', { 'GET /admin/users/operators': () => page([]), 'POST /admin/users/operators': () => fail(409, 'EMAIL_UNAVAILABLE') });
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByText('Email ini tidak dapat digunakan.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Email')).toHaveFocus());
  });

  it('nonaktifkan meminta konfirmasi; gagal tetap di dialog, berhasil memuat ulang daftar', async () => {
    let status = 'ACTIVE'; let down = true;
    const { user, sent } = open('/petugas', {
      'GET /admin/users/operators': () => page([{ ...OPERATOR, status }]),
      'PATCH /admin/users/operators/o1/status': (body) => { if (down) { down = false; return fail(503, 'UPSTREAM_UNAVAILABLE'); } status = body.status; return ok({ ...OPERATOR, status }); }
    });
    await user.click(await screen.findByRole('button', { name: 'Nonaktifkan Petugas Satu' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Nonaktifkan Petugas Satu?' });
    expect(sent).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: 'Nonaktifkan' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Layanan sedang tidak tersedia');
    await user.click(within(dialog).getByRole('button', { name: 'Nonaktifkan' }));
    expect(await screen.findByRole('button', { name: 'Aktifkan Petugas Satu' })).toBeInTheDocument();
    expect(sent.map((s) => s.body)).toEqual([{ status: 'DISABLED' }, { status: 'DISABLED' }]);
  });
});

describe('armada', () => {
  const read = { 'GET /admin/fleets': () => page([BUS, VAN]), 'GET /admin/fleets/f1': () => ok(BUS), 'GET /admin/fleets/f2': () => ok(VAN) };
  const save = () => screen.getByRole('button', { name: 'Simpan Perubahan' });

  it('layar lebar memilih armada pertama; memilih armada lain mengganti rincian', async () => {
    const { user } = open('/armada', read);
    expect(await screen.findByRole('heading', { level: 2, name: 'Bus Satu' })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: /Travel Dua/ }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Travel Dua' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Travel Dua/ })).toHaveAttribute('aria-current', 'true');
    expect(screen.getAllByRole('button', { name: /^Kursi / })).toHaveLength(3);
  });

  it('layar sempit menampilkan daftar dulu, lalu rincian dengan tautan kembali', async () => {
    const { user } = open('/armada', read, { wide: false });
    await user.click(await screen.findByRole('link', { name: /Bus Satu/ }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Bus Satu' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Travel Dua/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Semua armada' }));
    expect(await screen.findByRole('link', { name: /Travel Dua/ })).toBeInTheDocument();
  });

  it('denah: hapus kursi dan tambah baris, kapasitas dihitung, petak lain tidak bergeser', async () => {
    const { user, sent } = open('/armada/f1', { ...read, 'PUT /admin/fleets/f1/layout': (body) => ok({ ...BUS, ...body }) });
    await user.click(await screen.findByRole('button', { name: 'Kursi 1C' }));
    expect(screen.getByRole('button', { name: 'Kursi 1C' })).toHaveAttribute('aria-pressed', 'false');
    await user.click(screen.getByRole('button', { name: 'Tambah baris' }));
    expect(screen.getByText('11 kursi')).toBeInTheDocument();
    await user.click(save());
    expect(await screen.findByText('Perubahan armada disimpan')).toBeInTheDocument();
    expect(sent).toHaveLength(1);
    expect(sent[0].body.capacity).toBe(11);
    expect(sent[0].body.seats.slice(2, 4)).toEqual([{ seat_label: '1D', sort_order: 4 }, { seat_label: '2A', sort_order: 5 }]);
    expect(save()).toBeDisabled();
  });

  it('nama tersimpan tetapi denah gagal: hanya denah yang dikirim ulang', async () => {
    let down = true;
    const { user, sent } = open('/armada/f1', {
      ...read,
      'PATCH /admin/fleets/f1': (body) => ok({ ...BUS, ...body }),
      'PUT /admin/fleets/f1/layout': (body) => { if (down) { down = false; return fail(503, 'UPSTREAM_UNAVAILABLE'); } return ok({ ...BUS, ...body, name: 'Bus Baru' }); }
    });
    const name = await screen.findByLabelText('Nama');
    await user.clear(name);
    expect(save()).toBeDisabled();
    await user.type(name, 'Bus Baru');
    await user.click(screen.getByRole('button', { name: 'Kursi 2D' }));
    await user.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent('Layanan sedang tidak tersedia');
    expect(screen.getByRole('heading', { level: 2, name: 'Bus Baru' })).toBeInTheDocument();
    expect(screen.getByText('7 kursi')).toBeInTheDocument();
    await user.click(save());
    expect(await screen.findByText('Perubahan armada disimpan')).toBeInTheDocument();
    expect(sent.map((s) => s.key)).toEqual(['PATCH /admin/fleets/f1', 'PUT /admin/fleets/f1/layout', 'PUT /admin/fleets/f1/layout']);
  });

  it('batalkan mengembalikan nama dan denah; denah kosong tidak dapat disimpan', async () => {
    const { user, sent } = open('/armada/f2', read);
    await user.type(await screen.findByLabelText('Nama'), ' X');
    for (const label of ['1A', '1B', '1C']) { await user.click(screen.getByRole('button', { name: `Kursi ${label}` })); }
    expect(screen.getByText('Denah harus punya minimal 1 kursi')).toBeInTheDocument();
    expect(save()).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Batalkan' }));
    expect(screen.getByLabelText('Nama')).toHaveValue('Travel Dua');
    expect(screen.getByText('3 kursi')).toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  it('mengaktifkan armada tidak membuang perubahan denah yang belum disimpan', async () => {
    const { user, sent } = open('/armada/f2', { ...read, 'PATCH /admin/fleets/f2': (body) => ok({ ...VAN, ...body }) });
    await user.click(await screen.findByRole('button', { name: 'Kursi 1B' }));
    await user.click(screen.getByRole('button', { name: 'Aktifkan' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Aktifkan' }));
    expect(await screen.findByText('Armada diaktifkan')).toBeInTheDocument();
    expect(sent[0].body).toEqual({ status: 'ACTIVE' });
    expect(screen.getByText('2 kursi')).toBeInTheDocument();
    expect(save()).toBeEnabled();
  });

  it('tambah: denah dibuat dari jenis dan jumlah baris, lalu rinciannya dibuka', async () => {
    const { user, sent } = open('/armada', { ...read, 'POST /admin/fleets': () => ok(VAN, 201) });
    await user.click(await screen.findByRole('button', { name: 'Tambah Armada' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Kode/), 'trv-001');
    await user.type(within(dialog).getByLabelText('Nama'), 'Travel Dua');
    expect(within(dialog).getByText('32 kursi')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /Travel/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Kurangi baris' }));
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Travel Dua' })).toBeInTheDocument();
    expect(sent[0].body).toMatchObject({ fleet_code: 'TRV-001', name: 'Travel Dua', vehicle_type: 'TRAVEL', capacity: 6 });
    expect(sent[0].body.seats.map((s) => s.seat_label)).toEqual(['1A', '1B', '1C', '2A', '2B', '2C']);
  });

  it('armada tidak ditemukan', async () => {
    open('/armada/zzz', { ...read, 'GET /admin/fleets/zzz': () => fail(400, 'INVALID_ID') });
    expect(await screen.findByText('Armada tidak ditemukan')).toBeInTheDocument();
  });
});
