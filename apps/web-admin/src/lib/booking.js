const CLOSED = Object.freeze({
  EXPIRY: 'Batas bayar habis, kursi dilepas',
  CUSTOMER_CANCEL: 'Dibatalkan pelanggan, kursi dilepas',
  PAYMENT_FAILED: 'Pembayaran gagal, kursi dilepas',
  CREATE_FAILURE: 'Kursi gagal ditahan'
});
const ENDED = ['EXPIRED', 'CANCELLED', 'FAILED'];

export function ticketNote({ status, issuance_status }) {
  if (status === 'CONFIRMED') {
    return issuance_status === 'RETRY_REQUIRED' ? 'Penerbitan tiket sedang dicoba ulang' : 'Tiket sedang diterbitkan';
  }
  return ENDED.includes(status) || status === 'PAYMENT_EXCEPTION' ? 'Tiket tidak terbit' : 'Tiket terbit setelah lunas';
}

// Kejadian yang waktunya benar-benar ada di API, urut waktu. updated_at hanya berubah saat status booking berubah, jadi
// pada status akhir nilainya adalah waktu penutupan.
export function bookingTrail({ booking, payment, tickets }) {
  const used = tickets.filter((t) => t.used_at).map((t) => ({ text: `Kursi ${t.seat_label} naik`, at: t.used_at }));
  const steps = [
    { text: 'Pesanan dibuat', at: booking.created_at },
    { text: 'Kursi ditahan', at: booking.held_at },
    { text: 'Dibayar', at: payment?.paid_at },
    { text: 'Pesanan terkonfirmasi', at: booking.confirmed_at },
    { text: `${tickets.length} e-ticket terbit`, at: tickets.map((t) => t.issued_at).sort().at(-1) },
    ...used,
    ENDED.includes(booking.status) && { text: CLOSED[booking.close_reason] || 'Pesanan ditutup', at: booking.updated_at, bad: true },
    booking.status === 'PAYMENT_EXCEPTION' && { text: 'Ditandai bermasalah', at: booking.updated_at, bad: true }
  ];
  return steps.filter((step) => step && step.at).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
