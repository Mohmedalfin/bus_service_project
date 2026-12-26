import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { fail, loginData, mockFetch, mockMatchMedia, ok } from '@travel-booking/ui/testing';
import { App } from './App.jsx';
import { SCREENS } from './config/screens.js';
import { SessionProvider } from './session/SessionProvider.jsx';
import { dashboardData } from './testing/dashboard.js';

const KEY = 'tb.admin-session.v1';
const ADMIN = { id: 'a1', email: 'admin@example.test', full_name: 'Admin Demo', phone: null, role: 'ADMIN', status: 'ACTIVE' };

const save = (expiresIn = 60000) => sessionStorage.setItem(KEY, JSON.stringify({ accessToken: 'saved.tok.en', expiresAt: Date.now() + expiresIn }));
function open(path = '/', { wide = true } = {}) {
  mockMatchMedia(true, { wide });
  return render(<MemoryRouter initialEntries={[path]}><SessionProvider><App /></SessionProvider></MemoryRouter>);
}
// PUB-03 untuk sesi, data kosong untuk isi layar (diuji di spec masing-masing layar).
function signedIn(url) {
  if (url.includes('/admin/dashboard')) { return dashboardData(); }
  return ok(url.includes('/admin/') ? [] : ADMIN);
}
const loginHeading = () => screen.findByRole('heading', { level: 1, name: /Masuk sebagai Admin/ });
async function submit(email = 'admin@example.test', password = 'kata sandi uji') {
  const user = userEvent.setup();
  await loginHeading();
  if (email) { await user.type(screen.getByLabelText('Email'), email); }
  if (password) { await user.type(screen.getByLabelText('Kata sandi'), password); }
  await user.click(screen.getByRole('button', { name: 'Masuk' }));
  return user;
}

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('masuk (A1)', () => {
  it('admin masuk, token tersimpan dengan kunci admin, lalu kembali ke layar yang dituju', async () => {
    const fetchFn = mockFetch(() => ok(loginData(ADMIN)));
    open('/jadwal');
    await submit(' Admin@Example.test ');
    expect(await screen.findByRole('heading', { level: 1, name: 'Jadwal' })).toBeInTheDocument();
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('/api/v1/auth/login');
    expect(JSON.parse(init.body)).toEqual({ email: 'admin@example.test', password: 'kata sandi uji' });
    expect(Object.keys(sessionStorage)).toEqual([KEY]);
    expect(Object.keys(JSON.parse(sessionStorage.getItem(KEY)))).toEqual(['accessToken', 'expiresAt']);
    expect(localStorage.length).toBe(0);
  });

  it.each(['CUSTOMER', 'OPERATOR'])('akun %s ditolak dan tokennya tidak disimpan', async (role) => {
    mockFetch(() => ok(loginData({ ...ADMIN, role })));
    open('/');
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('hanya untuk akun admin');
    expect(sessionStorage.length).toBe(0);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('kredensial salah: pesan sama untuk email maupun kata sandi, isian tidak dikosongkan', async () => {
    mockFetch(() => fail(401, 'INVALID_CREDENTIALS'));
    open('/masuk');
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Email atau kata sandi tidak sesuai.');
    expect(screen.getByLabelText('Email')).toHaveValue('admin@example.test');
  });

  it('isian kosong diperiksa tanpa memanggil server dan fokus ke isian pertama', async () => {
    const fetchFn = mockFetch(() => ok({}));
    open('/masuk');
    await submit('', '');
    expect(screen.getByText('Email wajib diisi.')).toBeInTheDocument();
    expect(screen.getByText('Kata sandi wajib diisi.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Email')).toHaveFocus());
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it.each([
    [() => fail(429, 'RATE_LIMITED', 'x', {}, { 'retry-after': '30' }), 'dalam 30 detik'],
    [() => fail(503, 'UPSTREAM_UNAVAILABLE'), 'Layanan sedang tidak tersedia'],
    [() => { throw new TypeError('Failed to fetch'); }, 'Tidak dapat terhubung ke server']
  ])('gangguan server ditampilkan sebagai pesan yang dapat ditindaklanjuti', async (handler, text) => {
    mockFetch(handler);
    open('/masuk');
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });
});

describe('perlindungan rute', () => {
  it.each([...SCREENS.map((s) => s.path), '/tidak-ada'])('tamu di %s dialihkan ke Masuk tanpa memanggil API', async (path) => {
    const fetchFn = mockFetch(signedIn);
    open(path);
    expect(await loginHeading()).toBeInTheDocument();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('sesi tersimpan milik non-admin dibuang', async () => {
    save();
    mockFetch(() => ok({ ...ADMIN, role: 'OPERATOR' }));
    open('/');
    expect(await loginHeading()).toBeInTheDocument();
    expect(sessionStorage.length).toBe(0);
  });

  it('sesi aplikasi pelanggan tidak dipakai', async () => {
    sessionStorage.setItem('tb.session.v1', JSON.stringify({ accessToken: 'c', expiresAt: Date.now() + 60000 }));
    const fetchFn = mockFetch(signedIn);
    open('/');
    expect(await loginHeading()).toBeInTheDocument();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('token kedaluwarsa: kembali ke Masuk dengan pemberitahuan', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    save(5000);
    mockFetch(signedIn);
    open('/armada');
    await screen.findByRole('heading', { level: 1, name: 'Armada' });
    await act(async () => { await vi.advanceTimersByTimeAsync(5100); });
    expect(await loginHeading()).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Sesi Anda berakhir');
    expect(sessionStorage.length).toBe(0);
  });

  it('perangkat tidur melewati batas sesi: begitu halaman dilihat lagi langsung ke Masuk', async () => {
    save(60000);
    mockFetch(signedIn);
    open('/armada');
    await screen.findByRole('heading', { level: 1, name: 'Armada' });
    const later = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61000);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    later.mockRestore();
    expect(await loginHeading()).toBeInTheDocument();
  });

  it('isian masuk terkunci sampai disentuh supaya browser tidak mengisinya sendiri', async () => {
    mockFetch(signedIn);
    open('/masuk');
    await loginHeading();
    for (const label of ['Email', 'Kata sandi']) {
      const input = screen.getByLabelText(label);
      expect(input).toHaveValue('');
      expect(input).toHaveAttribute('readonly');
      await userEvent.click(input);
      expect(input).not.toHaveAttribute('readonly');
    }
  });
});

describe('rangka', () => {
  beforeEach(() => save());

  it.each(SCREENS)('$label: menu aktif dan judul dokumen', async ({ path, label }) => {
    mockFetch(signedIn);
    open(path);
    expect(await screen.findByRole('heading', { level: 1, name: label })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Navigasi utama' });
    expect(within(nav).getAllByRole('link')).toHaveLength(8);
    expect(within(nav).getAllByRole('link', { current: 'page' }).map((a) => a.textContent)).toEqual([label]);
    expect(document.title).toBe(`${label} · Admin NusaTrans`);
  });

  it('server mati saat muat ulang: alasannya disebut dan sesi tidak dibuang', async () => {
    save();
    mockFetch(() => fail(503, 'UPSTREAM_UNAVAILABLE'));
    open('/rute');
    await loginHeading();
    expect(screen.getByText(/Server belum dapat dihubungi. Muat ulang halaman/)).toBeInTheDocument();
    expect(sessionStorage.getItem(KEY)).not.toBeNull();
  });

  it('dua menit sebelum sesi berakhir admin diingatkan', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    save(5 * 60000);
    mockFetch(signedIn);
    open('/rute');
    await screen.findByRole('heading', { level: 1, name: 'Rute' });
    await act(async () => { await vi.advanceTimersByTimeAsync(2 * 60000); });
    expect(screen.queryByText(/Sesi berakhir pukul/)).not.toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(70000); });
    expect(screen.getByText(/Sesi berakhir pukul \d\d:\d\d WIB/)).toBeInTheDocument();
  });

  it('tautan lewati menu memindah fokus ke isi', async () => {
    save();
    mockFetch(signedIn);
    open('/rute');
    const link = await screen.findByRole('link', { name: 'Langsung ke isi' });
    const user = userEvent.setup();
    await user.tab();
    expect(link).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('alamat tidak dikenal menampilkan 404 di dalam rangka', async () => {
    mockFetch(signedIn);
    open('/tidak-ada');
    expect(await screen.findByRole('heading', { level: 1, name: 'Halaman tidak ditemukan' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { current: 'page' })).not.toBeInTheDocument();
  });

  it('pindah menu memindah fokus ke isi', async () => {
    mockFetch(signedIn);
    open('/');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('link', { name: 'Rute' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Rute' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('keluar meminta konfirmasi, menghapus token, dan tidak membawa alamat lama ke sesi berikutnya', async () => {
    mockFetch((url) => (url.endsWith('/auth/login') ? ok(loginData(ADMIN)) : signedIn(url)));
    open('/petugas');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Keluar' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Keluar dari akun?' });
    await user.click(within(dialog).getByRole('button', { name: 'Batal' }));
    expect(sessionStorage.length).toBe(1);
    await user.click(screen.getByRole('button', { name: 'Keluar' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Keluar' }));
    expect(await loginHeading()).toBeInTheDocument();
    expect(sessionStorage.length).toBe(0);
    await submit();
    expect(await screen.findByRole('heading', { level: 1, name: 'Ringkasan' })).toBeInTheDocument();
  });

  it('ponsel: laci dibuka tombol, ditutup Escape dengan fokus kembali, dan menutup saat berpindah layar', async () => {
    mockFetch(signedIn);
    open('/', { wide: false });
    const user = userEvent.setup();
    const button = await screen.findByRole('button', { name: 'Buka menu' });
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    await user.click(button);
    expect(screen.getByRole('dialog')).toHaveAccessibleName(/menu/);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
    await user.click(button);
    await user.click(screen.getByRole('link', { name: 'Armada' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Armada' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveFocus();
  });
});
