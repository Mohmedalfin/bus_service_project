import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, setUnauthorizedHandler } from '../api/client.js';
import { getMe, loginCustomer, registerCustomer, updateMe } from '../api/auth.js';
import { clearSession, loadSession, saveSession } from './storage.js';

const SessionContext = createContext(null);

// Frontend ini hanya untuk pelanggan (PRD-09 FE-xx). Akun admin/petugas ditolak tanpa menyimpan token.
const NOT_CUSTOMER = new ApiError({ status: 403, code: 'NOT_CUSTOMER_ACCOUNT', message: 'Akun ini bukan akun pelanggan.' });

export function SessionProvider({ children }) {
  const [state, setState] = useState({ status: 'loading', user: null, token: null, notice: null });
  const timer = useRef(null);

  const drop = useCallback((notice = null) => {
    clearTimeout(timer.current);
    clearSession();
    setState({ status: 'anonymous', user: null, token: null, notice });
  }, []);

  const arm = useCallback((expiresAt) => {
    clearTimeout(timer.current);
    // setTimeout membatasi ~24.8 hari; token hanya 15 menit.
    timer.current = setTimeout(() => drop('Sesi Anda berakhir. Silakan masuk kembali.'), Math.max(0, expiresAt - Date.now()));
  }, [drop]);

  useEffect(() => {
    setUnauthorizedHandler(() => drop('Sesi Anda berakhir. Silakan masuk kembali.'));
    return () => setUnauthorizedHandler(null);
  }, [drop]);

  useEffect(() => {
    const saved = loadSession();
    if (!saved) {
      setState({ status: 'anonymous', user: null, token: null, notice: null });
      return undefined;
    }
    const controller = new AbortController();
    getMe(saved.accessToken, controller.signal)
      .then(({ data }) => {
        if (data.role !== 'CUSTOMER') {
          drop();
          return;
        }
        arm(saved.expiresAt);
        setState({ status: 'authenticated', user: data, token: saved.accessToken, notice: null });
      })
      .catch((error) => {
        if (controller.signal.aborted) {
          return;
        }
        // 401 sudah ditangani handler; galat jaringan: tetap anonim tetapi token dipertahankan untuk muat ulang.
        if (error.status === 401) {
          return;
        }
        setState({ status: 'anonymous', user: null, token: null, notice: null });
      });
    return () => controller.abort();
  }, [arm, drop]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const login = useCallback(async ({ email, password }) => {
    const { data } = await loginCustomer({ email, password });
    if (!data.user || data.user.role !== 'CUSTOMER') {
      throw NOT_CUSTOMER;
    }
    const expiresAt = Date.now() + Number(data.expires_in) * 1000;
    saveSession({ accessToken: data.access_token, expiresAt });
    arm(expiresAt);
    setState({ status: 'authenticated', user: data.user, token: data.access_token, notice: null });
    return data.user;
  }, [arm]);

  // Register tidak mengembalikan token (PRD-05 §5); setelah akun dibuat, masuk otomatis.
  const register = useCallback(async (fields, idempotencyKey) => {
    await registerCustomer(fields, idempotencyKey);
    return login({ email: fields.email, password: fields.password });
  }, [login]);

  const logout = useCallback(() => drop(null), [drop]);

  // Profil yang tampil selalu berasal dari jawaban server, bukan dari isian form.
  const updateProfile = useCallback(async (patch) => {
    const { data } = await updateMe(patch, { token: state.token });
    setState((prev) => (prev.status === 'authenticated' ? { ...prev, user: { ...prev.user, ...data } } : prev));
    return data;
  }, [state.token]);

  const value = useMemo(() => ({ ...state, login, register, logout, updateProfile }), [state, login, register, logout, updateProfile]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error('useSession harus dipakai di dalam SessionProvider');
  }
  return ctx;
}
