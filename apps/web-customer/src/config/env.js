// Satu-satunya konfigurasi build-time. Jangan menaruh secret di sini: semua nilai VITE_* masuk bundle.
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/+$/, '');

// Host yang boleh menerima redirect checkout. Default hanya Snap Sandbox; tambahan hanya untuk pengujian lokal (mode dev).
export const CHECKOUT_HOSTS = Object.freeze(
  (import.meta.env.VITE_CHECKOUT_HOSTS || 'app.sandbox.midtrans.com').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean)
);
