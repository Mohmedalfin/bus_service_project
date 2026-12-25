import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { App } from './App.jsx';
import { MotionProvider } from './motion/MotionProvider.jsx';
import { SCREENS } from './config/screens.js';
import { mockMatchMedia } from './test/matchMedia.js';

function renderAt(path) {
  mockMatchMedia(true);
  return render(
    <MemoryRouter initialEntries={[path]}>
      <MotionProvider><App /></MotionProvider>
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

  it.each(SCREENS)('layar $id ($path) dirender dengan judul', (s) => {
    const path = s.path.replace(':scheduleId', 'abc').replace(':bookingId', 'abc').replace(':ticketId', 'abc');
    renderAt(path);
    expect(screen.getByRole('heading', { level: 1, name: s.title })).toBeInTheDocument();
  });

  it('menampilkan halaman 404 untuk rute tidak dikenal', () => {
    renderAt('/tidak-ada');
    expect(screen.getByRole('heading', { name: /tidak ditemukan/i })).toBeInTheDocument();
  });

  it('merender rute daftar', () => {
    renderAt('/daftar');
    expect(screen.getByRole('heading', { level: 1, name: 'Daftar' })).toBeInTheDocument();
  });
});
