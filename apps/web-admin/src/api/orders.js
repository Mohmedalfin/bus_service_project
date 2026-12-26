import { apiRequest } from '@travel-booking/ui';
import { list } from './resource.js';

// Pesanan (PUB-45, 44), transaksi (PUB-34, 35), dan kasus pembayaran (PUB-36, 37). Admin hanya membaca.
const read = (path) => (id, { token, signal }) => apiRequest({ path: `${path}/${encodeURIComponent(id)}`, token, signal });

export const listBookings = list('/admin/bookings');
export const getBooking = read('/bookings');
export const listPayments = list('/admin/payments');
export const getPayment = read('/admin/payments');
export const listCases = list('/admin/payment-cases');
export const getCase = read('/admin/payment-cases');
