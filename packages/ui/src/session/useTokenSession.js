import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest, setUnauthorizedHandler } from '../api/client.js';

const EXPIRED = 'Sesi Anda berakhir. Silakan masuk kembali.';
const UNREACHABLE = 'Server belum dapat dihubungi. Muat ulang halaman untuk memulihkan sesi Anda.';
const ANONYMOUS = { status: 'anonymous', user: null, token: null, expiresAt: null, notice: null, expired: false };

/**
 * Siklus hidup sesi satu aplikasi: pulihkan, masuk, kedaluwarsa, keluar. Setiap aplikasi hanya melayani satu `role`;
 * akun dengan peran lain ditolak dengan `roleError` tanpa menyimpan token. `store` dan `roleError` harus konstanta modul.
 */
export function useTokenSession({ store, role, roleError }) {
  const [state, setState] = useState({ ...ANONYMOUS, status: 'loading' });
  const timer = useRef(null);

  const drop = useCallback(() => {
    clearTimeout(timer.current);
    store.clearSession();
    setState(ANONYMOUS);
  }, [store]);

  // `expired` membedakan sesi yang habis dari keluar biasa: aplikasi langsung membuka halaman masuk.
  const expire = useCallback(() => {
    drop();
    setState({ ...ANONYMOUS, notice: EXPIRED, expired: true });
  }, [drop]);

  const arm = useCallback((expiresAt) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(expire, Math.max(0, expiresAt - Date.now()));
  }, [expire]);

  useEffect(() => {
    setUnauthorizedHandler(expire);
    return () => setUnauthorizedHandler(null);
  }, [expire]);

  // Timer berhenti selama perangkat tidur, jadi waktunya diperiksa lagi begitu halaman dilihat kembali.
  useEffect(() => {
    if (!state.expiresAt) {
      return undefined;
    }
    const check = () => { if (document.visibilityState === 'visible' && Date.now() >= state.expiresAt) { expire(); } };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [state.expiresAt, expire]);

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
        setState({ ...ANONYMOUS, status: 'authenticated', user: data, token: saved.accessToken, expiresAt: saved.expiresAt });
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
    setState({ ...ANONYMOUS, status: 'authenticated', user: data.user, token: data.access_token, expiresAt });
    return data.user;
  }, [store, role, roleError, arm]);

  const logout = useCallback(() => drop(), [drop]);

  const patchUser = useCallback((patch) => {
    setState((prev) => (prev.status === 'authenticated' ? { ...prev, user: { ...prev.user, ...patch } } : prev));
  }, []);

  return { ...state, login, logout, patchUser };
}
