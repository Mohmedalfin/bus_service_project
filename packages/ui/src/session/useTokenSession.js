import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest, setUnauthorizedHandler } from '../api/client.js';

const EXPIRED = 'Sesi Anda berakhir. Silakan masuk kembali.';
const UNREACHABLE = 'Server belum dapat dihubungi. Muat ulang halaman untuk memulihkan sesi Anda.';
const ANONYMOUS = { status: 'anonymous', user: null, token: null, expiresAt: null, notice: null };

/**
 * Siklus hidup sesi satu aplikasi: pulihkan, masuk, kedaluwarsa, keluar. Setiap aplikasi hanya melayani satu `role`;
 * akun dengan peran lain ditolak dengan `roleError` tanpa menyimpan token. `store` dan `roleError` harus konstanta modul.
 */
export function useTokenSession({ store, role, roleError }) {
  const [state, setState] = useState({ ...ANONYMOUS, status: 'loading' });
  const timer = useRef(null);

  const drop = useCallback((notice = null) => {
    clearTimeout(timer.current);
    store.clearSession();
    setState({ ...ANONYMOUS, notice });
  }, [store]);

  const arm = useCallback((expiresAt) => {
    clearTimeout(timer.current);
    // setTimeout membatasi ~24.8 hari; token hanya 15 menit.
    timer.current = setTimeout(() => drop(EXPIRED), Math.max(0, expiresAt - Date.now()));
  }, [drop]);

  useEffect(() => {
    setUnauthorizedHandler(() => drop(EXPIRED));
    return () => setUnauthorizedHandler(null);
  }, [drop]);

  useEffect(() => {
    const saved = store.loadSession();
    if (!saved) {
      setState(ANONYMOUS);
      return undefined;
    }
    const controller = new AbortController();
    // PUB-03
    apiRequest({ path: '/users/me', token: saved.accessToken, signal: controller.signal })
      .then(({ data }) => {
        if (data.role !== role) {
          drop();
          return;
        }
        arm(saved.expiresAt);
        setState({ status: 'authenticated', user: data, token: saved.accessToken, expiresAt: saved.expiresAt, notice: null });
      })
      .catch((error) => {
        // 401 sudah ditangani handler; server tidak menjawab: tetap anonim tetapi token dipertahankan untuk muat ulang.
        if (!controller.signal.aborted && error.status !== 401) {
          const temporary = !error.status || error.status === 429 || error.status >= 500;
          setState({ ...ANONYMOUS, notice: temporary ? UNREACHABLE : null });
        }
      });
    return () => controller.abort();
  }, [store, role, arm, drop]);

  useEffect(() => () => clearTimeout(timer.current), []);

  // PUB-02. Respons: { access_token, token_type, expires_in, user }.
  const login = useCallback(async ({ email, password }) => {
    const { data } = await apiRequest({ method: 'POST', path: '/auth/login', body: { email, password } });
    if (!data.user || data.user.role !== role) {
      throw roleError;
    }
    const expiresAt = Date.now() + Number(data.expires_in) * 1000;
    store.saveSession({ accessToken: data.access_token, expiresAt });
    arm(expiresAt);
    setState({ status: 'authenticated', user: data.user, token: data.access_token, expiresAt, notice: null });
    return data.user;
  }, [store, role, roleError, arm]);

  const logout = useCallback(() => drop(), [drop]);

  const patchUser = useCallback((patch) => {
    setState((prev) => (prev.status === 'authenticated' ? { ...prev, user: { ...prev.user, ...patch } } : prev));
  }, []);

  return { ...state, login, logout, patchUser };
}
