import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PassengersPage } from './PassengersPage.jsx';
import { MotionProvider } from '../motion/MotionProvider.jsx';
import { RequireAuth } from '../session/RequireAuth.jsx';
import { SessionProvider } from '../session/SessionProvider.jsx';
import { mockMatchMedia } from '@travel-booking/ui/testing';
import { CUSTOMER, fail, jsonResponse, mockFetch, ok } from '../test/fetchMock.js';
import { makeBooking } from '../test/booking.js';
import { loadDraft, saveDraft } from '../booking/draft.js';
import { saveSession } from '../session/storage.js';

const SID = 'a0000000-0000-4000-8000-000000000010';
const DRAFT = {
  scheduleId: SID, pax: 2, unitPrice: 350000,
  seats: [{ scheduleSeatId: 's-1A', seatLabel: '1A' }, { scheduleSeatId: 's-1B', seatLabel: '1B' }],
  trip: { originCity: 'Surabaya', destinationCity: 'Jakarta', departureAt: '2026-12-30T10:00:00.000Z', arrivalAt: '2026-12-30T22:00:00.000Z', fleetName: 'Bus', vehicleType: 'BUS' }
};

function handler(onBooking) {
  return (url, init) => {
    if (url.endsWith('/users/me')) { return ok(CUSTOMER); }
    if (url.endsWith('/bookings') && init.method === 'POST') { return onBooking(init); }
    throw new Error(`panggilan tak terduga ${url}`);
  };
}

function renderPage() {
  mockMatchMedia(true);
  return render(
    <MemoryRouter initialEntries={['/pesan/penumpang']}>
      <MotionProvider><SessionProvider>
        <Routes>
          <Route path="/pesan/penumpang" element={<RequireAuth><PassengersPage /></RequireAuth>} />
          <Route path="/pesanan/:id/bayar" element={<div>HALAMAN BAYAR</div>} />
          <Route path="/cari" element={<div>HALAMAN CARI</div>} />
          <Route path="/trip/:id/kursi" element={<div>HALAMAN KURSI</div>} />
        </Routes>
      </SessionProvider></MotionProvider>
    </MemoryRouter>
  );
}

async function fill(user, names = ['Budi', 'Siti']) {
  const inputs = await screen.findAllByLabelText(/Nama lengkap/);
  for (let i = 0; i < names.length; i += 1) { await user.type(inputs[i], names[i]); }
  await user.type(screen.getByLabelText('Telepon'), '+6281234567890'); // akun uji tanpa telepon; server mewajibkannya
}

describe('PassengersPage (layar 05)', () => {
  beforeEach(() => {
    sessionStorage.clear();
    saveSession({ accessToken: 'tok.en.value', expiresAt: Date.now() + 600000 });
    saveDraft(DRAFT);
  });

  it('tanpa draf dialihkan ke /cari', async () => {
    sessionStorage.removeItem('tb.draft.v1');
    mockFetch(handler(() => { throw new Error('tidak boleh'); }));
    renderPage();
    expect(await screen.findByText('HALAMAN CARI')).toBeInTheDocument();
  });

  it('menampilkan ringkasan, satu kolom nama per kursi, kontak terisi dari akun, dan total perkiraan', async () => {
    mockFetch(handler(() => { throw new Error('tidak boleh'); }));
    renderPage();
    expect(await screen.findByLabelText('Nama lengkap, kursi 1A')).toBeInTheDocument();
    expect(screen.getByLabelText('Nama lengkap, kursi 1B')).toBeInTheDocument();
    expect(screen.getByText('Surabaya → Jakarta')).toBeInTheDocument();
    expect(screen.getByText(/17:00 WIB/)).toBeInTheDocument();
    expect(screen.getByText('Rp700.000')).toBeInTheDocument();
    expect(screen.getByText('Perkiraan total')).toBeInTheDocument();
    expect(await screen.findByDisplayValue(CUSTOMER.email)).toBeInTheDocument();
  });

  it('validasi klien: nama kosong dan kontak tidak valid tidak memanggil API', async () => {
    const fetchFn = mockFetch(handler(() => { throw new Error('tidak boleh'); }));
    const user = userEvent.setup();
    renderPage();
    await screen.findByDisplayValue(CUSTOMER.email);
    const before = fetchFn.mock.calls.length;
    await user.click(screen.getByRole('button', { name: 'Buat Pesanan' }));
    expect(screen.getAllByText(/Nama penumpang wajib diisi/)).toHaveLength(2);
    await user.clear(screen.getByLabelText('Email'));
    await user.type(screen.getByLabelText('Email'), 'bukan-email');
    await user.click(screen.getByRole('button', { name: 'Buat Pesanan' }));
    expect(screen.getByText('Format email tidak valid.')).toBeInTheDocument();
    expect(fetchFn.mock.calls.length).toBe(before);
  });

  it('mengirim body sesuai kontrak (tanpa total) + Idempotency-Key, lalu ke halaman bayar dan menghapus draf', async () => {
    let seen;
    mockFetch(handler((init) => { seen = init; return jsonResponse(201, { data: makeBooking(), meta: { request_id: 'r', correlation_id: 'c' } }); }));
    const user = userEvent.setup();
    renderPage();
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Buat Pesanan' }));
    expect(await screen.findByText('HALAMAN BAYAR')).toBeInTheDocument();
    const body = JSON.parse(seen.body);
    expect(body).toEqual({
      schedule_id: SID, expected_unit_price: 350000,
      items: [
        { schedule_seat_id: 's-1A', seat_label: '1A', passenger_name: 'Budi' },
        { schedule_seat_id: 's-1B', seat_label: '1B', passenger_name: 'Siti' }
      ],
      contact: { name: CUSTOMER.full_name, email: CUSTOMER.email, phone: '+6281234567890' }
    });
    expect(Object.keys(body).sort()).toEqual(['contact', 'expected_unit_price', 'items', 'schedule_id']);
    expect(JSON.stringify(body)).not.toMatch(/total/i);
    expect(seen.headers['Idempotency-Key']).toMatch(/^[A-Za-z0-9_-]{16,128}$/);
    expect(loadDraft()).toBeNull();
  });

  it('202 (CREATING) tetap mengarah ke halaman bayar untuk dipantau', async () => {
    mockFetch(handler(() => jsonResponse(202, { data: makeBooking({ status: 'CREATING', expires_at: null, total_amount: null, unit_price: null }), meta: {} })));
    const user = userEvent.setup();
    renderPage();
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Buat Pesanan' }));
    expect(await screen.findByText('HALAMAN BAYAR')).toBeInTheDocument();
  });

  it('retry setelah gangguan jaringan memakai Idempotency-Key yang SAMA', async () => {
    const keys = [];
    let call = 0;
    mockFetch(handler((init) => {
      keys.push(init.headers['Idempotency-Key']);
      call += 1;
      if (call === 1) { throw new TypeError('network'); }
      return jsonResponse(200, { data: makeBooking(), meta: {} });
    }));
    const user = userEvent.setup();
    renderPage();
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Buat Pesanan' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/aman dan tidak akan menggandakan/);
    await user.click(screen.getByRole('button', { name: 'Buat Pesanan' }));
    expect(await screen.findByText('HALAMAN BAYAR')).toBeInTheDocument();
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('klik ganda saat sedang proses hanya mengirim satu permintaan', async () => {
    let resolve;
    const pending = new Promise((r) => { resolve = r; });
    let calls = 0;
    mockFetch((url) => {
      if (url.endsWith('/users/me')) { return ok(CUSTOMER); }
      calls += 1;
      return pending.then(() => jsonResponse(201, { data: makeBooking(), meta: {} }));
    });
    const user = userEvent.setup();
    renderPage();
    await fill(user);
    const button = screen.getByRole('button', { name: 'Buat Pesanan' });
    await user.click(button);
    await user.click(screen.getByRole('button', { name: /Membuat pesanan/ }));
    resolve();
    expect(await screen.findByText('HALAMAN BAYAR')).toBeInTheDocument();
    expect(calls).toBe(1);
  });

  it('payload berubah => Idempotency-Key baru', async () => {
    const keys = [];
    mockFetch(handler((init) => { keys.push(init.headers['Idempotency-Key']); return fail(500, 'INTERNAL_ERROR'); }));
    const user = userEvent.setup();
    renderPage();
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Buat Pesanan' }));
    await screen.findByRole('alert');
    await user.type(screen.getByLabelText('Nama lengkap, kursi 1A'), 'x');
    await user.click(screen.getByRole('button', { name: 'Buat Pesanan' }));
    await waitFor(() => expect(keys).toHaveLength(2));
    expect(keys[0]).not.toBe(keys[1]);
  });

  it('409 SEAT_UNAVAILABLE: pesan jelas, tautan ke kursi, kunci dibuang sehingga percobaan berikut memakai kunci baru', async () => {
    const keys = [];
    mockFetch(handler((init) => { keys.push(init.headers['Idempotency-Key']); return fail(409, 'SEAT_UNAVAILABLE'); }));
    const user = userEvent.setup();
    renderPage();
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Buat Pesanan' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('baru saja diambil penumpang lain');
    expect(screen.getByRole('link', { name: 'Pilih kursi lagi' })).toBeInTheDocument();
    expect(loadDraft().intent).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Buat Pesanan' }));
    await waitFor(() => expect(keys).toHaveLength(2));
    expect(keys[0]).not.toBe(keys[1]);
  });

  it('409 PRICE_CHANGED dan 422 per-field ditampilkan', async () => {
    let n = 0;
    mockFetch(handler(() => (++n === 1 ? fail(409, 'PRICE_CHANGED') : fail(422, 'VALIDATION_FAILED', 'x', { details: [{ field: 'items[1].passenger_name', reason: 'INVALID_PASSENGER_NAME' }] }))));
    const user = userEvent.setup();
    renderPage();
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Buat Pesanan' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Harga jadwal telah berubah');
    await user.click(screen.getByRole('button', { name: 'Buat Pesanan' }));
    expect(await screen.findByText(/Nama penumpang wajib diisi/)).toBeInTheDocument();
  });
});
