import { createErrorMessages } from '@travel-booking/ui';

// Pesan galat khusus alur pelanggan; kode umum ada di @travel-booking/ui.
export const { describeError, fieldErrors } = createErrorMessages({
  codes: {
    EMAIL_UNAVAILABLE: 'Email ini sudah terdaftar. Silakan masuk.',
    ACCOUNT_DISABLED: 'Akun Anda tidak aktif. Hubungi petugas.',
    NOT_CUSTOMER_ACCOUNT: 'Aplikasi ini hanya untuk akun pelanggan.',
    SCHEDULE_NOT_BOOKABLE: 'Jadwal ini sudah tidak dapat dipesan.',
    PRICE_CHANGED: 'Harga jadwal telah berubah. Periksa harga terbaru lalu pilih kursi kembali.',
    SEAT_UNAVAILABLE: 'Satu atau lebih kursi baru saja diambil penumpang lain. Pilih kursi lain.',
    BOOKING_CUTOFF_PASSED: 'Batas waktu pemesanan untuk jadwal ini sudah lewat.',
    INVALID_STATE: 'Pesanan tidak dapat dibatalkan pada status ini. Muat ulang untuk melihat status terbaru.'
  },
  fields: {
    INVALID_PASSENGER_NAME: 'Nama penumpang wajib diisi (maksimal 120 karakter).',
    INVALID_CONTACT_NAME: 'Nama pemesan wajib diisi (maksimal 120 karakter).',
    INVALID_CONTACT_EMAIL: 'Format email tidak valid.',
    INVALID_CONTACT_PHONE: 'Nomor telepon tidak valid.'
  }
});
