import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ResultsPage } from './ResultsPage.jsx';
import { MotionProvider } from '../motion/MotionProvider.jsx';
import { SessionProvider } from '../session/SessionProvider.jsx';
import { mockMatchMedia } from '@travel-booking/ui/testing';
import { fail, jsonResponse, mockFetch } from '../test/fetchMock.js';
import { makeTrip } from '../test/trips.js';
import { addDays, wibDateKey } from '@travel-booking/ui';

const DATE = addDays(wibDateKey(), 3);
const URL_BASE = `/hasil?origin_city=Surabaya&destination_city=Jakarta&date=${DATE}&pax=2`;

function list(items, meta = {}) {
  return jsonResponse(200, { data: items, meta: { request_id: 'r', correlation_id: 'c', page: 1, limit: 20, has_more: false, ...meta } });
}

function renderAt(url = URL_BASE) {
  mockMatchMedia(true);
  return render(
    <MemoryRouter initialEntries={[url]}>
      <MotionProvider><SessionProvider>
        <Routes>
          <Route path="/hasil" element={<ResultsPage />} />
          <Route path="/cari" element={<div>HALAMAN CARI</div>} />
          <Route path="/trip/:id/kursi" element={<div>HALAMAN KURSI</div>} />
        </Routes>
      </SessionProvider></MotionProvider>
    </MemoryRouter>
  );
}

describe('ResultsPage (layar 03)', () => {
  beforeEach(() => { sessionStorage.clear(); });

  it('menampilkan jadwal dengan jam WIB, harga IDR, dan memanggil PUB-26 tanpa token untuk tamu', async () => {
    const fetchFn = mockFetch(() => list([makeTrip()]));
    renderAt();
    expect(await screen.findByText('Executive Bus 01')).toBeInTheDocument();
    expect(screen.getByText('17:00')).toBeInTheDocument(); // 10:00Z = 17:00 WIB
    expect(screen.getByText('05:00')).toBeInTheDocument();
    expect(screen.getByText('12 j')).toBeInTheDocument();
    expect(screen.getByText('Rp350.000')).toBeInTheDocument();
    expect(screen.getByText('Sisa 18 kursi')).toBeInTheDocument();
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toContain('/trips?');
    const q = new URL(url, 'http://x').searchParams;
    expect(q.get('origin_city')).toBe('Surabaya');
    expect(q.get('date')).toBe(DATE);
    expect(q.get('page')).toBe('1');
    expect(init.headers.Authorization).toBeUndefined();
  });

  it('jadwal sold-out tetap tampil tetapi tidak dapat dipilih (bookable=false)', async () => {
    mockFetch(() => list([makeTrip({ schedule_id: 'x1', available_seats: 0, bookable: false }), makeTrip({ schedule_id: 'x2', fleet_name: 'Bus Dua' })]));
    renderAt();
    expect(await screen.findByText('Penuh')).toBeInTheDocument();
    expect(screen.getByText('Kursi habis')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /^Pilih/ })).toHaveLength(1);
  });

  it('badge "Hampir penuh" saat sisa ≤ 5 kursi atau ≤ 25%', async () => {
    mockFetch(() => list([makeTrip({ available_seats: 3, capacity: 8 })]));
    renderAt();
    expect(await screen.findByText('Hampir penuh')).toBeInTheDocument();
  });

  it('urutan harga hanya ditawarkan bila semua hasil termuat, tanpa parameter tambahan ke server', async () => {
    const user = userEvent.setup();
    const items = [makeTrip({ schedule_id: 'x1', fleet_name: 'Mahal', unit_price: 500000 }), makeTrip({ schedule_id: 'x2', fleet_name: 'Murah', unit_price: 200000 })];
    const fetchFn = mockFetch(() => list(items));
    const { unmount } = renderAt();
    const names = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    await screen.findByText('Mahal');
    await user.click(screen.getByRole('combobox', { name: /Urutkan/ }));
    await user.click(screen.getByRole('option', { name: 'Harga terendah' }));
    expect(names()).toEqual(['Murah', 'Mahal']);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn.mock.calls[0][0]).not.toMatch(/sort|urut/);
    unmount();
    mockFetch(() => list(items, { has_more: true }));
    renderAt(`${URL_BASE}&urut=harga`);
    await screen.findByText('Mahal');
    expect(names()).toEqual(['Mahal', 'Murah']);
    expect(screen.queryByRole('combobox', { name: /Urutkan/ })).not.toBeInTheDocument();
  });

  it('kegagalan upstream tampil sebagai error dengan coba lagi, BUKAN sebagai hasil kosong', async () => {
    let calls = 0;
    const fetchFn = mockFetch(() => (++calls === 1 ? fail(503, 'UPSTREAM_UNAVAILABLE', 'x', { retryable: true }) : list([makeTrip()])));
    renderAt();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('belum dapat dimuat');
    expect(screen.queryByText('Belum ada jadwal')).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Coba lagi' }));
    expect(await screen.findByText('Executive Bus 01')).toBeInTheDocument();
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('hasil kosong yang sah menampilkan "Belum ada jadwal"', async () => {
    mockFetch(() => list([]));
    renderAt();
    expect(await screen.findByText('Belum ada jadwal')).toBeInTheDocument();
  });

  it('muat halaman berikutnya memakai page=2 dan menambahkan hasil', async () => {
    const fetchFn = mockFetch((url) => (new URL(url, 'http://x').searchParams.get('page') === '2'
      ? list([makeTrip({ schedule_id: 'p2', fleet_name: 'Bus Halaman Dua' })], { page: 2, has_more: false })
      : list([makeTrip()], { has_more: true })));
    renderAt();
    await screen.findByText('Executive Bus 01');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Muat jadwal lainnya' }));
    expect(await screen.findByText('Bus Halaman Dua')).toBeInTheDocument();
    expect(screen.getByText('Executive Bus 01')).toBeInTheDocument();
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('button', { name: 'Muat jadwal lainnya' })).not.toBeInTheDocument();
  });

  it('filter Bus/Travel mengirim vehicle_type; strip tanggal 5 hari menandai tanggal aktif', async () => {
    const fetchFn = mockFetch(() => list([makeTrip()]));
    renderAt();
    await screen.findByText('Executive Bus 01');
    const strip = screen.getByRole('navigation', { name: 'Pilih tanggal' });
    expect(within(strip).getAllByRole('link')).toHaveLength(5);
    expect(within(strip).getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'date')).toHaveLength(1);
    await userEvent.setup().click(screen.getByRole('link', { name: 'Travel' }));
    await screen.findByText('Executive Bus 01');
    const last = new URL(fetchFn.mock.calls.at(-1)[0], 'http://x').searchParams;
    expect(last.get('vehicle_type')).toBe('TRAVEL');
  });

  it('tukar arah memuat ulang rute sebaliknya tanpa kembali ke layar cari dan mempertahankan pilihan lain', async () => {
    const fetchFn = mockFetch(() => list([makeTrip()]));
    renderAt(`${URL_BASE}&vehicle_type=BUS`);
    await screen.findByText('Executive Bus 01');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tukar asal dan tujuan' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Jakarta → Surabaya');
    await screen.findByText('Executive Bus 01');
    const q = new URL(fetchFn.mock.calls.at(-1)[0], 'http://x').searchParams;
    expect([q.get('origin_city'), q.get('destination_city'), q.get('date'), q.get('vehicle_type')]).toEqual(['Jakarta', 'Surabaya', DATE, 'BUS']);
  });

  it('query tidak valid atau tanggal lampau dialihkan ke /cari tanpa memanggil API', () => {
    const fetchFn = mockFetch(() => list([]));
    renderAt('/hasil?origin_city=Surabaya&destination_city=Jakarta&date=2020-01-01');
    expect(screen.getByText('HALAMAN CARI')).toBeInTheDocument();
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
