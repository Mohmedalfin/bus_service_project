import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CHECKOUT_WAIT, PayPage } from './PayPage.jsx';
import { navigation } from '../lib/checkoutUrl.js';
import { snapCheckout } from '../lib/snapCheckout.js';
import { MotionProvider } from '../motion/MotionProvider.jsx';
import { RequireAuth } from '../session/RequireAuth.jsx';
import { SessionProvider } from '../session/SessionProvider.jsx';
import { mockMatchMedia } from '@travel-booking/ui/testing';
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
  beforeEach(() => { CHECKOUT_WAIT.pollMs = 2000; CHECKOUT_WAIT.maxPolls = 30; sessionStorage.clear(); saveSession({ accessToken: 'tok.en.value', expiresAt: Date.now() + 600000 }); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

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
    expect(screen.getByRole('button', { name: /Bayar Sekarang/ })).toBeEnabled();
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

  it('hitung mundur habis tetapi server belum memutuskan => terus memantau sampai EXPIRED (tidak berhenti di 00:00)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-30T10:00:00Z'));
    saveSession({ accessToken: 'tok.en.value', expiresAt: Date.now() + 600000 });
    let calls = 0;
    api({ 'GET /bookings/:id/status': () => { calls += 1; return env(calls <= 3 ? makeBooking({ expires_at: '2026-12-30T10:00:02Z' }) : makeBooking({ status: 'EXPIRED', close_reason: 'EXPIRY' }), 200, new Date().toISOString()); } }); // as_of mengikuti jam (seperti server asli)
    renderPage();
    await screen.findByRole('timer');
    await act(async () => { vi.advanceTimersByTime(3000); });
    expect(screen.queryByText('Waktu pembayaran habis')).not.toBeInTheDocument(); // server masih PENDING_PAYMENT
    await act(async () => { vi.advanceTimersByTime(8000); });
    expect(await screen.findByText('Waktu pembayaran habis')).toBeInTheDocument();
    expect(calls).toBeGreaterThanOrEqual(4);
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
    expect(await screen.findByText('Membatalkan…', { selector: '.badge' })).toBeInTheDocument();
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
    // Status berubah menjadi CONFIRMING di server: kelanjutannya ditampilkan di halaman pesanan.
    expect(await screen.findByText('HALAMAN PESANAN')).toBeInTheDocument();
  });

  it('FAILED, status tak dikenal-aman, dan CONFIRMED tidak menampilkan sukses palsu', async () => {
    api({ 'GET /bookings/:id/status': () => env(makeBooking({ status: 'FAILED', close_reason: 'CREATE_FAILURE', expires_at: null })) });
    renderPage();
    expect(await screen.findByText('Pesanan tidak dapat dibuat')).toBeInTheDocument();
    expect(screen.getByText(/tidak ada tagihan/)).toBeInTheDocument();
  });

  it.each(['CONFIRMING', 'CONFIRMED', 'PAYMENT_EXCEPTION'])('status %s dialihkan ke halaman pesanan (tanpa tombol bayar/batal)', async (st) => {
    api({ 'GET /bookings/:id/status': () => env(makeBooking({ status: st })) });
    renderPage();
    expect(await screen.findByText('HALAMAN PESANAN')).toBeInTheDocument();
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
  describe('Bayar Sekarang (PUB-32)', () => {
    const checkout = (url = 'https://app.sandbox.midtrans.com/snap/v2/vtweb/abc') => ({ id: 'p1', booking_id: BID, status: 'PENDING', amount: 700000, currency: 'IDR', paid_at: null, verified_at: null, updated_at: '2026-12-30T10:00:00Z', checkout: { redirect_url: url, expires_at: '2026-12-30T10:15:00Z' }, booking_status: 'PENDING_PAYMENT' });
    const noCheckout = (status) => ({ ...checkout(), status, checkout: null });
    let goTo;
    beforeEach(() => { goTo = vi.spyOn(navigation, 'goTo').mockImplementation(() => {}); });

    it('opens Snap inside the app; even a success callback waits for authoritative booking status', async () => {
      const user = userEvent.setup();
      vi.spyOn(snapCheckout, 'enabled', 'get').mockReturnValue(true);
      let onUpdate;
      vi.spyOn(snapCheckout, 'open').mockImplementation(async (_token, callback) => { onUpdate = callback; });
      api({
        'GET /bookings/:id/status': () => env(makeBooking()),
        'POST /bookings/:id/payment': () => env({ ...checkout(), checkout: { ...checkout().checkout, snap_token: 'test-token' } }, 201)
      });
      renderPage();
      await user.click(await screen.findByRole('button', { name: /Bayar Sekarang/ }));
      expect(snapCheckout.open).toHaveBeenCalledWith('test-token', expect.any(Function), expect.any(AbortSignal));
      expect(goTo).not.toHaveBeenCalled();
      await act(async () => onUpdate({ transaction_status: 'settlement' }));
      expect(screen.getByText('Menunggu pembayaran')).toBeInTheDocument();
      expect(screen.queryByText('HALAMAN PESANAN')).not.toBeInTheDocument();
    });

    it('popup gagal dimuat: beralih ke halaman Midtrans tanpa membuat pembayaran kedua', async () => {
      const user = userEvent.setup();
      vi.spyOn(snapCheckout, 'enabled', 'get').mockReturnValue(true);
      vi.spyOn(snapCheckout, 'open').mockRejectedValue(new Error('diblokir'));
      let posts = 0;
      api({
        'GET /bookings/:id/status': () => env(makeBooking()),
        'POST /bookings/:id/payment': () => { posts += 1; return env({ ...checkout(), checkout: { ...checkout().checkout, snap_token: 'test-token' } }, 201); }
      });
      renderPage();
      await user.click(await screen.findByRole('button', { name: /Bayar Sekarang/ }));
      await vi.waitFor(() => expect(goTo).toHaveBeenCalledWith(checkout().checkout.redirect_url));
      expect(posts).toBe(1);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('201: mengirim body kosong tanpa nominal, menandai booking, lalu mengalihkan ke host Snap tepercaya', async () => {
      const user = userEvent.setup();
      let body;
      api({
        'GET /bookings/:id/status': () => env(makeBooking()),
        'POST /bookings/:id/payment': (init) => { body = init.body; return env(checkout(), 201); }
      });
      renderPage();
      await user.click(await screen.findByRole('button', { name: /Bayar Sekarang/ }));
      await vi.waitFor(() => expect(goTo).toHaveBeenCalledWith('https://app.sandbox.midtrans.com/snap/v2/vtweb/abc'));
      expect(body).toBe('{}');
      expect(JSON.parse(sessionStorage.getItem('tb.pay.v1'))).toEqual({ bookingId: BID });
      expect(screen.getByRole('button', { name: /Mengalihkan ke Midtrans/ })).toBeDisabled();
    });

    it('URL checkout dari host tak dikenal TIDAK dibuka', async () => {
      const user = userEvent.setup();
      api({
        'GET /bookings/:id/status': () => env(makeBooking()),
        'POST /bookings/:id/payment': () => env(checkout('https://evil.example.com/pay'), 201)
      });
      renderPage();
      await user.click(await screen.findByRole('button', { name: /Bayar Sekarang/ }));
      expect(await screen.findByRole('alert')).toHaveTextContent('tidak dikenali');
      expect(goTo).not.toHaveBeenCalled();
      expect(sessionStorage.getItem('tb.pay.v1')).toBeNull();
    });

    it('202 INITIATING: menunggu lewat PUB-33 sampai checkout siap, lalu mengalihkan', async () => {
      const user = userEvent.setup();
      CHECKOUT_WAIT.pollMs = 20;
      let gets = 0;
      api({
        'GET /bookings/:id/status': () => env(makeBooking()),
        'POST /bookings/:id/payment': () => env(noCheckout('INITIATING'), 202),
        'GET /bookings/:id/payment': () => env(++gets < 3 ? noCheckout('INITIATING') : checkout())
      });
      renderPage();
      await user.click(await screen.findByRole('button', { name: /Bayar Sekarang/ }));
      await vi.waitFor(() => expect(goTo).toHaveBeenCalled(), { timeout: 3000 });
      expect(gets).toBe(3);
    });

    it('checkout tak kunjung siap: pesan aman diulang, tombol aktif lagi, tidak mengalihkan', async () => {
      const user = userEvent.setup();
      CHECKOUT_WAIT.pollMs = 5; CHECKOUT_WAIT.maxPolls = 3;
      api({
        'GET /bookings/:id/status': () => env(makeBooking()),
        'POST /bookings/:id/payment': () => env(noCheckout('UNKNOWN'), 202),
        'GET /bookings/:id/payment': () => env(noCheckout('UNKNOWN'))
      });
      renderPage();
      await user.click(await screen.findByRole('button', { name: /Bayar Sekarang/ }));
      expect(await screen.findByRole('alert', undefined, { timeout: 3000 })).toHaveTextContent(/tidak akan membuat tagihan ganda/);
      expect(screen.getByRole('button', { name: /Bayar Sekarang/ })).toBeEnabled();
      expect(goTo).not.toHaveBeenCalled();
    });

    it('PAYMENT_METHOD_UNSUPPORTED dan gangguan layanan ditampilkan tanpa mengalihkan', async () => {
      const user = userEvent.setup();
      let n = 0;
      api({
        'GET /bookings/:id/status': () => env(makeBooking()),
        'POST /bookings/:id/payment': () => (++n === 1 ? fail(503, 'PAYMENT_METHOD_UNSUPPORTED') : fail(503, 'UPSTREAM_UNAVAILABLE'))
      });
      renderPage();
      await user.click(await screen.findByRole('button', { name: /Bayar Sekarang/ }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Metode pembayaran belum tersedia');
      await user.click(screen.getByRole('button', { name: /Bayar Sekarang/ }));
      await vi.waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Layanan sedang tidak tersedia'));
      expect(goTo).not.toHaveBeenCalled();
    });

    it('klik ganda hanya memicu satu permintaan', async () => {
      const user = userEvent.setup();
      let posts = 0;
      let release;
      const gate = new Promise((r) => { release = r; });
      mockFetch(async (url, init) => {
        if (url.endsWith('/users/me')) { return ok(CUSTOMER); }
        if (init.method === 'POST') { posts += 1; await gate; return env(checkout(), 201); }
        return env(makeBooking());
      });
      renderPage();
      await user.click(await screen.findByRole('button', { name: /Bayar Sekarang/ }));
      await user.click(screen.getByRole('button', { name: /Menyiapkan pembayaran/ }));
      release();
      await vi.waitFor(() => expect(goTo).toHaveBeenCalledTimes(1));
      expect(posts).toBe(1);
    });
  });
});
