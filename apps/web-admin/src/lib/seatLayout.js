import { placeSeats, SEATS_PER_SIDE } from '@travel-booking/ui';

const MAX_SEATS = 100; // batas kapasitas armada di Transport Service
const LETTERS = 'ABCD';

export const seatsPerRow = (vehicleType) => { const [left, right] = SEATS_PER_SIDE[vehicleType]; return left + right; };
export const maxRows = (vehicleType) => Math.floor(MAX_SEATS / seatsPerRow(vehicleType));

// Kursi baru mengikuti pola label yang sudah dipakai armada (A01, A02, …); selain itu nomor baris + huruf (1A, 1B, …).
function labeller(placed, perRow) {
  const first = placed.find(Boolean)?.seat_label.match(/^([A-Z_-]*)(\d+)$/);
  const running = first && ((i) => first[1] + String(i + 1).padStart(first[2].length, '0'));
  if (running && placed.every((seat, i) => !seat || seat.seat_label === running(i))) {
    return running;
  }
  const used = new Set(placed.filter(Boolean).map((seat) => seat.seat_label));
  return (i) => {
    const label = `${Math.floor(i / perRow) + 1}${LETTERS[i % perRow]}`;
    return used.has(label) ? `${label}-2` : label;
  };
}

/** Petak denah yang dapat disunting: [{ label, on }]. Petak `on: false` adalah kursi yang dihapus. */
export function toSlots(seats, vehicleType) {
  const placed = placeSeats(seats, vehicleType);
  const labelAt = labeller(placed, seatsPerRow(vehicleType));
  return placed.map((seat, i) => (seat ? { label: seat.seat_label, on: true } : { label: labelAt(i), on: false }));
}

// Menambah baris di belakang atau membuang baris terakhir.
export function resize(slots, rows, vehicleType) {
  const perRow = seatsPerRow(vehicleType);
  const labelAt = labeller(slots.map((slot) => ({ seat_label: slot.label })), perRow);
  return Array.from({ length: rows * perRow }, (_, i) => slots[i] || { label: labelAt(i), on: true });
}

// Nomor petak disimpan sebagai sort_order agar petak kosong tetap di tempatnya (packages/ui: placeSeats).
export const toSeats = (slots) => slots.flatMap(({ label, on }, i) => (on ? [{ seat_label: label, sort_order: i + 1 }] : []));

export const sameSeats = (a, b) => JSON.stringify(toSeats(a)) === JSON.stringify(toSeats(b));
