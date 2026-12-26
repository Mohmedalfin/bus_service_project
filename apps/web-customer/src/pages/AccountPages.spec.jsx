import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { App } from '../App.jsx';
import { MotionProvider } from '../motion/MotionProvider.jsx';
import { SessionProvider } from '../session/SessionProvider.jsx';
import { saveSession } from '../session/storage.js';
import { makeBooking } from '../test/booking.js';
import { CUSTOMER, fail, jsonResponse, mockFetch, ok } from '../test/fetchMock.js';
import { mockMatchMedia } from '@travel-booking/ui/testing';

const HOUR = 3600e3;
const at = (ms) => new Date(Date.now() + ms).toISOString();
const list = (data) => jsonResponse(200, { data, meta: { page: 1, limit: 10, has_more: false } });
const confirmed = (id, over) => makeBooking({ id, status: 'CONFIRMED', issuance_status: 'ISSUED', origin_city: 'Surabaya', destination_city: 'Jakarta', updated_at: at(-HOUR), ...over });

function open(path, handler) {
  mockMatchMedia(true);
  const fetchFn = mockFetch((url, init) => (url.endsWith('/users/me') && !init.method?.match(/PATCH/) ? ok(CUSTOMER) : handler(new URL(url, 'http://x'), init)));
  render(<MemoryRouter initialEntries={[path]}><MotionProvider><SessionProvider><App /></SessionProvider></MotionProvider></MemoryRouter>);
  return fetchFn;
}
beforeEach(() => { sessionStorage.clear(); localStorage.clear(); saveSession({ accessToken: 'tok.en.value', expiresAt: Date.now() + 600000 }); });

describe('ProfilePage', () => {
  it('hanya mengirim field yang berubah (PUB-04) dan menampilkan jawaban server', async () => {
    const user = userEvent.setup();
    const bodies = [];
    open('/profil', (_url, init) => {
      if (init.method === 'PATCH') { bodies.push(JSON.parse(init.body)); return ok({ ...CUSTOMER, phone: '+6281234567890' }); }
      return list([]);
    });
    await user.click(await screen.findByRole('button', { name: 'Ubah' }));
    const dialog = screen.getByRole('dialog', { name: 'Ubah data diri' });
    await user.type(within(dialog).getByLabelText(/Telepon/), '0812 3456 7890');
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByText('+6281234567890')).toBeInTheDocument();
    expect(bodies).toEqual([{ phone: '0812 3456 7890' }]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Data diri tersimpan.')).toBeInTheDocument();
  });
  it('validasi klien menahan permintaan; galat server tampil di dalam dialog', async () => {
    const user = userEvent.setup();
    let patches = 0;
    open('/profil', (_url, init) => { if (init.method === 'PATCH') { patches += 1; return fail(503, 'UPSTREAM_UNAVAILABLE'); } return list([]); });
    await user.click(await screen.findByRole('button', { name: 'Ubah' }));
    const dialog = screen.getByRole('dialog');
    const name = within(dialog).getByLabelText('Nama lengkap');
    await user.clear(name);
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    expect(within(dialog).getByText('Nama wajib diisi.')).toBeInTheDocument();
    expect(patches).toBe(0);
    await user.type(name, 'Budi Baru');
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    expect(name).toHaveValue('Budi Baru');
  });
});

describe('keluar dari halaman terlindungi', () => {
  it('mendarat di beranda sebagai tamu, bukan di /masuk (regresi)', async () => {
    const user = userEvent.setup();
    open('/profil', () => list([]));
    await user.click(await screen.findByRole('button', { name: 'Keluar' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Keluar' }));
    expect(await screen.findByRole('button', { name: 'Cari Jadwal' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Masuk atau daftar' })).toBeInTheDocument();
    expect(sessionStorage.getItem('tb.session.v1')).toBeNull();
  });
});

describe('TicketsPage', () => {
  it('hanya pesanan CONFIRMED, dipisah akan datang dan sudah lewat', async () => {
    const seen = [];
    open('/tiket', (url) => { seen.push(url.searchParams.get('status')); return list([confirmed('b1', { departure_at: at(48 * HOUR) }), confirmed('b2', { departure_at: at(-48 * HOUR), origin_city: 'Malang' }), confirmed('b3', { departure_at: at(24 * HOUR), origin_city: 'Solo' })]); });
    const upcoming = (await screen.findByRole('heading', { name: 'Akan datang' })).closest('section');
    expect(within(upcoming).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Solo → Jakarta', 'Surabaya → Jakarta']); // terdekat lebih dulu
    expect(within(screen.getByRole('heading', { name: 'Sudah lewat' }).closest('section')).getByText('Malang → Jakarta')).toBeInTheDocument();
    expect(seen).toContain('CONFIRMED');
  });
});

describe('BookingTicketPage', () => {
  it('tanpa tiket atau gagal: membuka halaman pesanan, bukan halaman kosong', async () => {
    open('/pesanan/b0000000-0000-4000-8000-000000000001/tiket', (url) => {
      if (url.pathname.endsWith('/tickets')) { return fail(404, 'NOT_FOUND'); }
      if (url.pathname.endsWith('/status')) { return ok(makeBooking({ status: 'CONFIRMED', issuance_status: 'PENDING' })); }
      return url.pathname.endsWith('/bookings') ? list([]) : fail(503, 'UPSTREAM_UNAVAILABLE');
    });
    expect(await screen.findByText('Sedang diterbitkan')).toBeInTheDocument();
  });
});

describe('NotificationsPage', () => {
  it('belum dibaca / tandai semua dibaca; tanda bertahan di perangkat', async () => {
    const user = userEvent.setup();
    open('/notifikasi', () => list([confirmed('b1', { departure_at: at(HOUR) }), confirmed('b2', { departure_at: at(HOUR) })]));
    await user.click(await screen.findByRole('button', { name: 'Tandai semua dibaca' }));
    expect(screen.queryByRole('button', { name: 'Tandai semua dibaca' })).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('tb.notif-read.v1:u1'))).toHaveLength(2);
  });
  it('gagal memuat tidak ditampilkan sebagai "tidak ada notifikasi"', async () => {
    let up = false;
    open('/notifikasi', () => (up ? list([]) : fail(503, 'UPSTREAM_UNAVAILABLE')));
    const retry = await screen.findByRole('button', { name: 'Coba lagi' });
    up = true;
    await userEvent.setup().click(retry);
    expect(await screen.findByText('Belum ada notifikasi')).toBeInTheDocument();
  });
  it('tamu diarahkan ke halaman masuk', async () => {
    sessionStorage.clear();
    open('/notifikasi', () => list([]));
    expect(await screen.findByRole('button', { name: 'Masuk' })).toBeInTheDocument();
  });
});
