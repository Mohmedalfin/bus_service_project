import { beforeEach, describe, expect, it } from 'vitest';
import { deriveNotifications } from './deriveNotifications.js';
import { loadRead, saveRead } from './readStore.js';
import { makeBooking } from '../test/booking.js';

const b = (over) => makeBooking({ origin_city: 'Surabaya', destination_city: 'Jakarta', departure_at: '2027-01-02T10:00:00Z', ...over });

describe('deriveNotifications', () => {
  it('memetakan status nyata ke pesan dan tujuan yang sesuai', () => {
    const [pay] = deriveNotifications([b()]);
    expect(pay).toMatchObject({ title: 'Selesaikan pembayaran', subject: 'Surabaya → Jakarta', text: 'Bayar sebelum 17:15 WIB agar kursi tidak dilepas.' });
    expect(pay.to).toMatch(/\/bayar$/);
    const [issued] = deriveNotifications([b({ status: 'CONFIRMED', issuance_status: 'ISSUED' })]);
    expect(issued).toMatchObject({ title: 'E-ticket sudah terbit', text: 'Berangkat 2 Jan 2027, 17:00 WIB.' });
    expect(issued.to).toMatch(/\/tiket$/);
    expect(deriveNotifications([b({ status: 'PAYMENT_EXCEPTION' })])[0].text).toMatch(/Jangan membayar ulang/);
  });
  it('melewati status transien/tak dikenal dan mengurutkan dari yang terbaru', () => {
    const list = deriveNotifications([b({ status: 'CREATING' }), b({ status: 'CLOSING' }), b({ status: 'BARU' }), b({ id: 'lama', status: 'EXPIRED', updated_at: '2026-12-01T00:00:00Z' }), b({ id: 'baru', status: 'CANCELLED', updated_at: '2026-12-20T00:00:00Z' })]);
    expect(list.map((n) => n.id)).toEqual(['baru:CANCELLED', 'lama:EXPIRED']);
  });
  it('perubahan status menghasilkan id baru sehingga kembali "belum dibaca"', () => {
    const id = (over) => deriveNotifications([b(over)])[0].id;
    expect(new Set([id(), id({ status: 'CONFIRMED' }), id({ status: 'CONFIRMED', issuance_status: 'ISSUED' })]).size).toBe(3);
  });
  it('rute belum tersedia: memakai kode booking', () => {
    expect(deriveNotifications([b({ origin_city: null })])[0].subject).toMatch(/^BKG-/);
  });
});

describe('readStore', () => {
  beforeEach(() => localStorage.clear());
  it('tersimpan per akun, dibatasi 200, dan tahan data rusak', () => {
    saveRead('u1', new Set(Array.from({ length: 250 }, (_, i) => `n${i}`)));
    expect(loadRead('u1').size).toBe(200);
    expect(loadRead('u1').has('n249')).toBe(true);
    expect(loadRead('u2').size).toBe(0);
    localStorage.setItem('tb.notif-read.v1:u1', '{rusak');
    expect(loadRead('u1').size).toBe(0);
  });
});
