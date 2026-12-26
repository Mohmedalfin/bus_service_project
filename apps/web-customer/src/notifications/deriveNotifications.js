import { bookingCode } from '../booking/bookingCode.js';
import { formatDateTime, formatTime } from '@travel-booking/ui';

// Backend belum memiliki API notifikasi (docs/frontend/ui-audit-and-design-system.md, B-01). Pemberitahuan di sini
// adalah ringkasan status pesanan nyata dari PUB-43; tidak ada isi yang dikarang. Status transien dilewati.
const RULES = {
  PENDING_PAYMENT: (b) => ({
    tone: 'wait', icon: 'wallet', title: 'Selesaikan pembayaran', to: `/pesanan/${b.id}/bayar`, at: b.held_at || b.created_at,
    text: b.expires_at ? `Bayar sebelum ${formatTime(b.expires_at)} WIB agar kursi tidak dilepas.` : 'Kursi ditahan sampai batas waktu pembayaran.'
  }),
  CONFIRMING: () => ({ tone: 'wait', icon: 'clock', title: 'Pembayaran sedang diverifikasi', text: 'Tidak perlu membayar ulang.' }),
  CONFIRMED: (b) => (b.issuance_status === 'ISSUED'
    ? { tone: 'ok', icon: 'ticket', title: 'E-ticket sudah terbit', text: b.departure_at ? `Berangkat ${formatDateTime(b.departure_at)}.` : 'Tunjukkan QR kepada petugas saat naik.', to: `/pesanan/${b.id}/tiket` }
    : { tone: 'ok', icon: 'check', title: 'Pesanan terkonfirmasi', text: 'E-ticket sedang diterbitkan.' }),
  PAYMENT_EXCEPTION: () => ({ tone: 'bad', icon: 'alert', title: 'Pembayaran perlu ditinjau petugas', text: 'Jangan membayar ulang. Sebutkan kode booking saat menghubungi petugas.' }),
  EXPIRED: () => ({ tone: 'off', icon: 'clock', title: 'Waktu pembayaran habis', text: 'Kursi sudah dilepas. Anda dapat memesan ulang.' }),
  CANCELLED: () => ({ tone: 'off', icon: 'close', title: 'Pesanan dibatalkan', text: 'Kursi sudah dilepas.' }),
  FAILED: () => ({ tone: 'bad', icon: 'alert', title: 'Pesanan tidak dapat dibuat', text: 'Kursi tidak berhasil ditahan, jadi tidak ada tagihan.' })
};

export function deriveNotifications(bookings) {
  return bookings
    .filter((b) => RULES[b.status])
    .map((b) => ({
      id: `${b.id}:${b.status}${b.issuance_status === 'ISSUED' ? ':ISSUED' : ''}`,
      to: `/pesanan/${b.id}`,
      at: b.updated_at || b.created_at,
      subject: b.origin_city && b.destination_city ? `${b.origin_city} → ${b.destination_city}` : bookingCode(b.id),
      ...RULES[b.status](b)
    }))
    .sort((x, y) => Date.parse(y.at) - Date.parse(x.at));
}
