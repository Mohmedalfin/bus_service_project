import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { fail, jsonResponse, mockFetch, mockMatchMedia, ok } from '@travel-booking/ui/testing';
import { App } from '../App.jsx';
import { SessionProvider } from '../session/SessionProvider.jsx';

const ADMIN = { id: 'a1', email: 'admin@example.test', full_name: 'Admin Demo', phone: null, role: 'ADMIN', status: 'ACTIVE' };
const NOW = Date.parse('2026-12-26T02:00:00Z'); // Sabtu 26 Des 2026 pukul 09.00 WIB
const B1 = '9f3a77c1-0000-4000-8000-000000000001';
const B2 = '41d8c0f9-0000-4000-8000-000000000002';
const booking = (extra) => ({
  id: B1, status: 'CONFIRMED', issuance_status: 'ISSUED', schedule_id: 's1', seat_count: 2, unit_price: 150000, total_amount: 300000, currency: 'IDR', customer_id: 'c1',
  held_at: '2026-12-26T01:00:01.000Z', expires_at: '2026-12-26T01:15:01.000Z', confirmed_at: '2026-12-26T01:06:00.000Z', close_reason: null, exception_reason: null,
  created_at: '2026-12-26T01:00:00.000Z', updated_at: '2026-12-26T01:06:00.000Z', origin_city: 'Bandung', destination_city: 'Yogyakarta', departure_at: '2026-12-27T01:00:00.000Z', ...extra
});
const payment = (extra) => ({
  id: 'p1', booking_id: B1, status: 'SUCCESS', amount: 300000, currency: 'IDR', paid_at: '2026-12-26T01:05:00.000Z', verified_at: '2026-12-26T01:05:30.000Z', updated_at: '2026-12-26T01:05:30.000Z',
  provider_order_id: `BKG-${B1}`, provider_transaction_id: 'mt-1', provider_status: 'settlement', booking_expires_at: '2026-12-26T01:15:01.000Z', fact_version: 2, ...extra
});
const CASE = { id: 'k1', booking_id: B1, payment_id: 'p1', reason: 'LATE_PAYMENT', status: 'OPEN', amount: 300000, detected_at: '2026-12-26T01:20:00.000Z', updated_at: '2026-12-26T01:20:00.000Z' };
const items = ['1A', '1B'].map((seat_label, i) => ({ id: `i${i}`, schedule_seat_id: `ss${i}`, seat_label, passenger_name: `Penumpang ${'AB'[i]}` }));
const tickets = items.map((item, i) => ({ id: `t${i}`, ticket_number: `TKT-${i}`, booking_id: B1, booking_item_id: item.id, seat_label: item.seat_label, passenger_name: item.passenger_name, status: i ? 'ISSUED' : 'USED', issued_at: '2026-12-26T01:06:05.000Z', used_at: i ? null : '2026-12-26T01:50:00.000Z' }));
const detail = (extra = {}, rest = {}) => ok({ booking: { ...booking(extra), items, trip_snapshot: { origin_city: 'Bandung', destination_city: 'Yogyakarta', departure_at: '2026-12-27T01:00:00.000Z', fleet_name: 'Bus Satu' } }, payment: payment(), tickets, live_trip: null, ...rest });
// Bentuk asli: Aggregation menaruh has_more langsung di meta, Payment Service di meta.pagination.
const bookings = (data, has_more = false) => jsonResponse(200, { data, meta: { page: 1, limit: 20, has_more, sources: {} } });
const page = (data, has_more = false) => jsonResponse(200, { data, meta: { pagination: { page: 1, limit: 20, has_more } } });
const cases = (rows) => (_b, q) => page(rows.filter((c) => (!q.status || c.status === q.status) && (!q.booking_id || c.booking_id === q.booking_id)));

const BASE = {
  'GET /users/me': () => ok(ADMIN),
  'GET /admin/bookings': () => bookings([booking()]),
  [`GET /bookings/${B1}`]: () => detail(),
  'GET /admin/payments': () => page([payment()]),
  'GET /admin/payments/p1': () => ok(payment()),
  'GET /admin/payment-cases': cases([]),
  'GET /admin/payment-cases/k1': () => ok(CASE)
};
let place;
function Where() { place = useLocation(); return null; }
function open(path, routes = {}) {
  const queries = [];
  const table = { ...BASE, ...routes };
  mockMatchMedia(true, { wide: true });
  mockFetch((url, init) => {
    const { pathname, searchParams } = new URL(url, 'http://x');
    const key = `${init.method || 'GET'} ${pathname.replace('/api/v1', '')}`;
    const query = Object.fromEntries(searchParams);
    queries.push({ key, query });
    if (!table[key]) { throw new Error(`tidak ditiru: ${key}`); }
    return table[key](undefined, query);
  });
  render(<MemoryRouter initialEntries={[path]}><SessionProvider><App /><Where /></SessionProvider></MemoryRouter>);
  const asked = (key) => queries.filter((q) => q.key === `GET ${key}`).map((q) => q.query);
  return { queries, asked, user: userEvent.setup() };
}
const pick = async (user, field, option) => {
  await user.click(screen.getByRole('combobox', { name: field }));
  await user.click(screen.getByRole('option', { name: option }));
};

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  window.scrollTo = vi.fn();
  sessionStorage.setItem('tb.admin-session.v1', JSON.stringify({ accessToken: 'saved.tok.en', expiresAt: NOW + 3600000 }));
});
afterEach(() => { sessionStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('pesanan', () => {
  it('daftar tanpa batas tanggal; status dan tanggal dikirim ke server dan tersimpan di alamat', async () => {
    const { user, asked } = open('/pesanan');
    const row = (await screen.findByText('BKG-9F3A77C1')).closest('tr');
    expect(row).toHaveTextContent('Bandung ke Yogyakarta');
    expect(row).toHaveTextContent('Rp300.000');
    expect(asked('/admin/bookings')).toEqual([{ page: '1', limit: '20' }]);
    await user.click(screen.getByRole('button', { name: 'Bermasalah' }));
    await pick(user, /Tanggal dibuat/, 'Hari ini');
    await waitFor(() => expect(asked('/admin/bookings').at(-1)).toEqual({ page: '1', limit: '20', from: '2026-12-26', to: '2026-12-27', status: 'PAYMENT_EXCEPTION' }));
    expect(place.search).toBe('?status=PAYMENT_EXCEPTION&periode=hari');
    await pick(user, /Tanggal dibuat/, 'Pilih tanggal');
    await user.click(screen.getByRole('button', { name: /^Tanggal/ }));
    await user.click(screen.getByRole('button', { name: 'Rab, 23 Des 2026' }));
    await waitFor(() => expect(asked('/admin/bookings').at(-1)).toMatchObject({ from: '2026-12-23', to: '2026-12-24' }));
  });

  it('kosong: menawarkan semua pesanan; tahap menyiapkan belum punya rute dan harga', async () => {
    const creating = booking({ status: 'CREATING', total_amount: null, unit_price: null, origin_city: null, destination_city: null, departure_at: null });
    const { user, asked } = open('/pesanan?status=FAILED', { 'GET /admin/bookings': (_b, q) => bookings(q.status ? [] : [creating]) });
    await user.click(await screen.findByRole('button', { name: 'Tampilkan Semua' }));
    expect(await screen.findByText('Kursi belum ditahan')).toBeInTheDocument();
    expect(screen.getByText('Belum ada')).toBeInTheDocument();
    expect(asked('/admin/bookings').at(-1)).toEqual({ page: '1', limit: '20' });
  });

  it('pesanan baru muncul saat menu diklik lagi atau admin kembali ke jendela; pembaruan yang gagal tidak menghapus daftar', async () => {
    let answer = () => bookings([]);
    const { user, asked } = open('/pesanan', { 'GET /admin/bookings': () => answer() });
    expect(await screen.findByText('Belum ada pesanan')).toBeInTheDocument();
    answer = () => bookings([booking()]);
    await user.click(screen.getByRole('link', { name: 'Pesanan' }));
    expect(await screen.findByText('BKG-9F3A77C1')).toBeInTheDocument();
    answer = () => bookings([booking(), booking({ id: B2 })]);
    window.dispatchEvent(new Event('focus'));
    await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(3));
    answer = () => fail(503, 'UPSTREAM_UNAVAILABLE');
    window.dispatchEvent(new Event('focus'));
    await waitFor(() => expect(asked('/admin/bookings')).toHaveLength(4));
    expect(screen.getAllByRole('row')).toHaveLength(3);
    await user.click(screen.getByRole('button', { name: 'Muat ulang' }));
    expect(await screen.findByText('Daftar pesanan tidak dapat dimuat')).toBeInTheDocument();
  });

  it('gagal memuat tidak ditampilkan sebagai kosong', async () => {
    open('/pesanan', { 'GET /admin/bookings': () => fail(503, 'UPSTREAM_UNAVAILABLE') });
    expect(await screen.findByText('Daftar pesanan tidak dapat dimuat')).toBeInTheDocument();
  });

  it('rincian: penumpang, tiket, riwayat berurutan; Escape mengembalikan fokus dan saringan', async () => {
    const { user, asked } = open('/pesanan?status=CONFIRMED');
    const link = await screen.findByRole('link', { name: 'BKG-9F3A77C1' });
    await user.click(link);
    const panel = await screen.findByRole('dialog', { name: 'BKG-9F3A77C1' });
    await within(panel).findByText('Penumpang A');
    expect(panel).toContainElement(document.activeElement);
    expect(within(panel).getByText('TKT-0')).toBeInTheDocument();
    expect(within(panel).getByText('Sudah naik')).toBeInTheDocument();
    expect(within(panel).getByText('Belum naik')).toBeInTheDocument();
    const trail = within(within(panel).getByRole('region', { name: 'Riwayat' })).getAllByRole('listitem').map((li) => li.textContent);
    expect(trail).toEqual(['Pesanan dibuat26 Des, 08:00', 'Kursi ditahan26 Des, 08:00', 'Dibayar26 Des, 08:05', 'Pesanan terkonfirmasi26 Des, 08:06', '2 e-ticket terbit26 Des, 08:06', 'Kursi 1A naik26 Des, 08:50']);
    expect(within(panel).getByRole('link', { name: 'Lihat Transaksi' })).toHaveAttribute('href', '/pembayaran/transaksi/p1');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(link).toHaveFocus();
    expect(`${place.pathname}${place.search}`).toBe('/pesanan?status=CONFIRMED');
    expect(asked('/admin/bookings')).toHaveLength(1); // daftar tidak dimuat ulang
  });

  it('bermasalah: kasusnya ditautkan; tanpa tiket', async () => {
    open(`/pesanan/${B1}`, {
      [`GET /bookings/${B1}`]: () => detail({ status: 'PAYMENT_EXCEPTION', exception_reason: 'LATE_PAYMENT', confirmed_at: null, updated_at: '2026-12-26T01:20:00.000Z' }, { tickets: [] }),
      'GET /admin/payment-cases': cases([CASE, { ...CASE, id: 'k2', booking_id: B2 }])
    });
    const panel = await screen.findByRole('dialog');
    expect(await within(panel).findByRole('link', { name: 'Lihat kasus' })).toHaveAttribute('href', '/pembayaran/kasus/k1');
    expect(within(panel).getAllByText(/Dana masuk setelah batas waktu/)).toHaveLength(1);
    expect(within(panel).getAllByText('Tiket tidak terbit')).toHaveLength(2);
    expect(within(panel).getByText('Ditandai bermasalah')).toBeInTheDocument();
  });

  it('kasus gagal dimuat: rincian tetap tampil dan alasan dari pesanan tetap disebut', async () => {
    open(`/pesanan/${B1}`, {
      [`GET /bookings/${B1}`]: () => detail({ status: 'PAYMENT_EXCEPTION', exception_reason: 'HOLD_NOT_ACTIVE', confirmed_at: null }, { tickets: [] }),
      'GET /admin/payment-cases': () => fail(503, 'UPSTREAM_UNAVAILABLE')
    });
    expect(await screen.findByText('Kasus pembayaran tidak dapat dimuat')).toBeInTheDocument();
    expect(screen.getByText('Sistem mencatat alasan HOLD_NOT_ACTIVE.')).toBeInTheDocument();
    expect(screen.getByText('Penumpang A')).toBeInTheDocument();
  });

  it('gagal dibuat: tanpa perjalanan dan transaksi, tidak menanyakan kasus', async () => {
    const { asked } = open(`/pesanan/${B1}`, { [`GET /bookings/${B1}`]: () => detail({ status: 'FAILED', close_reason: 'CREATE_FAILURE', total_amount: null, held_at: null, confirmed_at: null, trip_snapshot: null }, { payment: null, tickets: [] }) });
    const panel = await screen.findByRole('dialog');
    expect(await within(panel).findByText('Belum ada transaksi')).toBeInTheDocument();
    expect(within(panel).getByText('Kursi gagal ditahan')).toBeInTheDocument();
    expect(asked('/admin/payment-cases').some((q) => q.booking_id)).toBe(false);
  });

  it('tidak ditemukan: tanpa tombol coba lagi, dan panel tetap dapat ditutup', async () => {
    const { user } = open(`/pesanan/${B2}`, { [`GET /bookings/${B2}`]: () => fail(404, 'NOT_FOUND') });
    const panel = await screen.findByRole('dialog', { name: 'BKG-41D8C0F9' });
    expect(await within(panel).findByText('Pesanan tidak ditemukan')).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Coba Lagi' })).not.toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Tutup' }));
    expect(place.pathname).toBe('/pesanan');
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
  });
});

describe('pembayaran', () => {
  it('transaksi: tanggal dikirim sebagai instan UTC, halaman berikutnya tersedia', async () => {
    const { user, asked } = open('/pembayaran?periode=7', { 'GET /admin/payments': () => page([payment(), payment({ id: 'p2', booking_id: B2, paid_at: null, status: 'UNKNOWN', provider_status: null })], true) });
    expect((await screen.findByText('BKG-9F3A77C1')).closest('tr')).toHaveTextContent('settlement');
    expect(screen.getByText('BKG-41D8C0F9').closest('tr')).toHaveTextContent('Belum dibayar');
    expect(asked('/admin/payments')[0]).toEqual({ page: '1', limit: '20', from: '2026-12-19T17:00:00.000Z', to: '2026-12-26T17:00:00.000Z' });
    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));
    await waitFor(() => expect(asked('/admin/payments').at(-1).page).toBe('2'));
    await pick(user, /^Status/, 'Belum pasti');
    await waitFor(() => expect(asked('/admin/payments').at(-1)).toMatchObject({ page: '1', status: 'UNKNOWN' }));
  });

  it('berhasil tanpa waktu bayar tidak ditulis belum dibayar', async () => {
    open('/pembayaran/transaksi/p1', { 'GET /admin/payments': () => page([]), 'GET /admin/payments/p1': () => ok(payment({ paid_at: null })) });
    const panel = await screen.findByRole('dialog', { name: 'Transaksi' });
    expect(await within(panel).findByText('Waktunya belum pasti')).toBeInTheDocument();
    expect(within(panel).getByText(`BKG-${B1}`)).toBeInTheDocument();
  });

  it('kasus: jumlah terbuka di menu dan tab, tanpa batas tanggal, dan hanya baca', async () => {
    const rows = [CASE, { ...CASE, id: 'k2', booking_id: B2, reason: 'AMOUNT_MISMATCH', status: 'NEEDS_REVIEW' }, { ...CASE, id: 'k3', status: 'RESOLVED' }];
    const { user, asked, queries } = open('/pembayaran', { 'GET /admin/payment-cases': cases(rows) });
    expect(await screen.findByRole('link', { name: /^Pembayaran ?, 2 kasus terbuka$/ })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Kasus (2)' }));
    await user.click(await screen.findByRole('link', { name: 'Nominal tidak cocok' }).then(() => screen.getAllByRole('link', { name: 'Pembayaran terlambat' })[0]));
    expect(asked('/admin/payment-cases')).toContainEqual({ page: '1', limit: '20' });
    const panel = await screen.findByRole('dialog', { name: 'Pembayaran terlambat' });
    expect(within(panel).getByText(/Halaman ini hanya untuk melihat/)).toBeInTheDocument();
    expect(within(panel).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Tutup']);
    await user.click(within(panel).getByRole('link', { name: 'BKG-9F3A77C1' }));
    expect(await screen.findByRole('dialog', { name: 'BKG-9F3A77C1' })).toContainElement(document.activeElement);
    expect(queries.every((q) => q.key.startsWith('GET'))).toBe(true);
  });

  it('jumlah kasus tidak diketahui: menu tanpa angka, bukan nol', async () => {
    open('/pembayaran', { 'GET /admin/payment-cases': () => fail(503, 'UPSTREAM_UNAVAILABLE') });
    await screen.findByText('BKG-9F3A77C1');
    expect(screen.getByRole('link', { name: 'Pembayaran' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Kasus' })).toBeInTheDocument();
  });

  it('tab tidak dikenal menjadi halaman tidak ditemukan', async () => {
    open('/pembayaran/lain');
    expect(await screen.findByText(/tidak ditemukan/i)).toBeInTheDocument();
  });
});
