import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { HistoryPage } from './HistoryPage.jsx';
import { MotionProvider } from '../motion/MotionProvider.jsx';
import { RequireAuth } from '../session/RequireAuth.jsx';
import { SessionProvider } from '../session/SessionProvider.jsx';
import { mockMatchMedia } from '@travel-booking/ui/testing';
import { CUSTOMER, fail, jsonResponse, mockFetch, ok } from '../test/fetchMock.js';
import { makeBooking } from '../test/booking.js';
import { saveSession } from '../session/storage.js';

const item = (n, over = {}) => makeBooking({
  id: `b000000${n}-0000-4000-8000-000000000001`, origin_city: 'Surabaya', destination_city: 'Jakarta', departure_at: '2027-01-02T10:00:00Z', ...over
});
const list = (data, hasMore = false, page = 1) => jsonResponse(200, { data, meta: { request_id: 'r', correlation_id: 'c', page, limit: 10, has_more: hasMore } });

function renderPage() {
  mockMatchMedia(true);
  return render(
    <MemoryRouter initialEntries={['/pesanan']}>
      <MotionProvider><SessionProvider>
        <Routes><Route path="/pesanan" element={<RequireAuth><HistoryPage /></RequireAuth>} /></Routes>
      </SessionProvider></MotionProvider>
    </MemoryRouter>
  );
}
function api(handler) {
  return mockFetch((url, init) => (url.endsWith('/users/me') ? ok(CUSTOMER) : handler(new URL(url, 'http://x'), init)));
}

describe('HistoryPage (layar 09)', () => {
  beforeEach(() => { sessionStorage.clear(); saveSession({ accessToken: 'tok.en.value', expiresAt: Date.now() + 600000 }); });

  it('menampilkan rute, waktu WIB, kursi, kode, total, status bertulisan, dan aksi sesuai status', async () => {
    api(() => list([
      item(1, { status: 'PENDING_PAYMENT' }),
      item(2, { status: 'CONFIRMED', issuance_status: 'ISSUED', seat_count: 1, total_amount: 350000 }),
      item(3, { status: 'EXPIRED' })
    ]));
    renderPage();
    const cards = await screen.findAllByRole('listitem');
    expect(cards).toHaveLength(3);
    expect(within(cards[0]).getByText('Surabaya → Jakarta')).toBeInTheDocument();
    expect(within(cards[0]).getByText('Menunggu bayar', { selector: '.badge' })).toBeInTheDocument();
    expect(within(cards[0]).getByText('2 Jan 2027, 17:00 WIB')).toBeInTheDocument();
    expect(within(cards[0]).getByText('2 kursi')).toBeInTheDocument();
    expect(within(cards[0]).getByText(/BKG-B0000001/)).toBeInTheDocument();
    expect(within(cards[0]).getByText('Rp700.000')).toBeInTheDocument();
    expect(within(cards[0]).getByRole('link', { name: /Lanjut bayar/ })).toHaveAttribute('href', '/pesanan/b0000001-0000-4000-8000-000000000001/bayar');
    expect(within(cards[1]).getByText('Terkonfirmasi', { selector: '.badge' })).toBeInTheDocument();
    expect(within(cards[1]).getByRole('link', { name: /Lihat tiket/ })).toHaveAttribute('href', '/pesanan/b0000002-0000-4000-8000-000000000001/tiket');
    expect(within(cards[2]).getByText('Kedaluwarsa', { selector: '.badge' })).toBeInTheDocument();
    expect(within(cards[2]).getByRole('link', { name: /Detail/ })).toBeInTheDocument();
  });

  it('filter status mengirim satu status ke server dan memuat ulang dari halaman 1', async () => {
    const user = userEvent.setup();
    const seen = [];
    api((url) => { seen.push(url.searchParams.get('status')); return list([item(1, { status: url.searchParams.get('status') || 'CONFIRMED' })]); });
    renderPage();
    await screen.findAllByRole('listitem');
    await user.click(screen.getByRole('button', { name: 'Dibatalkan' }));
    expect(await screen.findByText('Dibatalkan', { selector: '.badge' })).toBeInTheDocument();
    expect(seen).toEqual([null, 'CANCELLED']);
    expect(screen.getByRole('button', { name: 'Dibatalkan' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('paginasi: "Muat lebih banyak" menambah daftar dengan page berikutnya sampai has_more false', async () => {
    const user = userEvent.setup();
    const pages = [];
    api((url) => {
      const page = Number(url.searchParams.get('page'));
      pages.push([page, url.searchParams.get('limit')]);
      return list([item(page)], page < 2, page);
    });
    renderPage();
    await screen.findAllByRole('listitem');
    await user.click(screen.getByRole('button', { name: 'Muat lebih banyak' }));
    await vi.waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));
    expect(pages).toEqual([[1, '10'], [2, '10']]);
    expect(screen.queryByRole('button', { name: 'Muat lebih banyak' })).not.toBeInTheDocument();
  });

  it('kosong: ajakan mencari jadwal; error: pesan + coba lagi', async () => {
    let up = false;
    api(() => (up ? list([]) : fail(503, 'UPSTREAM_UNAVAILABLE')));
    renderPage();
    const retry = await screen.findByRole('button', { name: 'Coba lagi' });
    up = true;
    await userEvent.setup().click(retry);
    expect(await screen.findByText('Belum ada pesanan')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cari jadwal' })).toHaveAttribute('href', '/cari');
  });

  it('mengirim token dan hanya meminta riwayat milik sendiri (tanpa parameter pemilik dari klien)', async () => {
    const f = api(() => list([]));
    renderPage();
    await screen.findByText('Belum ada pesanan');
    const call = f.mock.calls.find(([u]) => String(u).includes('/bookings'));
    expect(call[1].headers.Authorization).toBe('Bearer tok.en.value');
    expect(String(call[0])).not.toMatch(/customer/i);
  });
});
