import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { fail, jsonResponse, loginData, mockFetch, mockMatchMedia, ok } from '@travel-booking/ui/testing';
import { App } from './App.jsx';
import { SessionProvider } from './session/SessionProvider.jsx';

const KEY = 'tb.operator-session.v1';
const USER = { id: 'o1', email: 'petugas@example.test', full_name: 'Joko Santoso', phone: null, role: 'OPERATOR', status: 'ACTIVE' };
const NOW = Date.parse('2026-12-26T05:20:00Z'); // Sabtu 12:20 WIB
const trip = (id, departure, extra = {}) => ({
  schedule_id: id, origin_city: 'Surabaya', destination_city: 'Jakarta', boarding_point: 'Terminal Purabaya', dropping_point: 'Terminal Pulo Gebang',
  fleet_code: 'BUS-07', fleet_name: 'Eksekutif 07', vehicle_type: 'BUS', departure_at: departure, arrival_at: departure, status: 'PUBLISHED', ...extra
});
const TRIPS = [
  trip('s0', '2026-12-26T01:00:00Z', { destination_city: 'Malang', status: 'DEPARTED' }),
  trip('s1', '2026-12-26T06:00:00Z'),
  trip('s2', '2026-12-26T10:00:00Z', { destination_city: 'Yogyakarta' }),
  trip('s3', '2026-12-26T17:30:00Z', { destination_city: 'Solo' }) // 27 Des 00:30 WIB
];

const save = (expiresIn = 28800000) => sessionStorage.setItem(KEY, JSON.stringify({ accessToken: 'saved.tok.en', expiresAt: Date.now() + expiresIn }));
const open = (path = '/') => render(<MemoryRouter initialEntries={[path]}><SessionProvider><App /></SessionProvider></MemoryRouter>);
const server = (duties) => mockFetch((url) => (url.includes('/manifest') ? ok([]) : url.includes('/operator/schedules') ? duties(new URL(url, 'http://x')) : ok(USER)));
const loginHeading = () => screen.findByRole('heading', { level: 1, name: /Masuk sebagai Petugas/ });

beforeEach(() => {
  sessionStorage.clear();
  mockMatchMedia(true, { wide: false });
  vi.useFakeTimers({ shouldAdvanceTime: true, now: NOW });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function submit() {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await loginHeading();
  await user.type(screen.getByLabelText('Email'), ' Petugas@Example.test ');
  await user.type(screen.getByLabelText('Kata sandi'), 'kata sandi uji');
  await user.click(screen.getByRole('button', { name: 'Masuk' }));
}

describe('masuk (O1)', () => {
  it('petugas masuk, token memakai kunci sendiri, lalu Tugas saya terbuka', async () => {
    const fetchFn = mockFetch((url) => ok(url.includes('/auth/login') ? loginData(USER) : []));
    open();
    await submit();
    expect(await screen.findByRole('heading', { level: 1, name: 'Tugas saya Sabtu, 26 Desember' })).toBeInTheDocument();
    expect(JSON.parse(fetchFn.mock.calls[0][1].body)).toEqual({ email: 'petugas@example.test', password: 'kata sandi uji' });
    expect(Object.keys(sessionStorage)).toEqual([KEY]);
  });

  it.each(['CUSTOMER', 'ADMIN'])('akun %s ditolak dan tokennya tidak disimpan', async (role) => {
    mockFetch(() => ok(loginData({ ...USER, role })));
    open();
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('hanya untuk akun petugas');
    expect(sessionStorage.length).toBe(0);
  });

  it('tamu dialihkan ke Masuk tanpa memanggil API', async () => {
    const fetchFn = server(() => ok([]));
    open('/jadwal/s1');
    expect(await loginHeading()).toBeInTheDocument();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('sesi habis: langsung ke Masuk dengan isian kosong', async () => {
    save(5000);
    server(() => ok([]));
    open();
    await screen.findByText('Belum ada tugas');
    await act(async () => { await vi.advanceTimersByTimeAsync(5100); });
    expect(await loginHeading()).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveValue('');
    expect(screen.queryByText(/Sesi Anda berakhir/)).not.toBeInTheDocument();
    expect(sessionStorage.length).toBe(0);
  });

  it('keluar setelah dikonfirmasi', async () => {
    save();
    server(() => ok([]));
    open();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('button', { name: 'Menu akun Joko Santoso' }));
    expect(screen.getByText('petugas@example.test')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keluar' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Keluar' }));
    expect(await loginHeading()).toBeInTheDocument();
    expect(sessionStorage.length).toBe(0);
  });
});

describe('menu akun', () => {
  it('Keluar hanya ada di dalam menu; Escape menutup dan fokus kembali ke tombolnya', async () => {
    save();
    server(() => ok([]));
    open();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const button = await screen.findByRole('button', { name: /^Menu akun/ });
    expect(screen.queryByRole('button', { name: 'Keluar' })).not.toBeInTheDocument();
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: 'Keluar' })).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });
});

describe('tugas saya (O2)', () => {
  beforeEach(() => save());

  it('dialog keluar yang terbuka tidak hilang saat tugas selesai dimuat', async () => {
    let answer;
    server(() => new Promise((resolve) => { answer = () => resolve(ok([])); }));
    open();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('button', { name: /^Menu akun/ }));
    await user.click(screen.getByRole('button', { name: 'Keluar' }));
    await act(async () => answer());
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('jumlah penumpang hanya tampil bila berhasil dimuat', async () => {
    let manifest = () => fail(503, 'UPSTREAM_UNAVAILABLE');
    mockFetch((url) => (url.includes('/manifest') ? manifest() : url.includes('/operator/') ? ok(TRIPS) : ok(USER)));
    open();
    const now = await screen.findByRole('article');
    expect(now).not.toHaveTextContent(/dari \d+ naik/);
    expect(within(now).getByRole('link', { name: 'Mulai pindai' })).toHaveAttribute('href', '/jadwal/s1/pindai');
    manifest = () => ok([{ ticket_number: 'T1', seat_label: '1A', passenger_name: 'A', status: 'USED', checked_in_at: '2026-12-26T05:10:00Z' }]);
    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    expect(now).toHaveTextContent('1 dari 1 naik');
    manifest = () => ok([]);
    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    expect(now).toHaveTextContent('Belum ada penumpang');
  });

  it('yang check-in-nya dibuka di atas, sisanya per hari WIB, yang sudah berangkat paling bawah', async () => {
    const fetchFn = server(() => ok(TRIPS));
    open();
    const now = await screen.findByRole('article', { name: 'Surabaya ke Jakarta, check-in dibuka' });
    expect(now).toHaveTextContent('13:00');
    expect(now).toHaveTextContent('Tutup 40 menit lagi');
    const today = within(screen.getByRole('region', { name: 'Hari ini' })).getAllByRole('listitem');
    expect(today.map((li) => li.querySelector('b').textContent)).toEqual(['17:00', '08:00']);
    expect(today[0]).toHaveTextContent('Check-in dibuka 16:00');
    expect(today[1]).toHaveTextContent('Sudah berangkat');
    expect(screen.getByRole('region', { name: 'Besok' })).toHaveTextContent('00:30');
    const url = new URL(fetchFn.mock.calls.find(([u]) => u.includes('/operator/'))[0], 'http://x');
    expect(url.searchParams.get('from')).toBe('2026-12-26T00:00:00+07:00');
  });

  it('check-in berpindah sendiri: dibuka 60 menit sebelum berangkat, ditutup saat berangkat', async () => {
    server(() => ok([trip('s2', '2026-12-26T06:21:00Z')]));
    open();
    await screen.findByText(/Check-in dibuka 12:21/);
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(screen.getByRole('article')).toHaveTextContent('Tutup 60 menit lagi');
    await act(async () => { await vi.advanceTimersByTimeAsync(3600000 - 60000); });
    expect(screen.getByRole('article')).toHaveTextContent('Tutup 1 menit lagi');
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(screen.getByRole('listitem')).toHaveTextContent('Sudah berangkat');
  });

  it('semua halaman dimuat', async () => {
    server((url) => (url.searchParams.get('page') === '1'
      ? jsonResponse(200, { data: [TRIPS[2]], meta: { pagination: { page: 1, limit: 100, has_more: true } } })
      : jsonResponse(200, { data: [TRIPS[3]], meta: { pagination: { page: 2, limit: 100, has_more: false } } })));
    open();
    expect(await screen.findAllByRole('listitem')).toHaveLength(2);
  });

  it('penugasan baru muncul sendiri; pembaruan yang gagal tidak menghapus daftar', async () => {
    let answer = () => ok([]);
    server(() => answer());
    open();
    await screen.findByText('Belum ada tugas');
    answer = () => ok([TRIPS[2]]);
    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    expect(await screen.findByText('Surabaya ke Yogyakarta')).toBeInTheDocument();
    answer = () => fail(503, 'UPSTREAM_UNAVAILABLE');
    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    expect(screen.getByText('Surabaya ke Yogyakarta')).toBeInTheDocument();
  });

  it('gagal dimuat: sebabnya ditulis dan dapat dicoba lagi', async () => {
    let answer = () => fail(503, 'UPSTREAM_UNAVAILABLE');
    server(() => answer());
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent('Layanan sedang tidak tersedia');
    expect(screen.queryByText('Belum ada tugas')).not.toBeInTheDocument();
    answer = () => ok([TRIPS[2]]);
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('button', { name: 'Muat ulang' }));
    expect(await screen.findByText('Surabaya ke Yogyakarta')).toBeInTheDocument();
  });
});
