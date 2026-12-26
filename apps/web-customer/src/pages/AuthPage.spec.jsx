import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthPage } from './AuthPage.jsx';
import { SessionProvider } from '../session/SessionProvider.jsx';
import { CUSTOMER, fail, loginData, mockFetch, ok } from '../test/fetchMock.js';

const PASSWORD = 'kata-sandi-panjang-12';

function renderAuth(mode, state) {
  const path = mode === 'register' ? '/daftar' : '/masuk';
  return render(
    <MemoryRouter initialEntries={[{ pathname: path, state }]}>
      <SessionProvider>
        <Routes>
          <Route path="/masuk" element={<AuthPage mode="login" />} />
          <Route path="/daftar" element={<AuthPage mode="register" />} />
          <Route path="/cari" element={<h1>Halaman cari</h1>} />
          <Route path="/pesanan/abc" element={<h1>Halaman pesanan</h1>} />
        </Routes>
      </SessionProvider>
    </MemoryRouter>
  );
}

const calls = (fetchFn) => fetchFn.mock.calls.map(([url, init]) => ({ url, method: init.method, headers: init.headers, body: init.body ? JSON.parse(init.body) : null }));

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('AuthPage — masuk', () => {
  it('login berhasil menyimpan sesi, tidak menyimpan password, dan menuju halaman cari', async () => {
    const fetchFn = mockFetch((url) => (url.endsWith('/auth/login') ? ok(loginData()) : fail(404, 'NOT_FOUND')));
    const user = userEvent.setup();
    renderAuth('login');
    await user.type(await screen.findByLabelText(/email/i), ' Budi@Example.test ');
    await user.type(screen.getByLabelText(/kata sandi/i), PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Masuk' }));

    expect(await screen.findByRole('heading', { name: 'Halaman cari' })).toBeInTheDocument();
    const [login] = calls(fetchFn);
    expect(login.body).toEqual({ email: 'budi@example.test', password: PASSWORD });
    const stored = sessionStorage.getItem('tb.session.v1');
    expect(stored).toContain('tok.en.value');
    expect(stored).not.toContain(PASSWORD);
    expect(localStorage.length).toBe(0);
  });

  it('kembali ke halaman asal yang aman setelah login, mengabaikan tujuan berbahaya', async () => {
    mockFetch(() => ok(loginData()));
    const user = userEvent.setup();
    renderAuth('login', { from: '/pesanan/abc' });
    await user.type(await screen.findByLabelText(/email/i), 'a@example.test');
    await user.type(screen.getByLabelText(/kata sandi/i), PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(await screen.findByRole('heading', { name: 'Halaman pesanan' })).toBeInTheDocument();
  });

  it('kredensial salah menampilkan pesan generik dan tidak menyimpan sesi', async () => {
    mockFetch(() => fail(401, 'INVALID_CREDENTIALS', 'Email atau password tidak valid.'));
    const user = userEvent.setup();
    renderAuth('login');
    await user.type(await screen.findByLabelText(/email/i), 'a@example.test');
    await user.type(screen.getByLabelText(/kata sandi/i), 'salah-salah-salah');
    await user.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email atau kata sandi tidak sesuai.');
    expect(sessionStorage.length).toBe(0);
  });

  it('validasi klien mencegah permintaan saat email tidak valid atau password kosong', async () => {
    const fetchFn = mockFetch(() => ok(loginData()));
    const user = userEvent.setup();
    renderAuth('login');
    await user.click(await screen.findByRole('button', { name: 'Masuk' }));
    expect(screen.getByText('Email wajib diisi.')).toBeInTheDocument();
    await vi.waitFor(() => expect(screen.getByLabelText(/email/i)).toHaveFocus()); // fokus ke isian pertama yang salah
    expect(screen.getByText('Kata sandi wajib diisi.')).toBeInTheDocument();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('format email diperiksa saat meninggalkan isian dan galatnya hilang begitu benar', async () => {
    const user = userEvent.setup();
    renderAuth('login');
    const email = await screen.findByLabelText(/email/i);
    await user.type(email, 'budi@');
    expect(email).not.toHaveAttribute('aria-invalid'); // tidak menyela saat masih mengetik
    await user.tab();
    expect(screen.getByText('Format email tidak valid.')).toBeInTheDocument();
    expect(email).toHaveAccessibleDescription('Format email tidak valid.');
    await user.type(email, 'example.test');
    expect(screen.queryByText('Format email tidak valid.')).not.toBeInTheDocument();
  });

  it('kata sandi dapat ditampilkan dan disembunyikan kembali', async () => {
    const user = userEvent.setup();
    renderAuth('login');
    const field = await screen.findByLabelText(/kata sandi/i);
    await user.click(screen.getByRole('button', { name: 'Tampilkan karakter' }));
    expect(field).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: 'Sembunyikan karakter' }));
    expect(field).toHaveAttribute('type', 'password');
  });

  it('menolak akun non-pelanggan tanpa menyimpan token', async () => {
    mockFetch(() => ok(loginData({ ...CUSTOMER, role: 'ADMIN' })));
    const user = userEvent.setup();
    renderAuth('login');
    await user.type(await screen.findByLabelText(/email/i), 'admin@example.test');
    await user.type(screen.getByLabelText(/kata sandi/i), PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('hanya untuk akun pelanggan');
    expect(sessionStorage.length).toBe(0);
  });

  it('batas laju menampilkan waktu tunggu', async () => {
    mockFetch(() => fail(429, 'RATE_LIMITED', 'x', { retryable: true }, { 'retry-after': '60' }));
    const user = userEvent.setup();
    renderAuth('login');
    await user.type(await screen.findByLabelText(/email/i), 'a@example.test');
    await user.type(screen.getByLabelText(/kata sandi/i), PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('60 detik');
  });
});

describe('AuthPage — daftar', () => {
  async function fillRegister(user, { password = PASSWORD } = {}) {
    await user.type(await screen.findByLabelText(/nama lengkap/i), 'Budi Santoso');
    await user.type(screen.getByLabelText(/email/i), 'budi@example.test');
    await user.type(screen.getByLabelText(/telepon/i), '081234567890');
    await user.type(screen.getByLabelText(/kata sandi/i), password);
  }

  it('mendaftar dengan Idempotency-Key lalu masuk otomatis', async () => {
    const fetchFn = mockFetch((url) => (url.endsWith('/auth/register') ? ok(CUSTOMER, 201) : ok(loginData())));
    const user = userEvent.setup();
    renderAuth('register');
    await fillRegister(user);
    await user.click(screen.getByRole('button', { name: 'Daftar' }));
    expect(await screen.findByRole('heading', { name: 'Halaman cari' })).toBeInTheDocument();
    const [register, login] = calls(fetchFn);
    expect(register.url).toBe('/api/v1/auth/register');
    expect(register.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(register.body).toEqual({ full_name: 'Budi Santoso', email: 'budi@example.test', password: PASSWORD, phone: '081234567890' });
    expect(login.url).toBe('/api/v1/auth/login');
  });

  it('password pendek ditolak di klien tanpa permintaan', async () => {
    const fetchFn = mockFetch(() => ok(CUSTOMER, 201));
    const user = userEvent.setup();
    renderAuth('register');
    await fillRegister(user, { password: 'pendek' });
    await user.click(screen.getByRole('button', { name: 'Daftar' }));
    expect(screen.getByText('Kata sandi harus 12–128 karakter.')).toBeInTheDocument();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('retry dengan isian yang sama memakai Idempotency-Key yang sama; isian berubah memakai kunci baru', async () => {
    let n = 0;
    const fetchFn = mockFetch((url) => {
      if (url.endsWith('/auth/register')) {
        n += 1;
        return n === 1 ? fail(503, 'UPSTREAM_UNAVAILABLE', 'x', { retryable: true }) : ok(CUSTOMER, 201);
      }
      return fail(401, 'INVALID_CREDENTIALS');
    });
    const user = userEvent.setup();
    renderAuth('register');
    await fillRegister(user);
    await user.click(screen.getByRole('button', { name: 'Daftar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('tidak tersedia');
    await user.click(screen.getByRole('button', { name: 'Daftar' }));
    await waitFor(() => expect(calls(fetchFn).filter((c) => c.url.endsWith('/register'))).toHaveLength(2));
    const keys = calls(fetchFn).filter((c) => c.url.endsWith('/register')).map((c) => c.headers['Idempotency-Key']);
    expect(keys[0]).toBe(keys[1]);

    await screen.findByRole('alert');
    await user.type(screen.getByLabelText(/nama lengkap/i), ' Jr');
    await user.click(screen.getByRole('button', { name: 'Daftar' }));
    await waitFor(() => expect(calls(fetchFn).filter((c) => c.url.endsWith('/register'))).toHaveLength(3));
    const third = calls(fetchFn).filter((c) => c.url.endsWith('/register'))[2].headers['Idempotency-Key'];
    expect(third).not.toBe(keys[0]);
  });

  it('email sudah terdaftar tampil pada field email', async () => {
    mockFetch(() => fail(409, 'EMAIL_UNAVAILABLE', 'Email sudah terdaftar.'));
    const user = userEvent.setup();
    renderAuth('register');
    await fillRegister(user);
    await user.click(screen.getByRole('button', { name: 'Daftar' }));
    expect(await screen.findByText(/sudah terdaftar/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toHaveAttribute('aria-invalid', 'true');
  });

  it('galat validasi server ditempel ke field terkait', async () => {
    mockFetch(() => fail(422, 'VALIDATION_FAILED', 'x', { details: [{ field: 'phone', reason: 'INVALID_PHONE' }] }));
    const user = userEvent.setup();
    renderAuth('register');
    await fillRegister(user);
    await user.click(screen.getByRole('button', { name: 'Daftar' }));
    expect(await screen.findByText('Nomor telepon tidak valid.')).toBeInTheDocument();
  });

  it('akun dibuat tetapi masuk otomatis gagal: pesan jelas dan tidak ada sesi', async () => {
    mockFetch((url) => (url.endsWith('/auth/register') ? ok(CUSTOMER, 201) : fail(503, 'UPSTREAM_UNAVAILABLE')));
    const user = userEvent.setup();
    renderAuth('register');
    await fillRegister(user);
    await user.click(screen.getByRole('button', { name: 'Daftar' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(sessionStorage.length).toBe(0);
  });
});
