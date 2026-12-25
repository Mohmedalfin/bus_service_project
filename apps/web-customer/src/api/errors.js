// Pemetaan kode galat PRD-05 §3.4 ke pesan pengguna (bahasa Indonesia). Pesan server tidak dipakai
// langsung kecuali untuk validasi per-field; tidak pernah menampilkan detail internal.
const MESSAGES = {
  INVALID_CREDENTIALS: 'Email atau kata sandi tidak sesuai.',
  EMAIL_UNAVAILABLE: 'Email ini sudah terdaftar. Silakan masuk.',
  VALIDATION_FAILED: 'Periksa kembali isian Anda.',
  INVALID_REQUEST: 'Permintaan tidak valid. Muat ulang halaman lalu coba lagi.',
  IDEMPOTENCY_CONFLICT: 'Permintaan ini bentrok dengan percobaan sebelumnya. Coba lagi.',
  AUTH_REQUIRED: 'Silakan masuk terlebih dahulu.',
  INVALID_TOKEN: 'Sesi Anda berakhir. Silakan masuk kembali.',
  ACCOUNT_DISABLED: 'Akun Anda tidak aktif. Hubungi petugas.',
  FORBIDDEN: 'Anda tidak memiliki akses ke halaman ini.',
  NOT_CUSTOMER_ACCOUNT: 'Aplikasi ini hanya untuk akun pelanggan.',
  NOT_FOUND: 'Data tidak ditemukan.',
  INVALID_ID: 'Alamat tidak valid.',
  INVALID_QUERY: 'Parameter pencarian tidak valid.',
  SCHEDULE_NOT_BOOKABLE: 'Jadwal ini sudah tidak dapat dipesan.',
  PRICE_CHANGED: 'Harga jadwal telah berubah. Periksa harga terbaru lalu pilih kursi kembali.',
  SEAT_UNAVAILABLE: 'Satu atau lebih kursi baru saja diambil penumpang lain. Pilih kursi lain.',
  BOOKING_CUTOFF_PASSED: 'Batas waktu pemesanan untuk jadwal ini sudah lewat.',
  INVALID_STATE: 'Pesanan tidak dapat dibatalkan pada status ini. Muat ulang untuk melihat status terbaru.',
  RATE_LIMITED: 'Terlalu banyak percobaan.',
  UPSTREAM_UNAVAILABLE: 'Layanan sedang tidak tersedia. Coba lagi sebentar lagi.',
  UPSTREAM_TIMEOUT: 'Layanan terlalu lama merespons. Coba lagi.',
  NETWORK_ERROR: 'Tidak dapat terhubung ke server. Periksa koneksi Anda.',
  CLIENT_TIMEOUT: 'Permintaan terlalu lama. Periksa koneksi lalu coba lagi.',
  INTERNAL_ERROR: 'Terjadi kesalahan di server. Coba lagi nanti.'
};

const FIELD_MESSAGES = {
  INVALID_EMAIL: 'Format email tidak valid.',
  INVALID_PASSWORD: 'Kata sandi tidak valid.',
  INVALID_PASSWORD_LENGTH: 'Kata sandi harus 12–128 karakter.',
  INVALID_FULL_NAME: 'Nama wajib diisi (maksimal 120 karakter).',
  INVALID_PHONE: 'Nomor telepon tidak valid.',
  INVALID_PASSENGER_NAME: 'Nama penumpang wajib diisi (maksimal 120 karakter).',
  INVALID_CONTACT_NAME: 'Nama pemesan wajib diisi (maksimal 120 karakter).',
  INVALID_CONTACT_EMAIL: 'Format email tidak valid.',
  INVALID_CONTACT_PHONE: 'Nomor telepon tidak valid.'
};

export function describeError(error) {
  if (!error || typeof error !== 'object') {
    return MESSAGES.INTERNAL_ERROR;
  }
  if (error.code === 'RATE_LIMITED') {
    return Number.isFinite(error.retryAfter) && error.retryAfter > 0
      ? `Terlalu banyak percobaan. Coba lagi dalam ${error.retryAfter} detik.`
      : `${MESSAGES.RATE_LIMITED} Coba lagi sebentar lagi.`;
  }
  if (MESSAGES[error.code]) {
    return MESSAGES[error.code];
  }
  if (error.status >= 500) {
    return MESSAGES.INTERNAL_ERROR;
  }
  return 'Permintaan tidak dapat diproses. Coba lagi.';
}

// details: [{ field, reason }] -> { field: pesan }
export function fieldErrors(error) {
  const result = {};
  for (const detail of (error && error.details) || []) {
    if (detail && typeof detail.field === 'string' && !result[detail.field]) {
      result[detail.field] = FIELD_MESSAGES[detail.reason] || 'Isian tidak valid.';
    }
  }
  return result;
}
