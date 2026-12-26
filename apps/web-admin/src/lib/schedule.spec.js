import { describe, expect, it } from 'vitest';
import { barPosition, buildLanes, dayStart, findClash, lastCity, nextDayMark, rangeLabel, seatText, shiftLocal, timeOptions, toIso, toLocal } from './schedule.js';

const trip = (id, departure_at, arrival_at, extra) => ({ schedule_id: id, fleet_id: 'f1', fleet_name: 'Bus', fleet_code: 'B-1', status: 'PUBLISHED', departure_at, arrival_at, ...extra });
const A = trip('a', '2026-12-28T01:00:00Z', '2026-12-28T07:00:00Z', { destination_city: 'Yogyakarta' });
const from = dayStart('2026-12-28');
const to = dayStart('2026-12-29');

describe('waktu WIB', () => {
  it('mengubah isian lokal ke UTC dan sebaliknya, termasuk lewat tengah malam', () => {
    expect(toIso('2026-12-29T00:30')).toBe('2026-12-28T17:30:00.000Z');
    expect(toLocal('2026-12-28T17:30:00.000Z')).toBe('2026-12-29T00:30');
    expect(new Date(from).toISOString()).toBe('2026-12-27T17:00:00.000Z');
  });
  it('menggeser waktu tiba mengikuti waktu berangkat', () => {
    expect(shiftLocal('2026-12-29T04:00', '2026-12-28T22:00', '2026-12-31T20:00')).toBe('2027-01-01T02:00');
  });
  it('jam per 15 menit, jam lain yang tersimpan tetap tersedia', () => {
    expect(timeOptions('08:00')).toHaveLength(96);
    const odd = timeOptions('08:10').map((o) => o.value);
    expect(odd.slice(odd.indexOf('08:10') - 1, odd.indexOf('08:10') + 2)).toEqual(['08:00', '08:10', '08:15']);
  });
  it('label rentang dan tanda hari berikutnya', () => {
    expect(rangeLabel('2026-12-30', 3)).toBe('Rab, 30 Des sampai Jum, 1 Jan 2027');
    expect(nextDayMark(A)).toBe('');
    expect(nextDayMark({ departure_at: '2026-12-28T13:00:00Z', arrival_at: '2026-12-28T22:00:00Z' })).toBe(' +1 hari');
  });
});

describe('papan', () => {
  it('menempatkan batang dan memotongnya di tepi rentang', () => {
    expect(barPosition({ departure_at: '2026-12-27T23:00:00Z', arrival_at: '2026-12-28T05:00:00Z' }, from, to)).toEqual({ left: 25, width: 25, cutLeft: false, cutRight: false });
    expect(barPosition({ departure_at: '2026-12-27T11:00:00Z', arrival_at: '2026-12-27T23:00:00Z' }, from, to)).toEqual({ left: 0, width: 25, cutLeft: true, cutRight: false });
    expect(barPosition({ departure_at: '2026-12-28T11:00:00Z', arrival_at: '2026-12-28T23:00:00Z' }, from, to)).toMatchObject({ left: 75, width: 25, cutRight: true });
  });
  it('perjalanan yang tiba tepat di awal rentang atau berangkat tepat di akhirnya tidak tampil', () => {
    expect(barPosition({ departure_at: '2026-12-27T10:00:00Z', arrival_at: '2026-12-27T17:00:00Z' }, from, to)).toBeNull();
    expect(barPosition({ departure_at: '2026-12-28T17:00:00Z', arrival_at: '2026-12-28T20:00:00Z' }, from, to)).toBeNull();
  });
  it('armada nonaktif hanya punya lajur bila masih ada perjalanannya', () => {
    const fleets = [{ id: 'f1', name: 'Satu', fleet_code: 'S', status: 'ACTIVE' }, { id: 'f2', name: 'Dua', fleet_code: 'D', status: 'INACTIVE' }, { id: 'f3', name: 'Tiga', fleet_code: 'T', status: 'INACTIVE' }];
    const lanes = buildLanes(fleets, [A, trip('b', A.departure_at, A.arrival_at, { fleet_id: 'f2', fleet_name: 'Dua', fleet_code: 'D' })]);
    expect(lanes.map((l) => [l.name, l.code, l.trips.length])).toEqual([['Satu', 'S', 1], ['Dua', 'D, nonaktif', 1]]);
  });
  it('keterangan kursi', () => {
    expect(seatText({ status: 'DRAFT', capacity: 8, available_seats: 8 })).toBe('Draf');
    expect(seatText({ status: 'PUBLISHED', capacity: 8, available_seats: 5 })).toBe('3/8');
    expect(seatText({ status: 'DEPARTED', capacity: 8, available_seats: 0 })).toBe('Penuh');
  });
});

describe('pemeriksaan armada', () => {
  const at = (departure_at, arrival_at, id) => ({ id, departure_at, arrival_at });
  it('selang [berangkat, tiba): bersentuhan tidak bentrok, beririsan satu menit bentrok', () => {
    expect(findClash([A], at('2026-12-28T07:00:00.000Z', '2026-12-28T09:00:00.000Z'))).toBeNull();
    expect(findClash([A], at('2026-12-27T22:00:00.000Z', '2026-12-28T01:00:00.000Z'))).toBeNull();
    expect(findClash([A], at('2026-12-28T06:59:00.000Z', '2026-12-28T09:00:00.000Z'))).toBe(A);
    expect(findClash([A], at('2026-12-28T02:00:00.000Z', '2026-12-28T03:00:00.000Z'))).toBe(A);
  });
  it('mengabaikan dirinya sendiri dan jadwal yang dibatalkan', () => {
    expect(findClash([A], at(A.departure_at, A.arrival_at, 'a'))).toBeNull();
    expect(findClash([{ ...A, status: 'CANCELLED' }], at(A.departure_at, A.arrival_at))).toBeNull();
  });
  it('kota terakhir diambil dari perjalanan yang tiba paling akhir sebelum berangkat', () => {
    const earlier = trip('e', '2026-12-26T01:00:00Z', '2026-12-26T05:00:00Z', { destination_city: 'Bandung' });
    const later = trip('l', '2026-12-30T01:00:00Z', '2026-12-30T05:00:00Z', { destination_city: 'Jakarta' });
    expect(lastCity([later, A, earlier], at('2026-12-28T07:00:00.000Z'))).toBe('Yogyakarta');
    expect(lastCity([later, { ...A, status: 'CANCELLED' }, earlier], at('2026-12-29T00:00:00.000Z'))).toBe('Bandung');
    expect(lastCity([later], at('2026-12-28T00:00:00.000Z'))).toBeNull();
  });
});
