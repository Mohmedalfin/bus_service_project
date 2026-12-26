import { createErrorMessages } from '@travel-booking/ui';

// Pesan galat khusus konsol admin; kode umum ada di @travel-booking/ui.
export const { describeError, fieldErrors } = createErrorMessages({
  codes: {
    ACCOUNT_DISABLED: 'Akun Anda tidak aktif. Hubungi pengelola sistem.',
    NOT_ADMIN_ACCOUNT: 'Halaman ini hanya untuk akun admin.',
    CODE_CONFLICT: 'Kode ini sudah dipakai.',
    EMAIL_UNAVAILABLE: 'Email ini tidak dapat digunakan.',
    CREATE_UNCONFIRMED: 'Koneksi terputus sebelum ada jawaban. Periksa daftarnya dulu, data mungkin sudah tersimpan.',
    FLEET_SCHEDULE_OVERLAP: 'Armada ini sudah punya jadwal lain pada rentang waktu tersebut.',
    SCHEDULE_IMMUTABLE: 'Jadwal ini bukan draf lagi, jadi tidak dapat diubah.',
    SCHEDULE_NOT_BOOKABLE: 'Pemesanan jadwal ini sudah ditutup.',
    CONFLICT: 'Data baru saja diubah oleh proses lain. Coba lagi.',
    SAVE_BLOCKED: 'Jadwal belum dapat disimpan. Pastikan armada dan rutenya masih aktif.',
    PUBLISH_BLOCKED: 'Jadwal belum memenuhi syarat terbit. Pastikan armada dan rute aktif, dan waktu berangkat lebih dari 15 menit lagi.',
    CANCEL_BLOCKED: 'Jadwal ini tidak dapat dibatalkan karena bukan draf lagi.',
    REPORT_INCOMPLETE: 'Sebagian data sedang tidak tersedia. Laporan tidak ditampilkan supaya tidak ada angka yang kurang.',
    ASSIGN_BLOCKED: 'Petugas tidak dapat ditugaskan. Akunnya harus aktif dan jadwal belum berangkat.'
  },
  fields: {
    INVALID_FLEET_CODE: 'Pakai 2–32 huruf, angka, atau tanda hubung.',
    INVALID_ROUTE_CODE: 'Pakai 2–32 huruf, angka, atau tanda hubung.',
    INVALID_LENGTH: 'Wajib diisi dan tidak melebihi batas panjang.',
    SAME_ORIGIN_DESTINATION: 'Kota tujuan harus berbeda dari kota asal.',
    ARRIVAL_BEFORE_DEPARTURE: 'Waktu tiba harus setelah waktu berangkat.',
    DEPARTURE_IN_PAST: 'Waktu berangkat sudah lewat.',
    INVALID_UNIT_PRICE: 'Isi harga dalam rupiah bulat, lebih dari 0.'
  }
});
