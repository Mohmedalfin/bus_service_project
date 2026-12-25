import { beforeEach, describe, expect, it } from 'vitest';
import { clearPayingMarker, markPaying, peekPayingMarker } from './paymentMarker.js';

const ID = 'b0000000-0000-4000-8000-000000000001';

describe('paymentMarker', () => {
  beforeEach(() => sessionStorage.clear());
  it('peek tidak menghapus (aman dipanggil berulang saat render); clear menghapus', () => {
    markPaying(ID);
    expect(peekPayingMarker()).toBe(ID);
    expect(peekPayingMarker()).toBe(ID);
    clearPayingMarker();
    expect(peekPayingMarker()).toBeNull();
  });
  it('menolak nilai yang bukan UUID v4 (mencegah path injection) atau JSON rusak', () => {
    sessionStorage.setItem('tb.pay.v1', JSON.stringify({ bookingId: '../admin' }));
    expect(peekPayingMarker()).toBeNull();
    sessionStorage.setItem('tb.pay.v1', 'bukan json');
    expect(peekPayingMarker()).toBeNull();
  });
});
