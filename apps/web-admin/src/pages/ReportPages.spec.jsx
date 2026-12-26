import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { fail, jsonResponse, mockFetch, mockMatchMedia, ok } from '@travel-booking/ui/testing';
import { App } from '../App.jsx';
import { SessionProvider } from '../session/SessionProvider.jsx';
import { dashboardData } from '../testing/dashboard.js';

const ADMIN = { id: 'a1', email: 'admin@example.test', full_name: 'Admin Demo', phone: null, role: 'ADMIN', status: 'ACTIVE' };
const NOW = Date.parse('2026-12-26T02:00:00Z'); // Sabtu 26 Des 2026 pukul 09.00 WIB
const CASE = { id: 'k1', booking_id: '9f3a77c1-0000-4000-8000-000000000001', payment_id: 'p1', reason: 'LATE_PAYMENT', status: 'OPEN', amount: 300000, detected_at: '2026-12-26T01:20:00.000Z' };
const trip = (id, departure_at, status, extra) => ({
  schedule_id: id, route_id: 'r1', fleet_id: 'f1', fleet_name: 'Bus Satu', fleet_code: 'BUS-01', origin_city: 'Bandung', destination_city: 'Yogyakarta', boarding_point: 'Leuwi Panjang',
  departure_at, arrival_at: '2026-12-28T00:00:00.000Z', capacity: 40, available_seats: 10, unit_price: 100000, status, ...extra
});
const page = (data, has_more = false) => jsonResponse(200, { data, meta: { pagination: { page: 1, limit: 100, has_more } } });

const BASE = {
  '/users/me': () => ok(ADMIN),
  '/admin/dashboard': () => dashboardData(),
  '/admin/schedules': () => page([]),
  '/admin/routes': () => page([{ id: 'r1', route_code: 'BDG-YOG' }]),
  '/admin/payment-cases': () => page([])
};
let place;
let run = 0;
function Where() { place = useLocation(); return null; }
function open(path, routes = {}) {
  const queries = [];
  const table = { ...BASE, ...routes };
  mockMatchMedia(true, { wide: true });
  mockFetch((url) => {
    const { pathname, searchParams } = new URL(url, 'http://x');
    const key = pathname.replace('/api/v1', '');
    const query = Object.fromEntries(searchParams);
    queries.push({ key, query });
    return table[key](query);
  });
  render(<MemoryRouter initialEntries={[path]}><SessionProvider><App /><Where /></SessionProvider></MemoryRouter>);
  return { user: userEvent.setup(), asked: (key) => queries.filter((q) => q.key === key).map((q) => q.query) };
}

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  window.scrollTo = vi.fn();
  run += 1; // token baru setiap uji: laporan yang tersimpan milik satu sesi
  sessionStorage.setItem('tb.admin-session.v1', JSON.stringify({ accessToken: `saved.tok.${run}`, expiresAt: NOW + 3600000 }));
});
afterEach(() => { sessionStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const region = (name) => screen.findByRole('region', { name });
const figure = (label) => screen.getByText(label, { selector: '.figures dt' }).closest('div');

describe('ringkasan', () => {
  it('angka hari ini, keberangkatan hari ini, dan hal yang perlu ditangani', async () => {
    const { asked } = open('/', {
      '/admin/dashboard': () => dashboardData({ metrics: { payment_gross_idr: 1250000, booking_created: 12, seats_sold: 9, booking_status_breakdown: { CONFIRMED: 8, EXPIRED: 4 } } }),
      '/admin/schedules': () => page([
        trip('s1', '2026-12-26T01:00:00.000Z', 'DEPARTED'), trip('s2', '2026-12-26T05:00:00.000Z', 'PUBLISHED'), trip('s3', '2026-12-26T06:00:00.000Z', 'CANCELLED'),
        trip('s4', '2026-12-26T23:00:00.000Z', 'DRAFT'), trip('s5', '2026-12-27T01:00:00.000Z', 'PUBLISHED')
      ]),
      '/admin/payment-cases': ({ status }) => page(status === 'OPEN' ? [CASE] : [])
    });
    const today = await region('Keberangkatan hari ini');
    await within(today).findByText('12:00');
    expect(within(today).getAllByRole('link', { name: /Bandung/ }).map((a) => a.getAttribute('href'))).toEqual(['/jadwal/s1', '/jadwal/s2']);
    expect(within(today).getByText('Sekarang 09:00').closest('li').nextSibling).toHaveTextContent('12:00');
    expect(within(today).getAllByText('30 dari 40 terisi')).toHaveLength(2);
    const todo = await region('Perlu ditangani');
    expect(within(todo).getByRole('link', { name: /Draf berangkat besok 06:00/ })).toHaveAttribute('href', '/jadwal/s4');
    expect(await within(todo).findByRole('link', { name: /Pembayaran terlambat.*BKG-9F3A77C1, Rp300\.000/ })).toHaveAttribute('href', '/pembayaran/kasus/k1');
    expect(figure('Pembayaran terverifikasi')).toHaveTextContent('Rp1.250.000');
    expect(figure('Pesanan dibuat')).toHaveTextContent('12');
    const status = await region('Status pesanan dibuat');
    expect(within(status).getAllByRole('term').map((dt) => dt.textContent)).toEqual(['Terkonfirmasi', 'Kedaluwarsa']);
    expect(asked('/admin/dashboard')).toEqual([{ from: '2026-12-26', to: '2026-12-27' }]);
    expect(asked('/admin/schedules')).toEqual([{ page: '1', limit: '100', from: '2026-12-25T17:00:00.000Z', to: '2026-12-27T14:00:00.000Z' }]);
  });

  it('periode tersimpan di alamat; muat ulang meminta semua bagian lagi', async () => {
    const { user, asked } = open('/');
    await user.click(await screen.findByRole('button', { name: '7 hari' }));
    expect(place.search).toBe('?periode=7');
    await waitFor(() => expect(asked('/admin/dashboard').at(-1)).toEqual({ from: '2026-12-20', to: '2026-12-27' }));
    expect(await screen.findByText('Belum ada pesanan pada periode ini.')).toBeInTheDocument();
    expect(screen.getByText('Tidak ada keberangkatan hari ini')).toBeInTheDocument();
    expect(screen.getByText(/Tidak ada draf yang segera berangkat/)).toBeInTheDocument();
    const before = ['/admin/dashboard', '/admin/schedules', '/admin/payment-cases'].map((key) => asked(key).length);
    await user.click(screen.getByRole('button', { name: 'Muat ulang' }));
    await waitFor(() => expect(['/admin/dashboard', '/admin/schedules', '/admin/payment-cases'].map((key) => asked(key).length)).toEqual([before[0] + 1, before[1] + 1, before[2] + 2]));
  });

  it('sumber yang gagal disebut dan angkanya "Tidak tersedia", bukan nol', async () => {
    open('/', { '/admin/dashboard': () => dashboardData({ metrics: { seats_sold: 5 }, down: ['payment', 'booking'] }) });
    expect(await screen.findByText('Data pesanan dan pembayaran sedang tidak tersedia. Angka lain tetap berlaku.')).toBeInTheDocument();
    expect(figure('Pembayaran terverifikasi')).toHaveTextContent(/Tidak tersedia$/);
    expect(figure('Terkonfirmasi')).toHaveTextContent(/Tidak tersedia$/);
    expect(figure('Kursi terjual')).toHaveTextContent('5');
    expect(figure('Tiket terbit')).toHaveTextContent('0');
    expect(within(await region('Status pesanan dibuat')).getByText('Tidak tersedia')).toBeInTheDocument();
  });

  it('kegagalan satu bagian tidak menutup bagian lain', async () => {
    open('/', { '/admin/dashboard': () => fail(503, 'UPSTREAM_UNAVAILABLE'), '/admin/payment-cases': () => fail(503, 'UPSTREAM_UNAVAILABLE'), '/admin/schedules': () => page([trip('s4', '2026-12-26T23:00:00.000Z', 'DRAFT')]) });
    expect(await screen.findByText('Angka ringkasan tidak dapat dimuat')).toBeInTheDocument();
    const todo = await region('Perlu ditangani');
    expect(await within(todo).findByText('Kasus pembayaran tidak dapat dimuat')).toBeInTheDocument();
    expect(within(todo).getByRole('link', { name: /Draf berangkat besok/ })).toBeInTheDocument();
    expect(within(todo).queryByText(/Tidak ada draf/)).not.toBeInTheDocument();
  });

  it('kasus yang banyak diringkas dengan tautan ke daftarnya', async () => {
    open('/', { '/admin/payment-cases': ({ status }) => page(status === 'OPEN' ? Array.from({ length: 5 }, (_, i) => ({ ...CASE, id: `k${i}` })) : []) });
    const todo = await region('Perlu ditangani');
    expect(await within(todo).findByRole('link', { name: 'Lihat semua 5 kasus' })).toHaveAttribute('href', '/pembayaran/kasus');
    expect(within(todo).getAllByRole('link', { name: /Pembayaran terlambat/ })).toHaveLength(3);
  });
});

describe('laporan', () => {
  // Setiap hari: 2 pesanan dan Rp100.000; periode pembanding (lebih dari sehari): 40 pesanan.
  const daily = ({ from, to }) => dashboardData({
    metrics: Date.parse(to) - Date.parse(from) > 86400000 ? { booking_created: 40, payment_gross_idr: 4000000 } : { booking_created: 2, payment_gross_idr: 100000, payment_cases_open: 3, booking_status_breakdown: { CONFIRMED: 1, EXPIRED: 1 } }
  });
  const trips = ({ status }) => page(status === 'COMPLETED' ? [trip('s1', '2026-11-03T01:00:00.000Z', 'COMPLETED')] : []);
  const sheet = async (name = 'Pratinjau laporan November 2026') => region(name);
  const saveButton = () => screen.getByRole('button', { name: 'Simpan PDF' });
  const row = (table, name) => within(table).getByRole('row', { name: new RegExp(`^${name}`) });

  it('bulanan: jumlah dari API, pembanding, kinerja, dan nama file saat dicetak', async () => {
    const { user, asked } = open('/laporan', { '/admin/dashboard': daily, '/admin/schedules': trips });
    const paper = await sheet();
    expect(within(paper).getAllByRole('article')).toHaveLength(2);
    const [summary, detail, routes, fleets] = within(paper).getAllByRole('table');
    expect(row(summary, 'Pesanan dibuat')).toHaveTextContent('Pesanan dibuat6040+50%');
    expect(row(detail, 'Jumlah')).toHaveTextContent('Rp3.000.000');
    expect(row(routes, 'Bandung ke Yogyakarta')).toHaveTextContent('Bandung ke YogyakartaBDG-YOG1304075%Rp3.000.000');
    expect(row(fleets, 'Bus Satu')).toHaveTextContent('BUS-01');
    expect(paper).toHaveTextContent('Masih terbuka saat laporan dibuat3');
    expect(paper).toHaveTextContent('oleh Admin Demo');
    expect(paper).not.toHaveTextContent('Pembayaran tanpa waktu pasti');
    expect(asked('/admin/dashboard')).toHaveLength(31);
    expect(asked('/admin/schedules').map((q) => q.status)).toEqual(['DEPARTED', 'COMPLETED']);
    expect(asked('/admin/schedules')[0]).toMatchObject({ from: '2026-10-31T17:00:00.000Z', to: '2026-11-30T17:00:00.000Z' });

    let printed;
    window.print = vi.fn(() => { printed = document.title; });
    await user.click(saveButton());
    expect(printed).toBe('laporan-bulanan-2026-11');
    act(() => { window.dispatchEvent(new Event('afterprint')); });
    expect(document.title).toBe('Laporan · Admin NusaTrans');
  });

  it('paling banyak empat permintaan bersamaan; periode selesai tidak diminta lagi kecuali dimuat ulang', async () => {
    let active = 0;
    let most = 0;
    const slow = async (query) => {
      active += 1; most = Math.max(most, active);
      await new Promise((resolve) => { setTimeout(resolve, 1); });
      active -= 1;
      return daily(query);
    };
    const { user, asked } = open('/laporan', { '/admin/dashboard': slow, '/admin/schedules': trips });
    await sheet();
    expect(most).toBe(4);
    await user.click(screen.getByRole('button', { name: 'Okt 2026' }));
    await sheet('Pratinjau laporan Oktober 2026');
    expect(asked('/admin/dashboard')).toHaveLength(63);
    await user.click(screen.getByRole('button', { name: 'Nov 2026' }));
    await sheet();
    expect(asked('/admin/dashboard')).toHaveLength(63);
    await user.click(screen.getByRole('button', { name: 'Muat ulang laporan' }));
    await waitFor(() => expect(asked('/admin/dashboard')).toHaveLength(94));
  });

  it('bulan berjalan: catatan di dalam dokumen, pembanding jumlah hari yang sama, bulan mendatang tidak dapat dipilih', async () => {
    const { asked, user } = open('/laporan?bulan=2026-12', { '/admin/dashboard': (q) => (q.from < '2026-12' ? daily(q) : dashboardData({ metrics: { booking_created: 1, payment_success_time_unknown: 2 } })), '/admin/schedules': trips });
    const paper = await sheet('Pratinjau laporan Desember 2026');
    expect(paper).toHaveTextContent('Periode masih berjalan. Angka dihitung sampai 26 Des 2026, 09:00 WIB');
    expect(paper).toHaveTextContent('Pembandingnya 1–26 Nov 2026');
    expect(paper).toHaveTextContent('Pembayaran tanpa waktu pasti2');
    expect(asked('/admin/dashboard')[0]).toEqual({ from: '2026-11-01', to: '2026-11-27' });
    expect(asked('/admin/dashboard')).toHaveLength(27);
    expect(screen.getByRole('button', { name: 'Tahun berikutnya' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Tahun sebelumnya' }));
    await waitFor(() => expect(place.search).toBe('?bulan=2025-12'));
    expect(screen.getByRole('button', { name: 'Jan 2025' })).toBeEnabled();
  });

  it('tahunan: dua belas bulan', async () => {
    const { user, asked } = open('/laporan', { '/admin/dashboard': daily, '/admin/schedules': trips });
    await sheet();
    await user.click(screen.getByRole('button', { name: 'Tahunan' }));
    const paper = await sheet('Pratinjau laporan Tahun 2026');
    expect(place.search).toBe('?tahun=2026');
    expect(within(paper).getAllByRole('table')[1].querySelectorAll('tbody tr')).toHaveLength(12);
    expect(asked('/admin/dashboard').slice(31)).toHaveLength(13);
    expect(screen.queryByRole('group', { name: 'Bulan' })).not.toBeInTheDocument();
  });

  it('periode sebelumnya kosong: tanpa kolom selisih', async () => {
    open('/laporan', { '/admin/dashboard': ({ from }) => dashboardData({ metrics: from < '2026-11' ? {} : { booking_created: 1 } }), '/admin/schedules': trips });
    const paper = await sheet();
    expect(within(within(paper).getAllByRole('table')[0]).getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Ringkasan', 'Nov']);
    expect(paper).toHaveTextContent('Belum ada data Okt 2026 untuk dibandingkan');
  });

  it('periode kosong: tidak ada dokumen dan PDF tidak dapat disimpan', async () => {
    open('/laporan');
    expect(await screen.findByText('Belum ada data November 2026')).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });

  it.each([
    ['satu sumber tidak tersedia', { '/admin/dashboard': (q) => (q.from === '2026-11-17' ? dashboardData({ down: ['payment'] }) : daily(q)), '/admin/schedules': trips }, 'Sebagian data sedang tidak tersedia'],
    ['daftar jadwal gagal', { '/admin/dashboard': daily, '/admin/schedules': ({ status }) => (status === 'COMPLETED' ? fail(503, 'UPSTREAM_UNAVAILABLE') : page([])) }, 'Layanan sedang tidak tersedia'],
    ['batas permintaan', { '/admin/dashboard': () => fail(429, 'RATE_LIMITED', 'x', {}, { 'retry-after': '20' }), '/admin/schedules': trips }, 'dalam 20 detik']
  ])('%s: laporan tidak ditampilkan sebagian', async (_name, routes, text) => {
    open('/laporan', routes);
    expect(await screen.findByText('Laporan belum lengkap')).toBeInTheDocument();
    expect(screen.getByText(new RegExp(text))).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });
});
