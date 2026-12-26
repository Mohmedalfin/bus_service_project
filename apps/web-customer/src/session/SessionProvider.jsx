import { createContext, useCallback, useContext, useMemo } from 'react';
import { ApiError, useTokenSession } from '@travel-booking/ui';
import { registerCustomer, updateMe } from '../api/auth.js';
import * as store from './storage.js';

const SessionContext = createContext(null);

// Frontend ini hanya untuk pelanggan (PRD-09 FE-xx). Akun admin/petugas ditolak tanpa menyimpan token.
const NOT_CUSTOMER = new ApiError({ status: 403, code: 'NOT_CUSTOMER_ACCOUNT', message: 'Akun ini bukan akun pelanggan.' });

export function SessionProvider({ children }) {
  const { status, user, token, notice, expired, login, logout, patchUser } = useTokenSession({ store, role: 'CUSTOMER', roleError: NOT_CUSTOMER });

  // Register tidak mengembalikan token (PRD-05 §5); setelah akun dibuat, masuk otomatis.
  const register = useCallback(async (fields, idempotencyKey) => {
    await registerCustomer(fields, idempotencyKey);
    return login({ email: fields.email, password: fields.password });
  }, [login]);

  // Profil yang tampil selalu berasal dari jawaban server, bukan dari isian form.
  const updateProfile = useCallback(async (patch) => {
    const { data } = await updateMe(patch, { token });
    patchUser(data);
    return data;
  }, [token, patchUser]);

  const value = useMemo(() => ({ status, user, token, notice, expired, login, register, logout, updateProfile }), [status, user, token, notice, expired, login, register, logout, updateProfile]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error('useSession harus dipakai di dalam SessionProvider');
  }
  return ctx;
}
