import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from './AppShell.jsx';
import { titleFor } from './routeMeta.js';
import { MotionProvider } from '../motion/MotionProvider.jsx';
import { SessionProvider } from '../session/SessionProvider.jsx';
import { saveSession } from '../session/storage.js';
import { makeBooking } from '../test/booking.js';
import { CUSTOMER, jsonResponse, mockFetch, ok } from '../test/fetchMock.js';
import { mockMatchMedia } from '@travel-booking/ui/testing';

describe('titleFor', () => {
  it.each([
    ['/', 'Selamat datang'], ['/cari', 'Cari perjalanan'], ['/trip/abc/kursi', 'Pilih kursi'], ['/pesanan/b1/bayar', 'Pembayaran'],
    ['/pesanan/b1', 'Pesanan dikonfirmasi'], ['/pesanan', 'Riwayat pesanan'], ['/tiket/t1', 'E-ticket'], ['/daftar', 'Daftar'], ['/tiket', 'Tiket perjalanan'], ['/profil', 'Profil'], ['/notifikasi', 'Notifikasi'], ['/pesanan/b1/tiket', 'E-ticket'],
    ['/pembayaran/selesai', 'Memeriksa pembayaran'], ['/tidak-ada', 'Halaman tidak ditemukan']
  ])('%s -> %s', (path, title) => {
    expect(titleFor(path)).toBe(`${title} · Travel & Bus Booking`);
  });
});

function renderShell({ wide = false } = {}) {
  mockMatchMedia(true, { wide });
  render(
    <MemoryRouter initialEntries={['/cari']}>
      <MotionProvider><SessionProvider>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/cari" element={<Link to="/pesanan">ke riwayat</Link>} />
            <Route path="/masuk" element={<p>HALAMAN MASUK</p>} />
            <Route path="/hasil" element={<p>hasil</p>} />
            <Route path="/pesanan" element={<p>riwayat</p>} />
            <Route path="/pesanan/:id/bayar" element={<p>HALAMAN BAYAR</p>} />
          </Route>
        </Routes>
      </SessionProvider></MotionProvider>
    </MemoryRouter>
  );
}

describe('AppShell', () => {
  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
  const signIn = () => {
    saveSession({ accessToken: 'tok.en.value', expiresAt: Date.now() + 600000 });
    const now = new Date().toISOString();
    return mockFetch((url) => (url.endsWith('/users/me') ? ok(CUSTOMER) : jsonResponse(200, { data: [makeBooking({ held_at: now, created_at: now, updated_at: now, expires_at: now, origin_city: 'Surabaya', destination_city: 'Jakarta' })], meta: { has_more: false } })));
  };

  it('memperbarui judul dokumen; fokus berpindah ke area utama hanya saat navigasi (bukan muat awal)', async () => {
    renderShell();
    const main = screen.getByRole('main');
    expect(document.title).toBe('Cari perjalanan · Travel & Bus Booking');
    expect(main).not.toHaveFocus();
    await userEvent.setup().click(screen.getByRole('link', { name: 'ke riwayat' }));
    expect(document.title).toBe('Riwayat pesanan · Travel & Bus Booking');
    expect(main).toHaveFocus();
  });

  it('navbar tidak dibuat ulang saat pindah halaman; hanya penanda aktif yang berubah', async () => {
    renderShell();
    const nav = screen.getByRole('navigation', { name: /utama/i });
    expect(within(nav).getByRole('link', { name: 'Beranda' })).toHaveAttribute('aria-current', 'page');
    await userEvent.setup().click(within(nav).getByRole('link', { name: 'Riwayat' }));
    expect(screen.getByRole('navigation', { name: /utama/i })).toBe(nav);
    expect(within(nav).getByRole('link', { name: 'Riwayat' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: 'Beranda' })).not.toHaveAttribute('aria-current');
  });

  it('navbar atas (layar lebar): tamu melihat Masuk/Daftar tanpa memanggil API', async () => {
    const f = mockFetch(() => { throw new Error('tidak boleh dipanggil'); });
    renderShell({ wide: true });
    const bar = await screen.findByRole('banner');
    expect(within(bar).getByRole('link', { name: 'Masuk' })).toHaveAttribute('href', '/masuk');
    expect(within(bar).queryByRole('button', { name: /Notifikasi/ })).not.toBeInTheDocument();
    expect(f).not.toHaveBeenCalled();
  });

  it('lonceng menampilkan jumlah belum dibaca; membuka item menandainya dibaca dan menuju pesanan', async () => {
    const user = userEvent.setup();
    signIn();
    renderShell({ wide: true });
    await user.click(await screen.findByRole('button', { name: /Notifikasi, 1/ }));
    await user.click(screen.getByRole('link', { name: /Selesaikan pembayaran/ }));
    expect(await screen.findByText('HALAMAN BAYAR')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Notifikasi' })).toBeInTheDocument();
    expect(localStorage.getItem(`tb.notif-read.v1:${CUSTOMER.id}`)).toContain(':PENDING_PAYMENT');
  });

  it('sesi habis di layar yang boleh dibuka tamu: langsung ke Masuk sekali, draf dihapus, lalu tetap boleh menjelajah', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    signIn();
    saveSession({ accessToken: 'tok.en.value', expiresAt: Date.now() + 5000 });
    sessionStorage.setItem('tb.draft.v1', '{"intent":"nama penumpang"}');
    renderShell({ wide: true });
    await screen.findByRole('button', { name: /Notifikasi/ });
    await act(async () => { await vi.advanceTimersByTimeAsync(5100); });
    expect(await screen.findByText('HALAMAN MASUK')).toBeInTheDocument();
    expect(sessionStorage.length).toBe(0);
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('link', { name: 'Beranda' }));
    expect(await screen.findByText('ke riwayat')).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('keluar meminta konfirmasi; batal tidak mengakhiri sesi, konfirmasi menghapus token dan menuju beranda', async () => {
    const user = userEvent.setup();
    signIn();
    renderShell({ wide: true });
    const openDialog = async () => {
      await user.click(await screen.findByRole('button', { name: /Budi Santoso/ }));
      await user.click(screen.getByRole('button', { name: 'Keluar' }));
      return screen.getByRole('alertdialog', { name: 'Keluar dari akun?' });
    };
    let dialog = await openDialog();
    expect(within(dialog).getByRole('button', { name: 'Batal' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Batal' }));
    expect(sessionStorage.getItem('tb.session.v1')).not.toBeNull();
    dialog = await openDialog();
    await user.click(within(dialog).getByRole('button', { name: 'Keluar' }));
    expect(await screen.findByRole('link', { name: 'Masuk' })).toBeInTheDocument();
    expect(sessionStorage.getItem('tb.session.v1')).toBeNull();
    expect(screen.getByRole('link', { name: 'ke riwayat' })).toBeInTheDocument(); // tetap di /cari, bukan /masuk
    expect(screen.getByText('Anda sudah keluar.')).toBeInTheDocument();
  });
});
