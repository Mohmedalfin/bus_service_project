import { createContext, useContext, useMemo } from 'react';
import { ApiError, createSessionStore, useTokenSession } from '@travel-booking/ui';

const SessionContext = createContext(null);

// Kunci berbeda dari aplikasi pelanggan (PRD-10 §6).
const store = createSessionStore('tb.admin-session.v1');

// Hanya ADMIN (PRD-10 A1). Akun pelanggan dan petugas ditolak tanpa menyimpan token; otorisasi sebenarnya tetap di service.
const NOT_ADMIN = new ApiError({ status: 403, code: 'NOT_ADMIN_ACCOUNT', message: 'Akun ini bukan akun admin.' });

export function SessionProvider({ children }) {
  const { status, user, token, expiresAt, notice, login, logout } = useTokenSession({ store, role: 'ADMIN', roleError: NOT_ADMIN });
  const value = useMemo(() => ({ status, user, token, expiresAt, notice, login, logout }), [status, user, token, expiresAt, notice, login, logout]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error('useSession harus dipakai di dalam SessionProvider');
  }
  return ctx;
}
