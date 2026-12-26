// Satu-satunya konfigurasi build-time. Jangan menaruh secret di sini: semua nilai VITE_* masuk bundle.
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/+$/, '');
// Midtrans client key is public; server/signature keys must never be exposed here.
export const SNAP_CLIENT_KEY = import.meta.env.VITE_MIDTRANS_CLIENT_KEY || '';

// Host yang boleh menerima redirect checkout. Default hanya Snap Sandbox; tambahan hanya untuk pengujian lokal (mode dev).
export const CHECKOUT_HOSTS = Object.freeze(
  (import.meta.env.VITE_CHECKOUT_HOSTS || 'app.sandbox.midtrans.com').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean)
);
