import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { fail, jsonResponse, mockFetch, mockMatchMedia, ok } from '@travel-booking/ui/testing';
import { App } from './App.jsx';
import { loadDecoder, readFrame, readPhoto } from './lib/readQr.js';
import { SessionProvider } from './session/SessionProvider.jsx';

vi.mock('./lib/readQr.js', () => ({ loadDecoder: vi.fn(), readFrame: vi.fn(), readPhoto: vi.fn() }));

const USER = { id: 'o1', email: 'p@example.test', full_name: 'Joko', role: 'OPERATOR', status: 'ACTIVE' };
const NOW = Date.parse('2026-12-26T05:20:00Z');
const TRIP = {
  schedule_id: 's1', origin_city: 'Surabaya', destination_city: 'Jakarta', boarding_point: 'Purabaya', dropping_point: 'Pulo Gebang',
  fleet_code: 'B', fleet_name: 'Eksekutif 07', vehicle_type: 'BUS', departure_at: '2026-12-26T06:00:00Z', arrival_at: '2026-12-26T16:00:00Z', status: 'PUBLISHED'
};
const pax = (seat, name, extra = {}) => ({ ticket_number: `T-${seat}`, seat_label: seat, passenger_name: name, status: 'ISSUED', checked_in_at: null, ...extra });
const PAX = [pax('10A', 'Sari Dewi'), pax('2A', 'Rina Wulandari'), pax('1A', 'Budi Santoso', { status: 'USED', checked_in_at: '2026-12-26T05:10:00Z' })];
const CODE = 'a'.repeat(43);
const OTHER = 'b'.repeat(43);
const VALID = { valid: true, reason_code: null, ticket: PAX[1] };

let api; // jawaban per endpoint, diganti tiap uji
let calls;
let track;
let getUserMedia;
let frame; // QR yang sedang di depan kamera
const sent = (part) => calls.filter((c) => c.url.includes(part));
const step = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
const press = (name) => user().click(screen.getByRole('button', { name }));
const show = async (code) => { frame = code; await step(400); };
const tab = () => screen.queryByText('Arahkan ke QR pada e-ticket');

function open(path = '/jadwal/s1/pindai') {
  return render(<MemoryRouter initialEntries={[path]}><SessionProvider><App /></SessionProvider></MemoryRouter>);
}
async function openCamera(path) {
  const view = open(path);
  await screen.findByText('Arahkan ke QR pada e-ticket');
  return view;
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: NOW });
  sessionStorage.setItem('tb.operator-session.v1', JSON.stringify({ accessToken: 't', expiresAt: NOW + 28800000 }));
  mockMatchMedia(true, { wide: false });
  calls = [];
  api = { duties: () => ok([TRIP]), manifest: () => ok(PAX), validate: () => ok(VALID), checkin: () => ok({}) };
  mockFetch((url, init) => {
    calls.push({ url, key: init.headers['Idempotency-Key'], body: init.body && JSON.parse(init.body) });
    const kind = url.includes('/validate') ? 'validate' : url.includes('/check-in') ? 'checkin' : url.includes('/manifest') ? 'manifest' : url.includes('/operator/') ? 'duties' : null;
    return kind ? api[kind](new URL(url, 'http://x')) : ok(USER);
  });
  frame = null;
  loadDecoder.mockResolvedValue();
  readFrame.mockImplementation(async () => frame);
  track = { stop: vi.fn(), addEventListener: vi.fn() };
  getUserMedia = vi.fn(async () => ({ getTracks: () => [track], getVideoTracks: () => [track] }));
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(640);
});
afterEach(() => {
  delete navigator.mediaDevices;
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('pindai (O3)', () => {
  it('tiket sah: kursi dan nama tampil, penumpang baru tercatat setelah dikonfirmasi', async () => {
    await openCamera();
    await show(CODE);
    const result = await screen.findByRole('group', { name: 'Tiket sah' });
    expect(result).toHaveTextContent('2A');
    expect(result).toHaveTextContent('Rina Wulandari');
    expect(result).toHaveFocus();
    expect(sent('/validate')[0].body).toEqual({ schedule_id: 's1', qr_code: CODE });
    expect(sent('/check-in')).toHaveLength(0);
    api.manifest = () => ok([PAX[0], { ...PAX[1], status: 'USED', checked_in_at: '2026-12-26T05:20:00Z' }, PAX[2]]);
    await press('Konfirmasi naik');
    expect(await screen.findByText('2A Rina Wulandari sudah naik')).toBeInTheDocument();
    expect(sent('/check-in')).toHaveLength(1);
    expect(sent('/check-in')[0].key).toMatch(/^[0-9a-f-]{36}$/);
    expect(await screen.findByText('2 dari 3')).toBeInTheDocument();
    expect(calls.some((c) => c.url.includes(CODE))).toBe(false);
  });

  it('batal tidak mencatat; QR yang sama tidak dibaca lagi sebelum hilang dari kamera', async () => {
    await openCamera();
    await show(CODE);
    await press('Batal');
    await step(4000);
    expect(sent('/validate')).toHaveLength(1);
    await show(null);
    await step(2000);
    await show(CODE);
    expect(sent('/validate')).toHaveLength(2);
    expect(sent('/check-in')).toHaveLength(0);
  });

  it('selama hasil tampil kamera tidak membaca QR lain', async () => {
    await openCamera();
    await show(CODE);
    await screen.findByText('Tiket sah');
    await show(OTHER);
    await step(3000);
    expect(sent('/validate')).toHaveLength(1);
  });

  it.each([
    ['TICKET_ALREADY_USED', PAX[2], 'Tiket sudah dipakai', 'Naik pukul 12:10 WIB'],
    ['CHECKIN_CLOSED', PAX[1], 'Di luar jam check-in', 'sampai pukul 13:00'],
    ['TICKET_INVALID', null, 'Tidak berlaku', 'bukan untuk Surabaya ke Jakarta pukul 13:00']
  ])('%s tidak dapat dikonfirmasi', async (reason, ticket, title, text) => {
    api.validate = () => ok({ valid: false, reason_code: reason, ticket });
    await openCamera();
    await show(CODE);
    expect(await screen.findByRole('group', { name: title })).toHaveTextContent(text);
    expect(screen.queryByRole('button', { name: 'Konfirmasi naik' })).not.toBeInTheDocument();
    await press('Pindai berikutnya');
    expect(tab()).toBeInTheDocument();
  });

  it('QR yang bukan e-ticket tidak dikirim ke server', async () => {
    await openCamera();
    await show('https://contoh.test/promo');
    expect(await screen.findByText('Bukan e-ticket')).toBeInTheDocument();
    expect(sent('/validate')).toHaveLength(0);
  });

  it('pemeriksaan gagal: ditulis belum diperiksa dan dapat diulang', async () => {
    api.validate = () => fail(503, 'UPSTREAM_UNAVAILABLE');
    await openCamera();
    await show(CODE);
    expect(await screen.findByRole('group', { name: 'Belum dapat diperiksa' })).toHaveTextContent('belum diperiksa');
    api.validate = () => ok(VALID);
    await press('Coba lagi');
    expect(await screen.findByText('Tiket sah')).toBeInTheDocument();
  });

  it('penyimpanan tanpa jawaban: tidak dinyatakan berhasil, dan coba lagi memakai kunci yang sama', async () => {
    api.checkin = () => { throw new TypeError('putus'); };
    await openCamera();
    await show(CODE);
    await screen.findByText('Tiket sah');
    await press('Konfirmasi naik');
    expect(await screen.findByRole('group', { name: 'Belum pasti tercatat' })).toHaveTextContent('2A');
    expect(screen.queryByText(/sudah naik$/, { selector: '.toast *' })).not.toBeInTheDocument();
    api.checkin = () => ok({});
    await press('Coba lagi');
    expect(await screen.findByText('2A Rina Wulandari sudah naik')).toBeInTheDocument();
    const keys = sent('/check-in').map((c) => c.key);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('didahului petugas lain: hasil terbaru dari server yang tampil', async () => {
    api.checkin = () => { api.validate = () => ok({ valid: false, reason_code: 'TICKET_ALREADY_USED', ticket: PAX[2] }); return fail(409, 'TICKET_ALREADY_USED'); };
    await openCamera();
    await show(CODE);
    await screen.findByText('Tiket sah');
    await press('Konfirmasi naik');
    expect(await screen.findByText('Tiket sudah dipakai')).toBeInTheDocument();
    expect(sent('/manifest')).toHaveLength(2); // jumlah naik diperbarui tanpa menunggu 30 detik
  });

  it('ditekan dua kali hanya satu permintaan', async () => {
    let done;
    api.checkin = () => new Promise((resolve) => { done = () => resolve(ok({})); });
    await openCamera();
    await show(CODE);
    await user().dblClick(await screen.findByRole('button', { name: 'Konfirmasi naik' }));
    expect(sent('/check-in')).toHaveLength(1);
    await act(async () => done());
    expect(await screen.findByText('2A Rina Wulandari sudah naik')).toBeInTheDocument();
  });

  it('hasil menutup tombol kamera; setelah ditutup fokus kembali ke panel pindai', async () => {
    await openCamera();
    await show(CODE);
    await screen.findByText('Tiket sah');
    expect(screen.getByText('Pakai foto').closest('[inert]')).not.toBeNull();
    await press('Batal');
    expect(screen.getByRole('region', { name: 'Pindai tiket' })).toHaveFocus();
    expect(screen.getByText('Pakai foto').closest('[inert]')).toBeNull();
  });

  it('pembaca QR gagal diunduh: ditulis, dan dapat dicoba lagi', async () => {
    loadDecoder.mockRejectedValue(new TypeError('putus'));
    readPhoto.mockRejectedValue(new TypeError('putus'));
    open();
    expect(await screen.findByRole('heading', { name: 'Pemindai belum dapat dimuat' })).toBeInTheDocument();
    expect(track.stop).toHaveBeenCalled();
    await user().upload(screen.getByLabelText('Foto QR'), new File(['x'], 'qr.png', { type: 'image/png' }));
    expect(await screen.findByText('Foto belum dibaca')).toBeInTheDocument();
    await press('Kembali');
    loadDecoder.mockResolvedValue();
    await press('Coba kamera lagi');
    expect(await screen.findByText('Arahkan ke QR pada e-ticket')).toBeInTheDocument();
  });

  it('foto yang sedang dibaca ditandai', async () => {
    let done;
    readPhoto.mockReturnValue(new Promise((resolve) => { done = resolve; }));
    await openCamera();
    await user().upload(screen.getByLabelText('Foto QR'), new File(['x'], 'qr.png', { type: 'image/png' }));
    expect(await screen.findByText('Membaca foto…')).toBeInTheDocument();
    await act(async () => done(CODE));
    expect(await screen.findByText('Tiket sah')).toBeInTheDocument();
  });

  it('batas pindai per menit: ditulis berapa lama menunggu, dan konfirmasi tetap dapat diulang', async () => {
    api.checkin = () => jsonResponse(429, { error: { code: 'RATE_LIMITED', message: 'x' } }, { 'retry-after': '20' });
    await openCamera();
    await show(CODE);
    await screen.findByText('Tiket sah');
    await press('Konfirmasi naik');
    expect(await screen.findByText('Terlalu banyak percobaan. Coba lagi dalam 20 detik.')).toBeInTheDocument();
    api.checkin = () => ok({});
    await press('Konfirmasi naik');
    expect(await screen.findByText('2A Rina Wulandari sudah naik')).toBeInTheDocument();
  });

  it('ponsel terkunci melewati jam berangkat: saat dibuka lagi kamera tidak menyala', async () => {
    await openCamera();
    vi.setSystemTime(NOW + 41 * 60000);
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(await screen.findByText('Check-in ditutup pukul')).toBeInTheDocument();
  });

  it('penugasan dicabut saat memindai', async () => {
    api.validate = () => fail(403, 'FORBIDDEN');
    await openCamera();
    await show(CODE);
    expect(await screen.findByText('Penugasan berubah')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ke Tugas saya' })).toHaveAttribute('href', '/');
  });

  it('kamera dimatikan saat pindah ke Penumpang dan saat layar ditinggalkan', async () => {
    const { unmount } = await openCamera();
    await user().click(screen.getByRole('link', { name: 'Penumpang' }));
    expect(track.stop).toHaveBeenCalledTimes(1);
    await user().click(screen.getByRole('link', { name: 'Pindai' }));
    await screen.findByText('Arahkan ke QR pada e-ticket');
    unmount();
    expect(track.stop).toHaveBeenCalledTimes(2);
  });

  it.each([['NotAllowedError', 'Kamera tidak diizinkan'], ['NotFoundError', 'Kamera tidak ditemukan'], ['NotReadableError', 'Kamera tidak dapat dibuka']])('%s: sebabnya ditulis, foto tetap dapat dipakai', async (name, title) => {
    getUserMedia.mockRejectedValue(Object.assign(new Error('x'), { name }));
    readPhoto.mockResolvedValue(CODE);
    open();
    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();
    await user().upload(screen.getByLabelText('Foto QR'), new File(['x'], 'qr.png', { type: 'image/png' }));
    expect(await screen.findByText('Tiket sah')).toBeInTheDocument();
  });

  it('alamat tanpa HTTPS: dijelaskan; foto tanpa QR ditolak dengan jelas', async () => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined });
    readPhoto.mockResolvedValue(null);
    open();
    expect(await screen.findByText(/hanya membuka kamera lewat HTTPS/)).toBeInTheDocument();
    await user().upload(screen.getByLabelText('Foto QR'), new File(['x'], 'qr.png', { type: 'image/png' }));
    expect(await screen.findByText('QR tidak terbaca')).toBeInTheDocument();
    expect(sent('/validate')).toHaveLength(0);
  });

  it.each([['2026-12-26T10:00:00Z', 'Check-in dibuka pukul', '16:00'], ['2026-12-26T05:00:00Z', 'Check-in ditutup pukul', '12:00']])('di luar jam check-in kamera tidak menyala (%s)', async (departure, title, time) => {
    api.duties = () => ok([{ ...TRIP, departure_at: departure }]);
    open();
    const panel = await screen.findByRole('region', { name: 'Pindai tiket' });
    expect(panel).toHaveTextContent(title);
    expect(panel).toHaveTextContent(time);
    expect(getUserMedia).not.toHaveBeenCalled();
  });
});

describe('penumpang (O4)', () => {
  it('urut kursi, jumlah naik, dan saringan', async () => {
    open('/jadwal/s1/penumpang');
    expect(await screen.findByRole('heading', { name: '1 dari 3 naik' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((li) => li.querySelector('b').textContent)).toEqual(['1A', '2A', '10A']);
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('Naik 12:10');
    expect(getUserMedia).not.toHaveBeenCalled();
    await press('Belum naik');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    await press('Sudah naik');
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('semua halaman manifest dimuat, 50 per halaman', async () => {
    api.manifest = (url) => jsonResponse(200, { data: [pax(`${url.searchParams.get('page')}A`, 'P')], meta: { page: 1, limit: 50, has_more: url.searchParams.get('page') === '1' } });
    open('/jadwal/s1/penumpang');
    expect(await screen.findAllByRole('listitem')).toHaveLength(2);
    expect(sent('/manifest')[0].url).toContain('limit=50');
  });

  it('hasil petugas lain muncul sendiri', async () => {
    open('/jadwal/s1/penumpang');
    await screen.findByText('1 dari 3 naik');
    api.manifest = () => ok(PAX.map((p) => ({ ...p, status: 'USED', checked_in_at: '2026-12-26T05:20:00Z' })));
    await step(30000);
    expect(await screen.findByText('3 dari 3 naik')).toBeInTheDocument();
    await press('Belum naik');
    expect(screen.getByText('Semua penumpang sudah naik.')).toBeInTheDocument();
  });

  it('kosong dan gagal dibedakan', async () => {
    api.manifest = () => fail(503, 'UPSTREAM_UNAVAILABLE');
    open('/jadwal/s1/penumpang');
    expect(await screen.findByText('Penumpang belum dapat dimuat')).toBeInTheDocument();
    api.manifest = () => ok([]);
    await user().click(within(screen.getByRole('region', { name: 'Penumpang' })).getByRole('button', { name: 'Muat ulang' }));
    expect(await screen.findByText('Belum ada penumpang')).toBeInTheDocument();
  });
});

describe('batas layar jadwal', () => {
  it('jadwal yang bukan tugasnya tidak dibuka', async () => {
    open('/jadwal/lain/pindai');
    expect(await screen.findByRole('heading', { level: 1, name: 'Jadwal tidak ada dalam tugas Anda' })).toBeInTheDocument();
    expect(sent('/manifest')).toHaveLength(0);
  });

  it('penugasan dicabut saat layar terbuka: layar tertutup dan kamera mati', async () => {
    await openCamera();
    api.duties = () => ok([]);
    await step(30000);
    expect(await screen.findByText('Jadwal tidak ada dalam tugas Anda')).toBeInTheDocument();
    expect(track.stop).toHaveBeenCalled();
  });

  it('layar lebar: kamera dan penumpang berdampingan tanpa pemilih bagian', async () => {
    window.matchMedia = vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    await openCamera();
    expect(await screen.findByText('1 dari 3 naik')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('navigation', { name: 'Bagian jadwal' })).not.toBeInTheDocument());
  });
});
