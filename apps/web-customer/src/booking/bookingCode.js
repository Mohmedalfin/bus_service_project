// Kode tampilan singkat; id booking (UUID) tetap rujukan sebenarnya.
export const bookingCode = (id) => `BKG-${id.slice(0, 8).toUpperCase()}`;
