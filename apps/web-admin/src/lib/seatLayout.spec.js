import { describe, expect, it } from 'vitest';
import { maxRows, resize, sameSeats, toSeats, toSlots } from './seatLayout.js';

const seat = (seat_label, sort_order) => ({ seat_label, sort_order });
const labels = (slots) => slots.map((s) => (s.on ? s.label : `-${s.label}`));

describe('denah kursi', () => {
  it('denah baru: nomor baris + huruf, kapasitas maksimal 100', () => {
    expect(toSeats(resize([], 2, 'TRAVEL'))).toEqual([seat('1A', 1), seat('1B', 2), seat('1C', 3), seat('2A', 4), seat('2B', 5), seat('2C', 6)]);
    expect(maxRows('BUS')).toBe(25);
    expect(resize([], maxRows('BUS'), 'BUS')).toHaveLength(100);
    expect(resize([], maxRows('TRAVEL'), 'TRAVEL')).toHaveLength(99);
  });

  it('kursi terhapus kembali ke petak yang sama setelah disimpan dan dimuat ulang', () => {
    const slots = resize([], 2, 'BUS').map((s, i) => ({ ...s, on: i !== 2 }));
    const again = toSlots(toSeats(slots), 'BUS');
    expect(labels(again)).toEqual(['1A', '1B', '-1C', '1D', '2A', '2B', '2C', '2D']);
    expect(sameSeats(slots, again)).toBe(true);
  });

  it('meneruskan pola label armada yang sudah ada', () => {
    const slots = toSlots([seat('A01', 1), seat('A02', 2), seat('A03', 3), seat('A04', 4), seat('A05', 5)], 'BUS');
    expect(labels(slots)).toEqual(['A01', 'A02', 'A03', 'A04', 'A05', '-A06', '-A07', '-A08']);
    expect(labels(resize(slots, 3, 'BUS')).slice(8)).toEqual(['A09', 'A10', 'A11', 'A12']);
  });

  it('label bebas dipertahankan dan label baru tidak pernah kembar', () => {
    const slots = toSlots([seat('VIP1', 1), seat('1D', 2)], 'BUS');
    expect(labels(slots)).toEqual(['VIP1', '1D', '-1C', '-1D-2']);
    const grown = resize(slots, 3, 'BUS').map((s) => s.label);
    expect(new Set(grown).size).toBe(grown.length);
  });

  it('mengurangi baris membuang baris terakhir', () => {
    expect(labels(resize(resize([], 3, 'TRAVEL'), 1, 'TRAVEL'))).toEqual(['1A', '1B', '1C']);
  });
});
