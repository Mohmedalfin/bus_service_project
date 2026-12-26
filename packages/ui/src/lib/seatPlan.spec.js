import { describe, expect, it } from 'vitest';
import { placeSeats } from './seatPlan.js';

const seats = (...orders) => orders.map((sort_order) => ({ seat_label: `k${sort_order}`, sort_order }));
const labels = (slots) => slots.map((s) => s && s.seat_label);

describe('placeSeats', () => {
  it('urutan rapat mengisi petak dari depan dan melengkapi baris terakhir', () => {
    expect(labels(placeSeats(seats(2, 1, 3, 4, 5), 'BUS'))).toEqual(['k1', 'k2', 'k3', 'k4', 'k5', null, null, null]);
    expect(placeSeats(seats(1, 2, 3, 4), 'TRAVEL')).toHaveLength(6);
    expect(placeSeats([], 'BUS')).toEqual([]);
  });

  it('kursi yang dihapus menyisakan petak kosong, tidak menggeser kursi lain', () => {
    expect(labels(placeSeats(seats(1, 2, 4, 5, 8), 'BUS'))).toEqual(['k1', 'k2', null, 'k4', 'k5', null, null, 'k8']);
  });

  it('urutan berjarak yang bukan nomor petak ditata berurutan', () => {
    expect(labels(placeSeats(seats(10, 20, 30, 1000), 'BUS'))).toEqual(['k10', 'k20', 'k30', 'k1000']);
  });
});
