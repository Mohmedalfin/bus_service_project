// Penyimpanan sesi di sessionStorage (PRD-09 §4 D-F03, PRD-10 §6): bertahan saat tab pergi ke halaman lain dan
// kembali, hilang saat tab ditutup. Hanya token + waktu kedaluwarsa; profil dimuat ulang dari PUB-03. Tidak
// memakai localStorage. `key` berbeda per aplikasi agar sesinya tidak bercampur.
function store() {
  try {
    return globalThis.sessionStorage || null;
  } catch {
    return null;
  }
}

export function createSessionStore(key) {
  function clearSession() {
    store()?.removeItem(key);
  }

  function saveSession({ accessToken, expiresAt }) {
    store()?.setItem(key, JSON.stringify({ accessToken, expiresAt }));
  }

  function loadSession(now = Date.now()) {
    const s = store();
    if (!s) {
      return null;
    }
    try {
      const parsed = JSON.parse(s.getItem(key));
      if (parsed && typeof parsed.accessToken === 'string' && parsed.accessToken && Number.isFinite(parsed.expiresAt) && parsed.expiresAt > now) {
        return { accessToken: parsed.accessToken, expiresAt: parsed.expiresAt };
      }
    } catch {
      // data rusak diperlakukan sebagai tidak ada sesi
    }
    clearSession();
    return null;
  }

  return { saveSession, loadSession, clearSession };
}
