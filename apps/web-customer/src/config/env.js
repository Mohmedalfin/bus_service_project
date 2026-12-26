// Konfigurasi build-time khusus pelanggan (dasar URL API dibaca @travel-booking/ui). Jangan menaruh secret di sini:
// semua nilai VITE_* masuk bundle.

// Client key Midtrans bersifat publik. Server key dan signature key tidak boleh ada di sini.
export const SNAP_CLIENT_KEY = import.meta.env.VITE_MIDTRANS_CLIENT_KEY || '';

// Host yang boleh menerima redirect checkout. Default hanya Snap Sandbox; tambahan hanya untuk pengujian lokal (mode dev).
export const CHECKOUT_HOSTS = Object.freeze(
  (import.meta.env.VITE_CHECKOUT_HOSTS || 'app.sandbox.midtrans.com').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean)
);
