// Token disimpan di sessionStorage (PRD-09 §4, D-F03): bertahan saat tab pergi ke halaman
// pembayaran Midtrans dan kembali, hilang saat tab ditutup. Hanya token + waktu kedaluwarsa;
// profil dimuat ulang dari PUB-03. Tidak memakai localStorage.
const KEY = 'tb.session.v1';

function store() {
  try {
    return globalThis.sessionStorage || null;
  } catch {
    return null;
  }
}

export function saveSession({ accessToken, expiresAt }) {
  const s = store();
  if (s) {
    s.setItem(KEY, JSON.stringify({ accessToken, expiresAt }));
  }
}

export function loadSession(now = Date.now()) {
  const s = store();
  if (!s) {
    return null;
  }
  try {
    const parsed = JSON.parse(s.getItem(KEY));
    if (parsed && typeof parsed.accessToken === 'string' && parsed.accessToken && Number.isFinite(parsed.expiresAt) && parsed.expiresAt > now) {
      return { accessToken: parsed.accessToken, expiresAt: parsed.expiresAt };
    }
  } catch {
    // data rusak diperlakukan sebagai tidak ada sesi
  }
  clearSession();
  return null;
}

export function clearSession() {
  const s = store();
  if (s) {
    s.removeItem(KEY);
  }
}
