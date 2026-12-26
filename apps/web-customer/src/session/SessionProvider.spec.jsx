import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { RequireAuth } from './RequireAuth.jsx';
import { SessionProvider, useSession } from './SessionProvider.jsx';
import { saveSession } from './storage.js';
import { CUSTOMER, fail, mockFetch, ok } from '../test/fetchMock.js';

function Probe() {
  const { status, user, notice, logout } = useSession();
  return (
    <div>
      <p data-testid="status">{status}</p>
      <p data-testid="name">{user ? user.full_name : '-'}</p>
      <p data-testid="notice">{notice || '-'}</p>
      <button type="button" onClick={logout}>keluar</button>
    </div>
  );
}

const renderProbe = () => render(<SessionProvider><Probe /></SessionProvider>);

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('SessionProvider', () => {
  it('tanpa sesi tersimpan: anonim dan tidak memanggil API', async () => {
    const fetchFn = mockFetch(() => ok(CUSTOMER));
    renderProbe();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('anonymous'));
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('memulihkan sesi dari sessionStorage dengan memuat profil (PUB-03) memakai token tersimpan', async () => {
    saveSession({ accessToken: 'saved.tok.en', expiresAt: Date.now() + 60000 });
    const fetchFn = mockFetch(() => ok(CUSTOMER));
    renderProbe();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
    expect(screen.getByTestId('name')).toHaveTextContent('Budi Santoso');
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('/api/v1/users/me');
    expect(init.headers.Authorization).toBe('Bearer saved.tok.en');
  });

  it('token ditolak server (INVALID_TOKEN): sesi dihapus dan pengguna diberi tahu', async () => {
    saveSession({ accessToken: 'old', expiresAt: Date.now() + 60000 });
    mockFetch(() => fail(401, 'INVALID_TOKEN'));
    renderProbe();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('anonymous'));
    expect(screen.getByTestId('notice')).toHaveTextContent('Sesi Anda berakhir');
    expect(sessionStorage.length).toBe(0);
  });

  it('server tidak menjawab saat memulihkan: token tetap ada dan alasannya disebut', async () => {
    saveSession({ accessToken: 't', expiresAt: Date.now() + 60000 });
    mockFetch(() => fail(503, 'UPSTREAM_UNAVAILABLE'));
    renderProbe();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('anonymous'));
    expect(screen.getByTestId('notice')).toHaveTextContent('Server belum dapat dihubungi');
    expect(sessionStorage.length).toBe(1);
  });

  it('sesi tersimpan milik non-pelanggan dibuang', async () => {
    saveSession({ accessToken: 'adm', expiresAt: Date.now() + 60000 });
    mockFetch(() => ok({ ...CUSTOMER, role: 'ADMIN' }));
    renderProbe();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('anonymous'));
    expect(sessionStorage.length).toBe(0);
  });

  it('logout menghapus token tanpa memanggil API', async () => {
    saveSession({ accessToken: 't', expiresAt: Date.now() + 60000 });
    const fetchFn = mockFetch(() => ok(CUSTOMER));
    const user = userEvent.setup();
    renderProbe();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
    await user.click(screen.getByRole('button', { name: 'keluar' }));
    expect(screen.getByTestId('status')).toHaveTextContent('anonymous');
    expect(sessionStorage.length).toBe(0);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('sesi berakhir otomatis saat waktu kedaluwarsa token tercapai', async () => {
    // Timer palsu dipasang SEBELUM render agar setTimeout kedaluwarsa memakai jam palsu.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    saveSession({ accessToken: 't', expiresAt: Date.now() + 5000 });
    mockFetch(() => ok(CUSTOMER));
    renderProbe();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
    await act(async () => { await vi.advanceTimersByTimeAsync(5100); });
    expect(screen.getByTestId('status')).toHaveTextContent('anonymous');
    expect(screen.getByTestId('notice')).toHaveTextContent('Sesi Anda berakhir');
  });
});

describe('RequireAuth', () => {
  const tree = (initial) => (
    <MemoryRouter initialEntries={[initial]}>
      <SessionProvider>
        <Routes>
          <Route path="/masuk" element={<LoginProbe />} />
          <Route path="/rahasia" element={<RequireAuth><h1>Isi rahasia</h1></RequireAuth>} />
        </Routes>
      </SessionProvider>
    </MemoryRouter>
  );
  function LoginProbe() {
    return <h1>Form masuk</h1>;
  }

  it('mengalihkan tamu ke /masuk', async () => {
    mockFetch(() => ok(CUSTOMER));
    render(tree('/rahasia?x=1'));
    expect(await screen.findByRole('heading', { name: 'Form masuk' })).toBeInTheDocument();
  });

  it('menampilkan konten untuk pengguna masuk', async () => {
    saveSession({ accessToken: 't', expiresAt: Date.now() + 60000 });
    mockFetch(() => ok(CUSTOMER));
    render(tree('/rahasia'));
    expect(await screen.findByRole('heading', { name: 'Isi rahasia' })).toBeInTheDocument();
  });
});
