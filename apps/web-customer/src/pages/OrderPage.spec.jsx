import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StrictMode } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ORDER_POLL, OrderPage } from './OrderPage.jsx';
import { PaymentReturnPage } from './PaymentReturnPage.jsx';
import { MotionProvider } from '../motion/MotionProvider.jsx';
import { RequireAuth } from '../session/RequireAuth.jsx';
import { SessionProvider } from '../session/SessionProvider.jsx';
import { mockMatchMedia } from '../test/matchMedia.js';
import { CUSTOMER, fail, jsonResponse, mockFetch, ok } from '../test/fetchMock.js';
import { makeBooking } from '../test/booking.js';
import { saveSession } from '../session/storage.js';

const BID = 'b0000000-0000-4000-8000-000000000001';
const env = (data, status = 200) => jsonResponse(status, { data, meta: { request_id: 'r', correlation_id: 'c', as_of: '2026-12-30T10:00:00Z' } });
const PAYMENT = (over = {}) => ({ id: 'p1', booking_id: BID, status: 'SUCCESS', amount: 700000, currency: 'IDR', paid_at: '2026-12-30T10:05:00Z', verified_at: '2026-12-30T10:05:02Z', updated_at: '2026-12-30T10:05:02Z', checkout: null, ...over });

function renderAt(path = `/pesanan/${BID}`) {
  mockMatchMedia(true);
  return render(
    <StrictMode><MemoryRouter initialEntries={[path]}>
      <MotionProvider><SessionProvider>
        <Routes>
          <Route path="/pesanan/:bookingId" element={<RequireAuth><OrderPage /></RequireAuth>} />
          <Route path="/pesanan/:bookingId/bayar" element={<div>HALAMAN BAYAR</div>} />
          <Route path="/pesanan" element={<div>HALAMAN RIWAYAT</div>} />
          <Route path="/pembayaran/selesai" element={<RequireAuth><PaymentReturnPage /></RequireAuth>} />
          <Route path="/cari" element={<div>HALAMAN CARI</div>} />
        </Routes>
      </SessionProvider></MotionProvider>
    </MemoryRouter></StrictMode>
  );
}

function api({ booking, payment = () => env(PAYMENT()) }) {
  return mockFetch((url, init) => {
    if (url.endsWith('/users/me')) { return ok(CUSTOMER); }
    if (url.endsWith('/status')) { return booking(init); }
    if (url.endsWith('/payment')) { return payment(init); }
    throw new Error(`panggilan tak terduga ${url}`);
  });
}

describe('OrderPage (layar 07)', () => {
  beforeEach(() => { sessionStorage.clear(); saveSession({ accessToken: 'tok.en.value', expiresAt: Date.now() + 600000 }); ORDER_POLL.pollMs = 3000; ORDER_POLL.maxPollMs = 300000; });
  afterEach(() => { vi.useRealTimers(); });

  it('CONFIRMED + ISSUED: "Pembayaran Berhasil", total, waktu bayar WIB, tiket diterbitkan', async () => {
    api({ booking: () => env(makeBooking({ status: 'CONFIRMED', issuance_status: 'ISSUED', confirmed_at: '2026-12-30T10:05:03Z' })) });
    renderAt();
    expect(await screen.findByRole('heading', { level: 2 })).toHaveTextContent('Pembayaran Berhasil!');
    expect(screen.getByText('Terkonfirmasi')).toBeInTheDocument();
    expect(screen.getAllByText('Diterbitkan').length).toBeGreaterThan(0);
    expect(screen.getByText('Rp700.000')).toBeInTheDocument();
    expect(await screen.findByText('30 Des 2026 · 17:05 WIB')).toBeInTheDocument();
  });

  it('CONFIRMED tapi tiket belum terbit: tetap berhasil, tiket "sedang diterbitkan", tanpa suruh bayar ulang; polling sampai ISSUED', async () => {
    ORDER_POLL.pollMs = 30;
    let n = 0;
    api({ booking: () => env(makeBooking({ status: 'CONFIRMED', issuance_status: ++n < 3 ? 'PENDING' : 'ISSUED' })) });
    renderAt();
    expect(await screen.findByText('Sedang diterbitkan', { selector: '.chip' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Pembayaran Berhasil!');
    expect(screen.getByText(/tidak perlu membayar ulang/)).toBeInTheDocument();
    expect(await screen.findByText('Diterbitkan', { selector: '.chip' }, { timeout: 3000 })).toBeInTheDocument();
    expect(n).toBeGreaterThanOrEqual(3);
  });

  it('RETRY_REQUIRED: pesan tertunda, bukan gagal', async () => {
    api({ booking: () => env(makeBooking({ status: 'CONFIRMED', issuance_status: 'RETRY_REQUIRED' })) });
    renderAt();
    expect(await screen.findByText('Penerbitan tertunda', { selector: '.chip' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Pembayaran Berhasil!');
  });

  it('CONFIRMING: "Memverifikasi", TIDAK menyebut berhasil, polling berlanjut sampai CONFIRMED', async () => {
    ORDER_POLL.pollMs = 30;
    let n = 0;
    api({ booking: () => env(makeBooking({ status: ++n < 3 ? 'CONFIRMING' : 'CONFIRMED', issuance_status: 'ISSUED' })) });
    renderAt();
    const h1 = await screen.findByRole('heading', { level: 2 });
    expect(h1).toHaveTextContent('Memverifikasi');
    expect(h1).not.toHaveTextContent('Berhasil');
    await vi.waitFor(() => expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Pembayaran Berhasil!'), { timeout: 3000 });
  });

  it('PENDING_PAYMENT setelah kembali dari provider: menunggu konfirmasi, bukan sukses; ada tautan kembali bayar', async () => {
    api({ booking: () => env(makeBooking()), payment: () => env(PAYMENT({ status: 'PENDING', paid_at: null, verified_at: null })) });
    renderAt();
    const h1 = await screen.findByRole('heading', { level: 2 });
    expect(h1).toHaveTextContent('Menunggu');
    expect(h1).not.toHaveTextContent('Berhasil');
    expect(screen.getByRole('link', { name: 'kembali ke halaman pembayaran' })).toHaveAttribute('href', `/pesanan/${BID}/bayar`);
  });

  it('PAYMENT_EXCEPTION: perlu ditinjau petugas, tanpa klaim gagal/berhasil', async () => {
    api({ booking: () => env(makeBooking({ status: 'PAYMENT_EXCEPTION' })) });
    renderAt();
    const h1 = await screen.findByRole('heading', { level: 2 });
    expect(h1).toHaveTextContent('Perlu Ditinjau');
    expect(screen.getByText(/Jangan membayar ulang/)).toBeInTheDocument();
  });

  it.each(['EXPIRED', 'CANCELLED', 'FAILED', 'CLOSING', 'CREATING'])('status %s dialihkan ke layar hold', async (st) => {
    api({ booking: () => env(makeBooking({ status: st })) });
    renderAt();
    expect(await screen.findByText('HALAMAN BAYAR')).toBeInTheDocument();
  });

  it('polling berhenti setelah batas waktu dan menawarkan perbarui manual', async () => {
    ORDER_POLL.pollMs = 20; ORDER_POLL.maxPollMs = 120;
    let n = 0;
    api({ booking: () => { n += 1; return env(makeBooking({ status: 'CONFIRMING' })); } });
    renderAt();
    expect(await screen.findByText(/Pembaruan otomatis dihentikan/, undefined, { timeout: 3000 })).toBeInTheDocument();
    const frozen = n;
    await act(async () => { await new Promise((r) => setTimeout(r, 150)); });
    expect(n).toBe(frozen);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Perbarui status' }));
    await vi.waitFor(() => expect(n).toBeGreaterThan(frozen));
  });

  it('pesanan orang lain / tidak ada => tidak ditemukan, tanpa detail', async () => {
    api({ booking: () => fail(404, 'NOT_FOUND') });
    renderAt();
    expect(await screen.findByRole('alert')).toHaveTextContent('Pesanan tidak ditemukan');
  });

  it('gangguan layanan => pesan + tombol coba lagi yang memuat ulang', async () => {
    let up = false;
    api({ booking: () => (up ? env(makeBooking({ status: 'CONFIRMED', issuance_status: 'ISSUED' })) : fail(400, 'VALIDATION_FAILED')) });
    renderAt();
    const retry = await screen.findByRole('button', { name: 'Coba lagi' });
    up = true;
    await userEvent.setup().click(retry);
    expect(await screen.findByRole('heading', { level: 2 })).toHaveTextContent('Pembayaran Berhasil!');
  });

  it('PUB-33 gagal/404 tidak merusak halaman (hanya pelengkap)', async () => {
    api({ booking: () => env(makeBooking({ status: 'CONFIRMED', issuance_status: 'ISSUED' })), payment: () => fail(404, 'PAYMENT_NOT_FOUND') });
    renderAt();
    expect(await screen.findByRole('heading', { level: 2 })).toHaveTextContent('Pembayaran Berhasil!');
    expect(screen.queryByText('Dibayar')).not.toBeInTheDocument();
  });
});

describe('PaymentReturnPage', () => {
  beforeEach(() => { sessionStorage.clear(); saveSession({ accessToken: 'tok.en.value', expiresAt: Date.now() + 600000 }); });

  it('mengarahkan ke halaman pesanan dari penanda, mengabaikan query provider (bukan bukti bayar)', async () => {
    sessionStorage.setItem('tb.pay.v1', JSON.stringify({ bookingId: BID }));
    api({ booking: () => env(makeBooking({ status: 'PENDING_PAYMENT' })), payment: () => env(PAYMENT({ status: 'PENDING', paid_at: null })) });
    renderAt('/pembayaran/selesai?order_id=X&status_code=200&transaction_status=settlement');
    const h1 = await screen.findByRole('heading', { level: 2 });
    expect(h1).not.toHaveTextContent('Berhasil'); // "settlement" di URL tidak dipercaya
    expect(sessionStorage.getItem('tb.pay.v1')).toBeNull();
  });

  it('tanpa penanda (tab/sesi lain) menuju riwayat', async () => {
    mockFetch((url) => (url.endsWith('/users/me') ? ok(CUSTOMER) : fail(500, 'INTERNAL_ERROR')));
    renderAt('/pembayaran/selesai?transaction_status=settlement');
    expect(await screen.findByText('HALAMAN RIWAYAT')).toBeInTheDocument();
  });
});
