import { apiRequest } from '@travel-booking/ui';

// PUB-29. `body` dibentuk oleh pemanggil dari draf; total tidak pernah dikirim (server menghitung).
// 201 = hold committed, 202 = CREATING, 200 = replay Idempotency-Key yang sama.
export function createBooking({ scheduleId, expectedUnitPrice, items, contact }, { token, idempotencyKey, signal }) {
  return apiRequest({
    method: 'POST',
    path: '/bookings',
    token,
    idempotencyKey,
    signal,
    body: {
      schedule_id: scheduleId,
      expected_unit_price: expectedUnitPrice,
      items: items.map((i) => ({ schedule_seat_id: i.scheduleSeatId, seat_label: i.seatLabel, passenger_name: i.passengerName })),
      contact
    }
  });
}

// PUB-30
export function getBookingStatus(bookingId, { token, signal }) {
  return apiRequest({ path: `/bookings/${encodeURIComponent(bookingId)}/status`, token, signal });
}

// PUB-31. 200 = CANCELLED (atau replay terminal), 202 = CLOSING.
export function cancelBooking(bookingId, { token, signal }) {
  return apiRequest({ method: 'POST', path: `/bookings/${encodeURIComponent(bookingId)}/cancel`, token, signal, body: {} });
}

// Selisih jam server terhadap jam perangkat dari `meta.as_of`, agar hitung mundur memakai waktu server.
export function serverOffsetMs(meta, receivedAt = Date.now()) {
  const asOf = meta && Date.parse(meta.as_of);
  return Number.isFinite(asOf) ? asOf - receivedAt : 0;
}

// PUB-43 (riwayat milik pelanggan). meta: page, limit, has_more. `status` tunggal; from/to wajib berpasangan (tidak dipakai UI).
export function listBookings({ page = 1, limit = 10, status }, { token, signal }) {
  return apiRequest({ path: '/bookings', query: { page, limit, status }, token, signal });
}

// PUB-44 (detail komposit: booking, pembayaran, tiket, jadwal langsung). Pelengkap tampilan; bisa 503 bila sumber lain gagal.
export function getBookingDetail(bookingId, { token, signal }) {
  return apiRequest({ path: `/bookings/${encodeURIComponent(bookingId)}`, token, signal });
}
