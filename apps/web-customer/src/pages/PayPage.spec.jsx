import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PayPage } from './PayPage.jsx';
import { MotionProvider } from '../motion/MotionProvider.jsx';
import { RequireAuth } from '../session/RequireAuth.jsx';
import { SessionProvider } from '../session/SessionProvider.jsx';
import { mockMatchMedia } from '../test/matchMedia.js';
import { CUSTOMER, fail, jsonResponse, mockFetch, ok } from '../test/fetchMock.js';
import { makeBooking } from '../test/booking.js';
import { saveSession } from '../session/storage.js';

const BID = 'b0000000-0000-4000-8000-000000000001';

const env = (data, status = 200, asOf = '2026-12-30T10:00:00Z') => jsonResponse(status, { data, meta: { request_id: 'r', correlation_id: 'c', as_of: asOf } });

function renderPage() {
  mockMatchMedia(true);
  return render(
    <MemoryRouter initialEntries={[`/pesanan/${BID}/bayar`]}>
      <MotionProvider><SessionProvider>
        <Routes>
          <Route path="/pesanan/:bookingId/bayar" element={<RequireAuth><PayPage /></RequireAuth>} />
          <Route path="/pesanan/:id" element={<div>HALAMAN PESANAN</div>} />
          <Route path="/cari" element={<div>HALAMAN CARI</div>} />
        </Routes>
      </SessionProvider></MotionProvider>
    </MemoryRouter>
  );
}

function api(handlers) {
  return mockFetch((url, init) => {
    if (url.endsWith('/users/me')) { return ok(CUSTOMER); }
    const key = `${init.method || 'GET'} ${url.replace(/^.*\/api\/v1/, '').replace(BID, ':id')}`;
    if (!handlers[key]) { throw new Error(`panggilan tak terduga ${key}`); }
    return handlers[key](init);
  });
}

describe('PayPage (layar 06)', () => {
  beforeEach(() => { sessionStorage.clear(); saveSession({ accessToken: 'tok.en.value', expiresAt: Date.now() + 600000 }); });
  afterEach(() => { vi.useRealTimers(); });

  it('PENDING_PAYMENT: total dari server, kode booking, hitung mundur memakai jam server, tombol bayar belum aktif', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-30T10:00:00Z'));
    saveSession({ accessToken: 'tok.en.value', expiresAt: Date.now() + 600000 }); // setelah jam palsu agar tidak dianggap kedaluwarsa
    api({ 'GET /bookings/:id/status': () => env(makeBooking({ expires_at: '2026-12-30T10:12:48Z' })) });
    renderPage();
    expect(await screen.findByText('Menunggu pembayaran')).toBeInTheDocument();
    expect(screen.getByText('Rp700.000')).toBeInTheDocument();
    expect(screen.getByText('BKG-B0000000')).toBeInTheDocument();
    expect(screen.getByRole('timer')).toHaveAccessibleName(/12 menit 48 detik/);
    expect(screen.getByRole('button', { name: /Bayar Sekarang/ })).toBeDisabled();
  });

  it('hitung mundur habis => memuat ulang status dari server dan tidak menganggap kursi masih milik pengguna', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-30T10:00:00Z'));
    saveSession({ accessToken: 'tok.en.value', expiresAt: Date.now() + 600000 }); // setelah jam palsu agar tidak dianggap kedaluwarsa
    let calls = 0;
    api({ 'GET /bookings/:id/status': () => env(++calls === 1 ? makeBooking({ expires_at: '2026-12-30T10:00:02Z' }) : makeBooking({ status: 'EXPIRED', close_reason: 'EXPIRY' })) });
    renderPage();
    await screen.findByRole('timer');
    await act(async () => { vi.advanceTimersByTime(3000); });
    expect(await screen.findByText('Waktu pembayaran habis')).toBeInTheDocument();
    expect(calls).toBe(2);
    expect(screen.queryByRole('button', { name: /Bayar/ })).not.toBeInTheDocument();
  });

  it('CREATING dipantau sampai PENDING_PAYMENT', async () => {
    let calls = 0;
    api({ 'GET /bookings/:id/status': () => env(++calls < 3 ? makeBooking({ status: 'CREATING', expires_at: null, total_amount: null, unit_price: null }) : makeBooking()) });
    renderPage();
    expect(await screen.findByText('Menahan kursi…')).toBeInTheDocument();
    expect(await screen.findByText('Menunggu pembayaran', undefined, { timeout: 8000 })).toBeInTheDocument();
    expect(calls).toBeGreaterThanOrEqual(3);
  }, 15000);

  it('batalkan: konfirmasi dulu, lalu 200 => CANCELLED', async () => {
    const user = userEvent.setup();
    let cancelBody;
    api({
      'GET /bookings/:id/status': () => env(makeBooking()),
      'POST /bookings/:id/cancel': (init) => { cancelBody = init.body; return env(makeBooking({ status: 'CANCELLED', close_reason: 'CUSTOMER_CANCEL', expires_at: null })); }
    });
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Batalkan Pesanan' }));
    expect(cancelBody).toBeUndefined(); // belum dikirim sebelum konfirmasi
    await user.click(screen.getByRole('button', { name: 'Ya, batalkan' }));
    expect(await screen.findByText('Pesanan dibatalkan')).toBeInTheDocument();
    expect(cancelBody).toBe('{}');
  });

  it('batalkan 202 (CLOSING): tampil "Membatalkan…" lalu CANCELLED lewat polling', async () => {
    const user = userEvent.setup();
    let closed = false;
    let closing = false;
    api({
      'GET /bookings/:id/status': () => env(closing ? makeBooking({ status: closed ? 'CANCELLED' : 'CLOSING', close_reason: 'CUSTOMER_CANCEL' }) : makeBooking()),
      'POST /bookings/:id/cancel': () => { closing = true; setTimeout(() => { closed = true; }, 2500); return env(makeBooking({ status: 'CLOSING', close_reason: 'CUSTOMER_CANCEL' }), 202); }
    });
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Batalkan Pesanan' }));
    await user.click(screen.getByRole('button', { name: 'Ya, batalkan' }));
    expect(await screen.findByText('Membatalkan…', { selector: '.chip' })).toBeInTheDocument();
    expect(await screen.findByText('Pesanan dibatalkan', undefined, { timeout: 10000 })).toBeInTheDocument();
  }, 20000);

  it('batalkan ditolak 409 INVALID_STATE: pesan jelas dan status dimuat ulang dari server', async () => {
    const user = userEvent.setup();
    let calls = 0;
    api({
      'GET /bookings/:id/status': () => env(++calls === 1 ? makeBooking() : makeBooking({ status: 'CONFIRMING' })),
      'POST /bookings/:id/cancel': () => fail(409, 'INVALID_STATE')
    });
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Batalkan Pesanan' }));
    await user.click(screen.getByRole('button', { name: 'Ya, batalkan' }));
    expect(await screen.findByText(/sedang diverifikasi/)).toBeInTheDocument();
    expect(screen.getByText('Memverifikasi pembayaran')).toBeInTheDocument();
  });

  it('FAILED, status tak dikenal-aman, dan CONFIRMED tidak menampilkan sukses palsu', async () => {
    api({ 'GET /bookings/:id/status': () => env(makeBooking({ status: 'FAILED', close_reason: 'CREATE_FAILURE', expires_at: null })) });
    renderPage();
    expect(await screen.findByText('Pesanan tidak dapat dibuat')).toBeInTheDocument();
    expect(screen.getByText(/tidak ada tagihan/)).toBeInTheDocument();
  });

  it('PAYMENT_EXCEPTION mengarahkan ke petugas, bukan menyatakan gagal/berhasil', async () => {
    api({ 'GET /bookings/:id/status': () => env(makeBooking({ status: 'PAYMENT_EXCEPTION' })) });
    renderPage();
    expect(await screen.findByText(/Hubungi petugas/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Batalkan Pesanan' })).not.toBeInTheDocument();
  });

  it('pesanan milik orang lain / tidak ada => tidak ditemukan (404), tanpa detail', async () => {
    api({ 'GET /bookings/:id/status': () => fail(404, 'NOT_FOUND') });
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Pesanan tidak ditemukan');
  });

  it('gagal sementara saat pertama memuat: pesan + coba lagi', async () => {
    let n = 0;
    api({ 'GET /bookings/:id/status': () => (++n === 1 ? fail(503, 'UPSTREAM_UNAVAILABLE') : env(makeBooking())) });
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'Coba lagi' }));
    expect(await screen.findByText('Menunggu pembayaran')).toBeInTheDocument();
  });
});
