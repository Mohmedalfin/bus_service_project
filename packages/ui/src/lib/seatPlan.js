// Presentasi denah: API hanya memberi label dan urutan kursi, tanpa baris/kolom. [kiri, kanan] lorong, dilihat dari pintu.
export const SEATS_PER_SIDE = Object.freeze({ BUS: [2, 2], TRAVEL: [2, 1] });

/**
 * Menempatkan kursi pada petak denah; petak tanpa kursi bernilai null dan panjangnya selalu kelipatan satu baris.
 * `sort_order` dibaca sebagai nomor petak, jadi kursi yang dihapus dari tengah denah tidak menggeser kursi lain.
 * Urutan melewati kapasitas terbesar armada (100) jelas bukan nomor petak, jadi kursinya ditata berurutan saja.
 */
export function placeSeats(seats, vehicleType) {
  const [left, right] = SEATS_PER_SIDE[vehicleType] || SEATS_PER_SIDE.BUS;
  const perRow = left + right;
  const sorted = [...seats].sort((a, b) => a.sort_order - b.sort_order);
  const last = sorted.length ? sorted[sorted.length - 1].sort_order : 0;
  const isPlan = last <= 100;
  const slots = Array(Math.ceil((isPlan ? last : sorted.length) / perRow) * perRow).fill(null);
  sorted.forEach((seat, i) => { slots[isPlan ? seat.sort_order - 1 : i] = seat; });
  return slots;
}
