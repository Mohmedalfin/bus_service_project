// Batas kursi per pesanan di UI mengikuti BOOKING_MAX_SEATS backend (default 4, D-F04). Server tetap yang memutuskan.
export const MAX_SEATS = 4;

// Saran kota hanya kemudahan pengetikan (datalist); pencocokan sebenarnya di server (kota persis, ternormalisasi).
export const SUGGESTED_CITIES = Object.freeze(['Surabaya', 'Jakarta', 'Yogyakarta', 'Bandung', 'Malang', 'Semarang', 'Solo', 'Denpasar']);

export const VEHICLE_FILTERS = Object.freeze([
  { value: '', label: 'Semua' },
  { value: 'BUS', label: 'Bus' },
  { value: 'TRAVEL', label: 'Travel' }
]);
