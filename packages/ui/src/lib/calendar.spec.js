import { describe, expect, it } from 'vitest';
import { addMonths, monthLabel, monthWeeks, shiftMonth } from './calendar.js';

describe('calendar', () => {
  it('monthWeeks: Senin lebih dulu, lengkap, dan kelipatan 7', () => {
    const weeks = monthWeeks('2026-12');
    expect(weeks[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(monthWeeks('2028-02').flat().filter(Boolean)).toHaveLength(29); // kabisat
  });
  it('pergantian bulan melewati tahun dan dijepit ke akhir bulan', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01-31', 1)).toBe('2027-02-28');
    expect(shiftMonth('2027-01-15', -1)).toBe('2026-12-15');
    expect(monthLabel('2027-01')).toBe('Januari 2027');
  });
});
