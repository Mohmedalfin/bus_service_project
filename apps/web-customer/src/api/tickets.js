import { apiRequest } from '@travel-booking/ui';

// PUB-39: tiket milik pelanggan untuk satu booking. `issuance_status` NONE/PENDING/... dari Booking Service.
export function listBookingTickets(bookingId, { token, signal }) {
  return apiRequest({ path: `/bookings/${encodeURIComponent(bookingId)}/tickets`, token, signal });
}

// PUB-40: detail tiket + `qr_code`. QR hanya untuk pemilik; jangan dicatat, disalin ke URL, atau disimpan.
export function getTicket(ticketId, { token, signal }) {
  return apiRequest({ path: `/tickets/${encodeURIComponent(ticketId)}`, token, signal });
}
