import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { TicketPage } from './TicketPage.jsx';
import { MotionProvider } from '../motion/MotionProvider.jsx';
import { RequireAuth } from '../session/RequireAuth.jsx';
import { SessionProvider } from '../session/SessionProvider.jsx';
import { mockMatchMedia } from '../test/matchMedia.js';
import { CUSTOMER, fail, jsonResponse, mockFetch, ok } from '../test/fetchMock.js';
import { saveSession } from '../session/storage.js';

const BID = 'b0000000-0000-4000-8000-000000000001';
const T1 = 'c0000000-0000-4000-8000-000000000001';
const T2 = 'c0000000-0000-4000-8000-000000000002';
const QR = 'Xk3_9aQ-Lm0pZr7uVbN2cYd5eFgH8iJkL1mOqRsTuVw';
const env = (data, status = 200) => jsonResponse(status, { data, meta: { request_id: 'r', correlation_id: 'c', as_of: '2026-12-30T10:00:00Z' } });
const ticket = (id, over = {}) => ({
  id, ticket_number: id === T1 ? 'TKT-AAAA1111BBBB' : 'TKT-CCCC2222DDDD', booking_id: BID, booking_item_id: `i-${id}`, schedule_id: 's', seat_label: id === T1 ? '1A' : '1B',
  passenger_name: id === T1 ? 'Budi Satu' : 'Siti Dua', status: 'ISSUED', issued_at: '2026-12-30T10:05:05Z', used_at: null,
  trip_snapshot: { origin_city: 'Surabaya', destination_city: 'Jakarta', boarding_point: 'Terminal Purabaya', dropping_point: 'Terminal Pulo Gebang', departure_at: '2027-01-02T10:00:00Z', arrival_at: '2027-01-02T22:00:00Z' },
  qr_code: QR, ...over
});
const summary = (id) => { const t = ticket(id); delete t.trip_snapshot; delete t.qr_code; return t; };

function renderAt(path = `/tiket/${T1}`) {
  mockMatchMedia(true);
  return render(
    <MemoryRouter initialEntries={[path]}>
      <MotionProvider><SessionProvider>
        <Routes>
          <Route path="/tiket/:ticketId" element={<RequireAuth><TicketPage /></RequireAuth>} />
          <Route path="/pesanan/:id" element={<div>HALAMAN PESANAN</div>} />
          <Route path="/pesanan" element={<div>HALAMAN RIWAYAT</div>} />
        </Routes>
      </SessionProvider></MotionProvider>
    </MemoryRouter>
  );
}

function api({ detail, list }) {
  return mockFetch((url, init) => {
    if (url.endsWith('/users/me')) { return ok(CUSTOMER); }
    const m = url.match(/\/tickets\/([^/?]+)$/);
    if (m) { return detail(m[1], init); }
    if (url.endsWith('/tickets')) { return list(init); }
    throw new Error(`panggilan tak terduga ${url}`);
  });
}
const two = () => env({ booking_id: BID, issuance_status: 'ISSUED', tickets: [summary(T1), summary(T2)] });

describe('TicketPage (layar 08)', () => {
  beforeEach(() => { sessionStorage.clear(); saveSession({ accessToken: 'tok.en.value', expiresAt: Date.now() + 600000 }); });

  it('menampilkan rute, waktu WIB, kursi, penumpang, nomor tiket, dan QR; nilai QR tidak tampil sebagai teks', async () => {
    api({ detail: (id) => env(ticket(id)), list: () => two() });
    const { container } = renderAt();
    expect(await screen.findByRole('img', { name: 'Kode QR tiket' })).toBeInTheDocument();
    expect(screen.getByText('SUR')).toBeInTheDocument();
    expect(screen.getByText('JAK')).toBeInTheDocument();
    expect(screen.getByText('2 Jan · 17:00')).toBeInTheDocument();
    expect(screen.getByText('3 Jan · 05:00')).toBeInTheDocument();
    expect(screen.getByText('Budi Satu', { selector: '.value' })).toBeInTheDocument();
    expect(screen.getAllByText('TKT-AAAA1111BBBB').length).toBeGreaterThan(0);
    expect(screen.getByText('Terminal Purabaya')).toBeInTheDocument();
    expect(screen.getByText('Diterbitkan', { selector: '.chip' })).toBeInTheDocument();
    expect(container.innerHTML).not.toContain(QR);
  });

  it('tab per penumpang (satu tiket per penumpang) berpindah ke tiket saudara', async () => {
    const user = userEvent.setup();
    api({ detail: (id) => env(ticket(id)), list: () => two() });
    renderAt();
    const tab2 = await screen.findByRole('link', { name: /1B · Siti Dua/ });
    expect(screen.getByRole('link', { name: /1A · Budi Satu/ })).toHaveAttribute('aria-current', 'page');
    await user.click(tab2);
    expect(await screen.findByText('Siti Dua', { selector: '.value' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /1B · Siti Dua/ })).toHaveAttribute('aria-current', 'page');
  });

  it('USED: tanpa QR, menyatakan sudah digunakan beserta waktu check-in', async () => {
    api({ detail: (id) => env(ticket(id, { status: 'USED', used_at: '2027-01-02T09:30:00Z' })), list: () => two() });
    renderAt();
    expect(await screen.findByText('Sudah digunakan', { selector: '.chip' })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Kode QR tiket' })).not.toBeInTheDocument();
    expect(screen.getByText(/Check-in 2 Jan · 16:30 WIB/)).toBeInTheDocument();
  });

  it('tiket orang lain / tidak ada => tidak ditemukan tanpa detail', async () => {
    api({ detail: () => fail(404, 'NOT_FOUND'), list: () => fail(404, 'NOT_FOUND') });
    renderAt();
    expect(await screen.findByRole('alert')).toHaveTextContent('Tiket tidak ditemukan');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('gangguan layanan => pesan + coba lagi; daftar saudara gagal tidak menutup tiket', async () => {
    let up = false;
    api({ detail: (id) => (up ? env(ticket(id)) : fail(503, 'UPSTREAM_UNAVAILABLE')), list: () => fail(503, 'UPSTREAM_UNAVAILABLE') });
    renderAt();
    const retry = await screen.findByRole('button', { name: 'Coba lagi' });
    up = true;
    await userEvent.setup().click(retry);
    expect(await screen.findByRole('img', { name: 'Kode QR tiket' })).toBeInTheDocument();
    expect(await screen.findByText(/Tiket penumpang lain belum dapat dimuat/)).toBeInTheDocument();
  });

  it('mengirim token pemilik dan tidak menaruh QR di URL, storage, atau konsol', async () => {
    const spy = vi.spyOn(console, 'log');
    const f = api({ detail: (id) => env(ticket(id)), list: () => two() });
    renderAt();
    await screen.findByRole('img', { name: 'Kode QR tiket' });
    const calls = f.mock.calls.map(([u, init]) => [String(u), init]);
    expect(calls.every(([u]) => !u.includes(QR))).toBe(true);
    expect(calls.find(([u]) => u.endsWith(`/tickets/${T1}`))[1].headers.Authorization).toBe('Bearer tok.en.value');
    expect(JSON.stringify({ ...sessionStorage, ...localStorage })).not.toContain(QR);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
