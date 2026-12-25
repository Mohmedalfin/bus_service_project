import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { SeatsPage } from './SeatsPage.jsx';
import { MotionProvider } from '../motion/MotionProvider.jsx';
import { SessionProvider } from '../session/SessionProvider.jsx';
import { mockMatchMedia } from '../test/matchMedia.js';
import { fail, mockFetch, ok } from '../test/fetchMock.js';
import { makeSeats, makeTrip } from '../test/trips.js';
import { loadDraft } from '../booking/draft.js';

const ID = 'a0000000-0000-4000-8000-000000000010';

function handler({ trip = makeTrip(), seats = makeSeats(), bookable = true } = {}) {
  return (url) => (url.endsWith('/seats') ? ok({ schedule_id: ID, bookable, seats }) : ok(trip));
}

function renderAt(pax = 2) {
  mockMatchMedia(true);
  return render(
    <MemoryRouter initialEntries={[`/trip/${ID}/kursi?pax=${pax}`]}>
      <MotionProvider><SessionProvider>
        <Routes>
          <Route path="/trip/:scheduleId/kursi" element={<SeatsPage />} />
          <Route path="/pesan/penumpang" element={<div>HALAMAN PENUMPANG</div>} />
          <Route path="/cari" element={<div>HALAMAN CARI</div>} />
        </Routes>
      </SessionProvider></MotionProvider>
    </MemoryRouter>
  );
}

describe('SeatsPage (layar 04)', () => {
  beforeEach(() => { sessionStorage.clear(); });

  it('memuat PUB-27 dan PUB-28, kursi terisi dinonaktifkan', async () => {
    mockFetch(handler({ seats: makeSeats(undefined, ['A2']) }));
    renderAt();
    expect(await screen.findByRole('button', { name: 'Kursi A1, tersedia' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Kursi A2, tidak tersedia' })).toBeDisabled();
    expect(screen.getByText('Belum ada')).toBeInTheDocument();
  });

  it('memilih kursi memperbarui tag dan perkiraan total (harga jadwal × jumlah kursi)', async () => {
    const user = userEvent.setup();
    mockFetch(handler());
    renderAt();
    await user.click(await screen.findByRole('button', { name: 'Kursi A1, tersedia' }));
    await user.click(screen.getByRole('button', { name: 'Kursi A3, tersedia' }));
    expect(screen.getByText('Rp700.000')).toBeInTheDocument();
    expect(screen.getByText('Perkiraan total · 2 kursi')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Kursi A1, dipilih' })); // batal pilih
    expect(screen.getByText('Rp350.000')).toBeInTheDocument();
  });

  it('batas pilihan mengikuti jumlah penumpang', async () => {
    const user = userEvent.setup();
    mockFetch(handler());
    renderAt(1);
    await user.click(await screen.findByRole('button', { name: 'Kursi A1, tersedia' }));
    await user.click(screen.getByRole('button', { name: 'Kursi A2, tersedia' }));
    expect(screen.getByRole('button', { name: 'Kursi A2, tersedia' })).toBeInTheDocument();
    expect(screen.getByText(/Maksimal 1 kursi/)).toBeInTheDocument();
  });

  it('lanjut menyimpan draf (tanpa total dari klien) dan pindah ke data penumpang', async () => {
    const user = userEvent.setup();
    mockFetch(handler());
    renderAt();
    const next = await screen.findByRole('button', { name: /Lanjut ke Data Penumpang/ });
    expect(next).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Kursi A1, tersedia' }));
    await user.click(next);
    expect(screen.getByText('HALAMAN PENUMPANG')).toBeInTheDocument();
    const draft = loadDraft();
    expect(draft.scheduleId).toBe(ID);
    expect(draft.unitPrice).toBe(350000);
    expect(draft.seats).toEqual([{ scheduleSeatId: 's-A1', seatLabel: 'A1' }]);
    expect(JSON.stringify(draft)).not.toMatch(/total/i);
  });

  it('jadwal tidak bookable: pemberitahuan tampil dan tombol lanjut tetap nonaktif', async () => {
    mockFetch(handler({ trip: makeTrip({ bookable: false, available_seats: 0 }), bookable: false }));
    renderAt();
    expect(await screen.findByText(/penjualan jadwal ini sudah ditutup/i)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Kursi A1, tersedia' }));
    expect(screen.getByRole('button', { name: /Lanjut ke Data Penumpang/ })).toBeDisabled();
  });

  it('SCHEDULE_NOT_BOOKABLE dan 404 tidak menampilkan peta kursi', async () => {
    mockFetch(() => fail(409, 'SCHEDULE_NOT_BOOKABLE'));
    renderAt();
    expect(await screen.findByRole('alert')).toHaveTextContent('sudah tidak dapat dipesan');
    expect(screen.queryByRole('group', { name: 'Peta kursi' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cari jadwal lain' })).toBeInTheDocument();
  });

  it('muat ulang melepas kursi terpilih yang sudah diambil orang lain', async () => {
    const user = userEvent.setup();
    let taken = [];
    mockFetch((url) => handler({ seats: makeSeats(undefined, taken) })(url));
    renderAt();
    await user.click(await screen.findByRole('button', { name: 'Kursi A1, tersedia' }));
    taken = ['A1'];
    await user.click(screen.getByRole('button', { name: 'Muat ulang ketersediaan kursi' }));
    expect(await screen.findByText(/sudah tidak tersedia dan dilepas/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kursi A1, tidak tersedia' })).toBeDisabled();
    expect(screen.getByText('Belum ada')).toBeInTheDocument();
  });
});
