// Filter riwayat: PUB-43 menerima satu `status`, jadi tiap pil memetakan tepat satu status server.
export const HISTORY_FILTERS = Object.freeze([
  { key: 'ALL', label: 'Semua', status: undefined },
  { key: 'PENDING_PAYMENT', label: 'Menunggu bayar', status: 'PENDING_PAYMENT' },
  { key: 'CONFIRMED', label: 'Terkonfirmasi', status: 'CONFIRMED' },
  { key: 'CANCELLED', label: 'Dibatalkan', status: 'CANCELLED' },
  { key: 'EXPIRED', label: 'Kedaluwarsa', status: 'EXPIRED' }
]);
