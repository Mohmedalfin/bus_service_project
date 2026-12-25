// Label status booking untuk daftar (teks + warna: status tidak hanya dengan warna). Sumber kebenaran tetap server.
export const BOOKING_STATUS_LABEL = Object.freeze({
  CREATING: { label: 'Menyiapkan', tone: 'wait' },
  PENDING_PAYMENT: { label: 'Menunggu bayar', tone: 'wait' },
  CONFIRMING: { label: 'Memverifikasi', tone: 'wait' },
  CLOSING: { label: 'Membatalkan', tone: 'wait' },
  CONFIRMED: { label: 'Terkonfirmasi', tone: 'ok' },
  EXPIRED: { label: 'Kedaluwarsa', tone: 'off' },
  CANCELLED: { label: 'Dibatalkan', tone: 'off' },
  FAILED: { label: 'Gagal dibuat', tone: 'off' },
  PAYMENT_EXCEPTION: { label: 'Perlu bantuan petugas', tone: 'wait' }
});

// Filter riwayat: PUB-43 menerima satu `status`, jadi tiap pil memetakan tepat satu status server.
export const HISTORY_FILTERS = Object.freeze([
  { key: 'ALL', label: 'Semua', status: undefined },
  { key: 'PENDING_PAYMENT', label: 'Menunggu bayar', status: 'PENDING_PAYMENT' },
  { key: 'CONFIRMED', label: 'Terkonfirmasi', status: 'CONFIRMED' },
  { key: 'CANCELLED', label: 'Dibatalkan', status: 'CANCELLED' },
  { key: 'EXPIRED', label: 'Kedaluwarsa', status: 'EXPIRED' }
]);
