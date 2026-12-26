import { BOOKING_STATUS_LABEL } from '@travel-booking/ui';

export const SCHEDULE_STATUS = Object.freeze({
  DRAFT: { label: 'Draf', tone: 'wait' },
  PUBLISHED: { label: 'Dijual', tone: 'ok' },
  DEPARTED: { label: 'Berangkat', tone: 'info' },
  COMPLETED: { label: 'Selesai', tone: 'off' },
  CANCELLED: { label: 'Dibatalkan', tone: 'off' }
});

// Sama dengan yang dilihat pelanggan, kecuali kasus yang justru harus ditangani admin.
export const BOOKING_STATUS = Object.freeze({ ...BOOKING_STATUS_LABEL, PAYMENT_EXCEPTION: { label: 'Bermasalah', tone: 'bad' } });

export const PAYMENT_STATUS = Object.freeze({
  INITIATING: { label: 'Menyiapkan', tone: 'wait' },
  PENDING: { label: 'Menunggu', tone: 'wait' },
  UNKNOWN: { label: 'Belum pasti', tone: 'wait' },
  SUCCESS: { label: 'Berhasil', tone: 'ok' },
  FAILED: { label: 'Gagal', tone: 'bad' },
  EXPIRED: { label: 'Kedaluwarsa', tone: 'off' },
  CANCELLED: { label: 'Dibatalkan', tone: 'off' }
});

// RESOLVED ada di kontrak, tetapi belum ada kode yang menuliskannya (PRD-10 G-01).
export const CASE_STATUS = Object.freeze({
  OPEN: { label: 'Terbuka', tone: 'bad' },
  NEEDS_REVIEW: { label: 'Perlu ditinjau', tone: 'wait' },
  RESOLVED: { label: 'Selesai', tone: 'ok' }
});

const REASON = Object.freeze({
  LATE_PAYMENT: { label: 'Pembayaran terlambat', text: 'Dana masuk setelah batas waktu kursi habis. Kursi tidak diambil kembali dan tiket tidak terbit.' },
  TRIP_DEPARTED: { label: 'Dipastikan setelah berangkat', text: 'Pembayaran baru dapat dipastikan setelah waktu berangkat lewat. Tiket tidak terbit.' },
  SEAT_OWNERSHIP_LOST: { label: 'Kursi sudah dilepas', text: 'Pembayaran dipastikan setelah pesanan ditutup dan kursinya dilepas. Tiket tidak terbit.' },
  PAYMENT_TIME_UNVERIFIED: { label: 'Waktu bayar belum pasti', text: 'Midtrans menyatakan berhasil, tetapi waktu pembayarannya tidak dapat dipastikan.' },
  AMOUNT_MISMATCH: { label: 'Nominal tidak cocok', text: 'Nominal dari Midtrans berbeda dengan total pesanan.' },
  ORDER_MISMATCH: { label: 'Nomor order tidak cocok', text: 'Nomor order dari Midtrans tidak sesuai dengan pesanan ini.' },
  POST_CONFIRMATION_ANOMALY: { label: 'Berubah setelah lunas', text: 'Status di Midtrans berubah setelah pembayaran dinyatakan berhasil, misalnya karena pengembalian dana.' }
});
// Kode penolakan Transport pada pesanan; kasusnya sendiri memakai SEAT_OWNERSHIP_LOST. Kode lain ditampilkan apa adanya.
const ALIAS = Object.freeze({ RESERVATION_NOT_HELD: 'SEAT_OWNERSHIP_LOST', RESERVATION_NOT_FOUND: 'SEAT_OWNERSHIP_LOST' });
export const reasonOf = (code) => REASON[ALIAS[code] || code] || { label: 'Perlu ditinjau', text: `Sistem mencatat alasan ${code}.` };
