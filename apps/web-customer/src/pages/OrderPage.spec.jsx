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
import { mockMatchMedia } from '@travel-booking/ui/testing';
import { CUSTOMER, fail, jsonResponse, mockFetch, ok } from '../test/fetchMock.js';
import { makeBooking } from '../test/booking.js';
import { saveSession } from '../session/storage.js';

const BID = 'b0000000-0000-4000-8000-000000000001';
const TID = 'c0000000-0000-4000-8000-000000000001';
const env = (data, status = 200) => jsonResponse(status, { data, meta: { request_id: 'r', correlation_id: 'c', as_of: '2026-12-30T10:00:00Z' } });
const PAYMENT = (over = {}) => ({ id: 'p1', booking_id: BID, status: 'SUCCESS', amount: 700000, currency: 'IDR', paid_at: '2026-12-30T10:05:00Z', verified_at: '2026-12-30T10:05:02Z', updated_at: '2026-12-30T10:05:02Z', checkout: null, ...over });

// Judul status dibedakan dari judul bagian ("Perjalanan", "Rincian pembayaran") yang juga h2.
const HERO = { level: 2, name: /^(Pembayaran|Memverifikasi|Menunggu) / };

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
          <Route path="/tiket/:id" element={<div>HALAMAN TIKET</div>} />
          <Route path="/cari" element={<div>HALAMAN CARI</div>} />
        </Routes>
      </SessionProvider></MotionProvider>
    </MemoryRouter></StrictMode>
  );
}

function api({ booking, payment = () => env(PAYMENT()), tickets = () => env({ booking_id: BID, issuance_status: 'ISSUED', tickets: [{ id: TID }] }), detail = () => fail(503, 'UPSTREAM_UNAVAILABLE') }) {
  return mockFetch((url, init) => {
    if (url.endsWith('/users/me')) { return ok(CUSTOMER); }
    if (url.endsWith('/status')) { return booking(init); }
    if (url.endsWith('/payment')) { return payment(init); }
    if (url.endsWith('/tickets')) { return tickets(init); }
    if (/\/bookings\/[^/]+$/.test(url)) { return detail(init); }
    throw new Error(`panggilan tak terduga ${url}`);
  });
}

describe('OrderPage (layar 07)', () => {
  beforeEach(() => { sessionStorage.clear(); saveSession({ accessToken: 'tok.en.value', expiresAt: Date.now() + 600000 }); ORDER_POLL.pollMs = 3000; ORDER_POLL.maxPollMs = 300000; });
  afterEach(() => { vi.useRealTimers(); });

  it('CONFIRMED + ISSUED: "Pembayaran Berhasil", total, waktu bayar WIB, tiket diterbitkan', async () => {
    api({ booking: () => env(makeBooking({ status: 'CONFIRMED', issuance_status: 'ISSUED', confirmed_at: '2026-12-30T10:05:03Z' })) });
    renderAt();
    expect(await screen.findByRole('heading', HERO)).toHaveTextContent('Pembayaran Berhasil!');
    expect(screen.getByText('Terkonfirmasi')).toBeInTheDocument();
    expect(screen.getAllByText('Diterbitkan').length).toBeGreaterThan(0);
    expect(screen.getByText('Rp700.000')).toBeInTheDocument();
    expect(await screen.findByText('30 Des 2026, 17:05 WIB')).toBeInTheDocument();
  });

  it('CONFIRMED tapi tiket belum terbit: tetap berhasil, tiket "sedang diterbitkan", tanpa suruh bayar ulang; polling sampai ISSUED', async () => {
    ORDER_POLL.pollMs = 30;
    let n = 0;
    api({ booking: () => env(makeBooking({ status: 'CONFIRMED', issuance_status: ++n < 3 ? 'PENDING' : 'ISSUED' })) });
    renderAt();
    expect(await screen.findByText('Sedang diterbitkan', { selector: '.badge' })).toBeInTheDocument();
    expect(screen.getByRole('heading', HERO)).toHaveTextContent('Pembayaran Berhasil!');
    expect(screen.getByText(/tidak perlu membayar ulang/)).toBeInTheDocument();
    expect(await screen.findByText('Diterbitkan', { selector: '.badge' }, { timeout: 3000 })).toBeInTheDocument();
    expect(n).toBeGreaterThanOrEqual(3);
  });

  it('RETRY_REQUIRED: pesan tertunda, bukan gagal', async () => {
    api({ booking: () => env(makeBooking({ status: 'CONFIRMED', issuance_status: 'RETRY_REQUIRED' })) });
    renderAt();
    expect(await screen.findByText('Penerbitan tertunda', { selector: '.badge' })).toBeInTheDocument();
    expect(screen.getByRole('heading', HERO)).toHaveTextContent('Pembayaran Berhasil!');
  });

  it('CONFIRMING: "Memverifikasi", TIDAK menyebut berhasil, polling berlanjut sampai CONFIRMED', async () => {
    ORDER_POLL.pollMs = 30;
    let n = 0;
    api({ booking: () => env(makeBooking({ status: ++n < 3 ? 'CONFIRMING' : 'CONFIRMED', issuance_status: 'ISSUED' })) });
    renderAt();
    const h1 = await screen.findByRole('heading', HERO);
    expect(h1).toHaveTextContent('Memverifikasi');
    expect(h1).not.toHaveTextContent('Berhasil');
    await vi.waitFor(() => expect(screen.getByRole('heading', HERO)).toHaveTextContent('Pembayaran Berhasil!'), { timeout: 3000 });
  });

  it('PENDING_PAYMENT setelah kembali dari provider: menunggu konfirmasi, bukan sukses; ada tautan kembali bayar', async () => {
    api({ booking: () => env(makeBooking()), payment: () => env(PAYMENT({ status: 'PENDING', paid_at: null, verified_at: null })) });
    renderAt();
    const h1 = await screen.findByRole('heading', HERO);
    expect(h1).toHaveTextContent('Menunggu');
    expect(h1).not.toHaveTextContent('Berhasil');
    expect(screen.getByRole('link', { name: 'kembali ke halaman pembayaran' })).toHaveAttribute('href', `/pesanan/${BID}/bayar`);
  });

  it('PAYMENT_EXCEPTION: perlu ditinjau petugas, tanpa klaim gagal/berhasil', async () => {
    api({ booking: () => env(makeBooking({ status: 'PAYMENT_EXCEPTION' })) });
    renderAt();
    const h1 = await screen.findByRole('heading', HERO);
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
    expect(await screen.findByRole('heading', HERO)).toHaveTextContent('Pembayaran Berhasil!');
  });

  it('PUB-33 gagal/404 tidak merusak halaman (hanya pelengkap)', async () => {
    api({ booking: () => env(makeBooking({ status: 'CONFIRMED', issuance_status: 'ISSUED' })), payment: () => fail(404, 'PAYMENT_NOT_FOUND') });
    renderAt();
    expect(await screen.findByRole('heading', HERO)).toHaveTextContent('Pembayaran Berhasil!');
    expect(screen.queryByText('Dibayar')).not.toBeInTheDocument();
  });
});

describe('OrderPage — e-ticket dan ringkasan perjalanan (F05)', () => {
  beforeEach(() => { sessionStorage.clear(); saveSession({ accessToken: 'tok.en.value', expiresAt: Date.now() + 600000 }); });
  const DETAIL = () => env({ booking: { ...makeBooking({ status: 'CONFIRMED', issuance_status: 'ISSUED' }), trip_snapshot: { origin_city: 'Surabaya', destination_city: 'Jakarta', boarding_point: 'Terminal Purabaya', dropping_point: 'Terminal Pulo Gebang', departure_at: '2027-01-02T10:00:00Z', arrival_at: '2027-01-02T22:00:00Z' }, items: [{ id: 'i1', seat_label: '1A', passenger_name: 'Budi Satu' }, { id: 'i2', seat_label: '1B', passenger_name: 'Siti Dua' }] } });

  it('ISSUED: "Lihat E-ticket" menjadi tautan ke tiket pertama (PUB-39)', async () => {
    api({ booking: () => env(makeBooking({ status: 'CONFIRMED', issuance_status: 'ISSUED' })) });
    renderAt();
    expect(await screen.findByRole('link', { name: /Lihat E-ticket/ })).toHaveAttribute('href', `/tiket/${TID}`);
  });

  it('banyak tiket: jumlah ditampilkan', async () => {
    api({ booking: () => env(makeBooking({ status: 'CONFIRMED', issuance_status: 'ISSUED' })), tickets: () => env({ booking_id: BID, issuance_status: 'ISSUED', tickets: [{ id: TID }, { id: 'c0000000-0000-4000-8000-000000000002' }] }) });
    renderAt();
    expect(await screen.findByRole('link', { name: /Lihat E-ticket \(2\)/ })).toBeInTheDocument();
  });

  it('belum ISSUED: tombol nonaktif dan tidak memanggil PUB-39', async () => {
    let called = false;
    api({ booking: () => env(makeBooking({ status: 'CONFIRMED', issuance_status: 'PENDING' })), tickets: () => { called = true; return env({}); } });
    renderAt();
    expect(await screen.findByRole('button', { name: /Lihat E-ticket/ })).toBeDisabled();
    expect(screen.getByText(/setelah selesai diterbitkan/)).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it('PUB-39 gagal: pesan + tombol muat ulang; status pesanan tetap benar', async () => {
    let up = false;
    api({ booking: () => env(makeBooking({ status: 'CONFIRMED', issuance_status: 'ISSUED' })), tickets: () => (up ? env({ booking_id: BID, issuance_status: 'ISSUED', tickets: [{ id: TID }] }) : fail(503, 'UPSTREAM_UNAVAILABLE')) });
    renderAt();
    const retry = await screen.findByRole('button', { name: /Muat e-ticket/ });
    expect(screen.getByRole('heading', HERO)).toHaveTextContent('Pembayaran Berhasil!');
    up = true;
    await userEvent.setup().click(retry);
    expect(await screen.findByRole('link', { name: /Lihat E-ticket/ })).toBeInTheDocument();
  });

  it('ringkasan perjalanan dari PUB-44 (rute, waktu WIB, penumpang per kursi); bila PUB-44 gagal halaman tetap tampil', async () => {
    api({ booking: () => env(makeBooking({ status: 'CONFIRMED', issuance_status: 'ISSUED' })), detail: DETAIL });
    const { unmount } = renderAt();
    expect(await screen.findByText('Terminal Purabaya')).toBeInTheDocument();
    expect(screen.getByText('Surabaya')).toBeInTheDocument();
    expect(screen.getByText('Sab, 2 Jan 2027, 17:00 WIB')).toBeInTheDocument();
    expect(screen.getByText('17:00')).toBeInTheDocument();
    expect(screen.getByText('Budi Satu')).toBeInTheDocument();
    expect(screen.getByText('Kursi 1B')).toBeInTheDocument();
    unmount();
    api({ booking: () => env(makeBooking({ status: 'CONFIRMED', issuance_status: 'ISSUED' })) });
    renderAt();
    expect(await screen.findByRole('heading', HERO)).toHaveTextContent('Pembayaran Berhasil!');
    expect(screen.queryByText('Terminal Purabaya')).not.toBeInTheDocument();
  });
});

describe('PaymentReturnPage', () => {
  beforeEach(() => { sessionStorage.clear(); saveSession({ accessToken: 'tok.en.value', expiresAt: Date.now() + 600000 }); });

  it('mengarahkan ke halaman pesanan dari penanda, mengabaikan query provider (bukan bukti bayar)', async () => {
    sessionStorage.setItem('tb.pay.v1', JSON.stringify({ bookingId: BID }));
    api({ booking: () => env(makeBooking({ status: 'PENDING_PAYMENT' })), payment: () => env(PAYMENT({ status: 'PENDING', paid_at: null })) });
    renderAt('/pembayaran/selesai?order_id=X&status_code=200&transaction_status=settlement');
    const h1 = await screen.findByRole('heading', HERO);
    expect(h1).not.toHaveTextContent('Berhasil'); // "settlement" di URL tidak dipercaya
    expect(sessionStorage.getItem('tb.pay.v1')).toBeNull();
  });

  it('tanpa penanda (tab/sesi lain) menuju riwayat', async () => {
    mockFetch((url) => (url.endsWith('/users/me') ? ok(CUSTOMER) : fail(500, 'INTERNAL_ERROR')));
    renderAt('/pembayaran/selesai?transaction_status=settlement');
    expect(await screen.findByText('HALAMAN RIWAYAT')).toBeInTheDocument();
  });
});
