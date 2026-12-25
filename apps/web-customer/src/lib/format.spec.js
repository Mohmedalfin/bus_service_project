import { describe, expect, it } from 'vitest';
import { formatDateTime, addDays, dayParts, durationLabel, formatDateLong, formatRupiah, formatTime, greeting, initials, isDateKey, wibDateKey } from './format.js';

describe('format', () => {
  it('formatRupiah memakai pemisah ribuan titik tanpa spasi', () => {
    expect(formatRupiah(350000)).toBe('Rp350.000');
    expect(formatRupiah(2800000)).toBe('Rp2.800.000');
  });
  it('waktu ditampilkan dalam WIB (UTC+7), termasuk melewati tengah malam', () => {
    expect(formatTime('2026-12-26T10:00:00Z')).toBe('17:00');
    expect(formatTime('2026-12-26T17:30:00.123456Z')).toBe('00:30');
  });
  it('wibDateKey memakai tanggal WIB, bukan UTC', () => {
    expect(wibDateKey(new Date('2026-12-25T18:00:00Z'))).toBe('2026-12-26');
    expect(wibDateKey(new Date('2026-12-25T16:59:00Z'))).toBe('2026-12-25');
  });
  it('isDateKey menolak tanggal tidak nyata', () => {
    expect(isDateKey('2026-12-26')).toBe(true);
    for (const v of ['2026-02-30', '2026-13-01', '26-12-2026', '', null, undefined, 20261226]) {
      expect(isDateKey(v)).toBe(false);
    }
  });
  it('addDays dan dayParts melewati batas bulan/tahun', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(dayParts('2026-12-20')).toEqual({ weekday: 'Min', day: '20' });
  });
  it('formatDateLong gaya mockup', () => {
    expect(formatDateLong('2026-12-20')).toBe('Min, 20 Des 2026');
  });
  it('durationLabel', () => {
    expect(durationLabel('2026-12-26T10:00:00Z', '2026-12-26T22:00:00Z')).toBe('12 j');
    expect(durationLabel('2026-12-26T10:00:00Z', '2026-12-26T21:30:00Z')).toBe('11 j 30 m');
    expect(durationLabel('2026-12-26T10:00:00Z', '2026-12-26T10:45:00Z')).toBe('45 m');
    expect(durationLabel('2026-12-26T10:00:00Z', '2026-12-26T09:00:00Z')).toBe('');
  });
  it('greeting mengikuti jam WIB', () => {
    expect(greeting(new Date('2026-12-25T22:00:00Z'))).toBe('Selamat pagi'); // 05:00 WIB
    expect(greeting(new Date('2026-12-26T05:00:00Z'))).toBe('Selamat siang'); // 12:00 WIB
    expect(greeting(new Date('2026-12-26T09:00:00Z'))).toBe('Selamat sore'); // 16:00 WIB
    expect(greeting(new Date('2026-12-26T15:00:00Z'))).toBe('Selamat malam'); // 22:00 WIB
  });
  it('initials', () => {
    expect(initials('Pelanggan Demo')).toBe('PD');
    expect(initials('budi')).toBe('B');
    expect(initials('')).toBe('?');
  });
  it('formatDateTime dalam WIB, melewati tengah malam', () => {
    expect(formatDateTime('2026-12-30T10:05:00Z')).toBe('30 Des 2026 · 17:05 WIB');
    expect(formatDateTime('2026-12-30T17:30:00Z')).toBe('31 Des 2026 · 00:30 WIB');
  });
});
