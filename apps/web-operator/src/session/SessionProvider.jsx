import { createContext, useContext, useMemo } from 'react';
import { ApiError, createSessionStore, useTokenSession } from '@travel-booking/ui';

const SessionContext = createContext(null);

// Kunci berbeda dari pelanggan dan admin (PRD-11 OP-10).
const store = createSessionStore('tb.operator-session.v1');

// Hanya OPERATOR (PRD-11 O1). Akun pelanggan dan admin ditolak tanpa menyimpan token; otorisasi sebenarnya tetap di service.
const NOT_OPERATOR = new ApiError({ status: 403, code: 'NOT_OPERATOR_ACCOUNT', message: 'Akun ini bukan akun petugas.' });

export function SessionProvider({ children }) {
  const { status, user, token, notice, login, logout } = useTokenSession({ store, role: 'OPERATOR', roleError: NOT_OPERATOR });
  const value = useMemo(() => ({ status, user, token, notice, login, logout }), [status, user, token, notice, login, logout]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error('useSession harus dipakai di dalam SessionProvider');
  }
  return ctx;
}
