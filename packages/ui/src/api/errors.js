// Pemetaan kode galat PRD-05 §3.4 ke pesan pengguna (bahasa Indonesia). Pesan server tidak dipakai langsung dan
// detail internal tidak pernah ditampilkan. Di sini hanya kode yang berlaku di semua aplikasi; kode khusus
// ditambahkan (atau ditimpa) oleh aplikasi lewat createErrorMessages.
const COMMON = {
  INVALID_CREDENTIALS: 'Email atau kata sandi tidak sesuai.',
  VALIDATION_FAILED: 'Periksa kembali isian Anda.',
  INVALID_REQUEST: 'Permintaan tidak valid. Muat ulang halaman lalu coba lagi.',
  IDEMPOTENCY_CONFLICT: 'Permintaan ini bentrok dengan percobaan sebelumnya. Coba lagi.',
  AUTH_REQUIRED: 'Silakan masuk terlebih dahulu.',
  INVALID_TOKEN: 'Sesi Anda berakhir. Silakan masuk kembali.',
  FORBIDDEN: 'Anda tidak memiliki akses ke halaman ini.',
  NOT_FOUND: 'Data tidak ditemukan.',
  INVALID_ID: 'Alamat tidak valid.',
  INVALID_QUERY: 'Parameter pencarian tidak valid.',
  RATE_LIMITED: 'Terlalu banyak percobaan.',
  UPSTREAM_UNAVAILABLE: 'Layanan sedang tidak tersedia. Coba lagi sebentar lagi.',
  UPSTREAM_TIMEOUT: 'Layanan terlalu lama merespons. Coba lagi.',
  NETWORK_ERROR: 'Tidak dapat terhubung ke server. Periksa koneksi Anda.',
  CLIENT_TIMEOUT: 'Permintaan terlalu lama. Periksa koneksi lalu coba lagi.',
  INTERNAL_ERROR: 'Terjadi kesalahan di server. Coba lagi nanti.'
};

const COMMON_FIELDS = {
  INVALID_EMAIL: 'Format email tidak valid.',
  INVALID_PASSWORD: 'Kata sandi tidak valid.',
  INVALID_PASSWORD_LENGTH: 'Kata sandi harus 12–128 karakter.',
  INVALID_FULL_NAME: 'Nama wajib diisi (maksimal 120 karakter).',
  INVALID_PHONE: 'Nomor telepon tidak valid.'
};

export function createErrorMessages({ codes = {}, fields = {} } = {}) {
  const messages = { ...COMMON, ...codes };
  const fieldMessages = { ...COMMON_FIELDS, ...fields };

  function describeError(error) {
    if (!error || typeof error !== 'object') {
      return messages.INTERNAL_ERROR;
    }
    if (error.code === 'RATE_LIMITED') {
      return Number.isFinite(error.retryAfter) && error.retryAfter > 0
        ? `Terlalu banyak percobaan. Coba lagi dalam ${error.retryAfter} detik.`
        : `${messages.RATE_LIMITED} Coba lagi sebentar lagi.`;
    }
    if (messages[error.code]) {
      return messages[error.code];
    }
    return error.status >= 500 ? messages.INTERNAL_ERROR : 'Permintaan tidak dapat diproses. Coba lagi.';
  }

  // details: [{ field, reason }] -> { field: pesan }
  function fieldErrors(error) {
    const result = {};
    for (const detail of (error && error.details) || []) {
      if (detail && typeof detail.field === 'string' && !result[detail.field]) {
        result[detail.field] = fieldMessages[detail.reason] || 'Isian tidak valid.';
      }
    }
    return result;
  }

  return { describeError, fieldErrors };
}
