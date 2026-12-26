import { createErrorMessages } from '@travel-booking/ui';

// Pesan galat khusus konsol admin; kode umum ada di @travel-booking/ui.
export const { describeError, fieldErrors } = createErrorMessages({
  codes: {
    ACCOUNT_DISABLED: 'Akun Anda tidak aktif. Hubungi pengelola sistem.',
    NOT_ADMIN_ACCOUNT: 'Halaman ini hanya untuk akun admin.',
    CODE_CONFLICT: 'Kode ini sudah dipakai.',
    EMAIL_UNAVAILABLE: 'Email ini tidak dapat digunakan.',
    CREATE_UNCONFIRMED: 'Koneksi terputus sebelum ada jawaban. Periksa daftarnya dulu, data mungkin sudah tersimpan.'
  },
  fields: {
    INVALID_FLEET_CODE: 'Pakai 2–32 huruf, angka, atau tanda hubung.',
    INVALID_ROUTE_CODE: 'Pakai 2–32 huruf, angka, atau tanda hubung.',
    INVALID_LENGTH: 'Wajib diisi dan tidak melebihi batas panjang.',
    SAME_ORIGIN_DESTINATION: 'Kota tujuan harus berbeda dari kota asal.'
  }
});
