// Kode tampilan singkat; id booking (UUID) tetap rujukan sebenarnya. Pelanggan dan admin harus melihat kode yang sama.
export const bookingCode = (id) => `BKG-${id.slice(0, 8).toUpperCase()}`;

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
