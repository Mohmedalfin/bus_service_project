import { apiRequest } from '@travel-booking/ui';

// PUB-32. Tanpa body bermakna: nominal, metode, dan order ditentukan server. Aman diulang (satu transaksi per booking).
// 201 = checkout siap, 202 = INITIATING/UNKNOWN, 200 = replay.
export function startPayment(bookingId, { token, signal }) {
  return apiRequest({ method: 'POST', path: `/bookings/${encodeURIComponent(bookingId)}/payment`, token, signal, body: {} });
}

// PUB-33. 404 PAYMENT_NOT_FOUND bila belum ada percobaan pembayaran.
export function getPayment(bookingId, { token, signal }) {
  return apiRequest({ path: `/bookings/${encodeURIComponent(bookingId)}/payment`, token, signal });
}
