import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from './AppShell.jsx';
import { titleFor } from './routeMeta.js';
import { MotionProvider } from '../motion/MotionProvider.jsx';
import { mockMatchMedia } from '../test/matchMedia.js';

describe('titleFor', () => {
  it.each([
    ['/', 'Selamat datang'], ['/cari', 'Cari perjalanan'], ['/trip/abc/kursi', 'Pilih kursi'], ['/pesanan/b1/bayar', 'Pembayaran'],
    ['/pesanan/b1', 'Pesanan dikonfirmasi'], ['/pesanan', 'Riwayat pesanan'], ['/tiket/t1', 'E-ticket'], ['/daftar', 'Daftar'],
    ['/pembayaran/selesai', 'Memeriksa pembayaran'], ['/tidak-ada', 'Halaman tidak ditemukan']
  ])('%s -> %s', (path, title) => {
    expect(titleFor(path)).toBe(`${title} · Travel & Bus Booking`);
  });
});

describe('AppShell', () => {
  it('memperbarui judul dokumen; fokus berpindah ke area utama hanya saat navigasi (bukan muat awal)', async () => {
    mockMatchMedia(true);
    render(
      <MemoryRouter initialEntries={['/cari']}>
        <MotionProvider>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/cari" element={<Link to="/pesanan">ke riwayat</Link>} />
              <Route path="/pesanan" element={<p>riwayat</p>} />
            </Route>
          </Routes>
        </MotionProvider>
      </MemoryRouter>
    );
    const main = screen.getByRole('main');
    expect(document.title).toBe('Cari perjalanan · Travel & Bus Booking');
    expect(main).not.toHaveFocus();
    await userEvent.setup().click(screen.getByRole('link', { name: 'ke riwayat' }));
    expect(document.title).toBe('Riwayat pesanan · Travel & Bus Booking');
    expect(main).toHaveFocus();
  });
});
