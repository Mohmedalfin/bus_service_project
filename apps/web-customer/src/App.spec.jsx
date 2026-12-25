import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { App } from './App.jsx';
import { MotionProvider } from './motion/MotionProvider.jsx';
import { SessionProvider } from './session/SessionProvider.jsx';
import { SCREENS } from './config/screens.js';
import { mockMatchMedia } from './test/matchMedia.js';

function renderAt(path) {
  mockMatchMedia(true);
  return render(
    <MemoryRouter initialEntries={[path]}>
      <MotionProvider><SessionProvider><App /></SessionProvider></MotionProvider>
    </MemoryRouter>
  );
}

describe('kerangka rute F00', () => {
  it('mendefinisikan 10 layar mockup dengan id, path, dan key unik', () => {
    expect(SCREENS).toHaveLength(10);
    for (const field of ['id', 'path', 'key']) {
      expect(new Set(SCREENS.map((s) => s[field])).size).toBe(10);
    }
  });

  const IMPLEMENTED = new Set(['welcome', 'login', 'search', 'results', 'seats', 'passengers', 'pay', 'confirmed']);

  // Layar yang belum diimplementasikan dan memerlukan login: tamu dialihkan ke /masuk (deny by default).
  it.each(SCREENS.filter((s) => !IMPLEMENTED.has(s.key)))('layar $id ($path) mengalihkan tamu ke login', async (s) => {
    const path = s.path.replace(':scheduleId', 'abc').replace(':bookingId', 'abc').replace(':ticketId', 'abc');
    renderAt(path);
    expect(await screen.findByRole('heading', { level: 1, name: /Selamat datang/ })).toBeInTheDocument();
  });

  it('layar 01 dan 10 sudah diimplementasikan', () => {
    renderAt('/');
    expect(screen.getByRole('heading', { level: 1, name: /Pilih Perjalanan/ })).toBeInTheDocument();
    renderAt('/masuk');
    expect(screen.getAllByRole('heading', { level: 1 }).some((h) => /Selamat datang/.test(h.textContent))).toBe(true);
  });

  it('menampilkan halaman 404 untuk rute tidak dikenal', () => {
    renderAt('/tidak-ada');
    expect(screen.getByRole('heading', { name: /tidak ditemukan/i })).toBeInTheDocument();
  });

  it('merender rute daftar', () => {
    renderAt('/daftar');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Buat akun');
  });
});
