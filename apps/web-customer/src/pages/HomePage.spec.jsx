import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { HomePage } from './HomePage.jsx';
import { MotionProvider } from '../motion/MotionProvider.jsx';
import { SessionProvider } from '../session/SessionProvider.jsx';
import { mockMatchMedia } from '@travel-booking/ui/testing';
import { mockFetch } from '../test/fetchMock.js';
import { wibDateKey } from '@travel-booking/ui';

function Where() {
  const loc = useLocation();
  return <div data-testid="where">{loc.pathname}{loc.search}</div>;
}

function renderHome() {
  mockMatchMedia(true);
  return render(
    <MemoryRouter initialEntries={['/cari']}>
      <MotionProvider><SessionProvider>
        <Routes>
          <Route path="/cari" element={<HomePage />} />
          <Route path="/hasil" element={<Where />} />
        </Routes>
      </SessionProvider></MotionProvider>
    </MemoryRouter>
  );
}

describe('HomePage (layar 02)', () => {
  beforeEach(() => {
    mockFetch(() => { throw new Error('tidak ada panggilan jaringan yang diharapkan'); });
    localStorage.clear();
    sessionStorage.clear();
  });

  it('tamu dapat mencari tanpa login dan diarahkan ke hasil dengan query yang benar', async () => {
    const user = userEvent.setup();
    renderHome();
    await user.type(screen.getByLabelText('Asal'), 'Surabaya');
    await user.type(screen.getByLabelText('Tujuan'), 'Jakarta');
    await user.click(screen.getByRole('button', { name: 'Cari Jadwal' }));
    const where = screen.getByTestId('where').textContent;
    expect(where).toContain('/hasil?');
    const q = new URLSearchParams(where.split('?')[1]);
    expect(q.get('origin_city')).toBe('Surabaya');
    expect(q.get('destination_city')).toBe('Jakarta');
    expect(q.get('date')).toBe(wibDateKey());
    expect(q.get('pax')).toBe('1');
  });

  it('menolak asal kosong, asal = tujuan, dan menampilkan pesan', async () => {
    const user = userEvent.setup();
    renderHome();
    await user.click(screen.getByRole('button', { name: 'Cari Jadwal' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Isi kota asal dan tujuan');
    await user.type(screen.getByLabelText('Asal'), 'Malang');
    await user.type(screen.getByLabelText('Tujuan'), 'malang');
    await user.click(screen.getByRole('button', { name: 'Cari Jadwal' }));
    expect(screen.getByRole('alert')).toHaveTextContent('harus berbeda');
  });

  it('tombol tukar menukar asal dan tujuan; filter Bus menambah vehicle_type', async () => {
    const user = userEvent.setup();
    renderHome();
    await user.type(screen.getByLabelText('Asal'), 'Surabaya');
    await user.type(screen.getByLabelText('Tujuan'), 'Jakarta');
    await user.click(screen.getByRole('button', { name: /Tukar asal/ }));
    expect(screen.getByLabelText('Asal')).toHaveValue('Jakarta');
    await user.click(screen.getByRole('button', { name: 'Bus' }));
    await user.click(screen.getByRole('button', { name: 'Cari Jadwal' }));
    const q = new URLSearchParams(screen.getByTestId('where').textContent.split('?')[1]);
    expect(q.get('origin_city')).toBe('Jakarta');
    expect(q.get('vehicle_type')).toBe('BUS');
  });

  it('menyimpan pencarian terakhir lokal dan dapat dihapus', async () => {
    const user = userEvent.setup();
    localStorage.setItem('tb.recent-searches.v1', JSON.stringify([{ origin: 'Malang', destination: 'Yogyakarta', pax: 1 }]));
    renderHome();
    expect(screen.getByText('Malang → Yogyakarta')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Hapus' }));
    expect(screen.queryByText('Malang → Yogyakarta')).not.toBeInTheDocument();
    expect(localStorage.getItem('tb.recent-searches.v1')).toBeNull();
  });
});
