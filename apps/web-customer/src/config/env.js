// Satu-satunya konfigurasi build-time. Jangan menaruh secret di sini: semua nilai VITE_* masuk bundle.
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/+$/, '');
