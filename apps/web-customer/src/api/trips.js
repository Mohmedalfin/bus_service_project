import { apiRequest } from '@travel-booking/ui';

// PUB-26. date = "YYYY-MM-DD" (WIB). Respons: data = Trip[], meta = { page, limit, has_more }.
export function searchTrips({ originCity, destinationCity, date, vehicleType, page = 1, limit = 20 }, signal) {
  return apiRequest({
    path: '/trips',
    query: { origin_city: originCity, destination_city: destinationCity, date, vehicle_type: vehicleType, page, limit },
    signal
  });
}

// PUB-27
export function getTrip(scheduleId, signal) {
  return apiRequest({ path: `/trips/${encodeURIComponent(scheduleId)}`, signal });
}

// PUB-28. Ketersediaan bersifat indikatif, bukan reservasi.
export function getSeats(scheduleId, signal) {
  return apiRequest({ path: `/trips/${encodeURIComponent(scheduleId)}/seats`, signal });
}
