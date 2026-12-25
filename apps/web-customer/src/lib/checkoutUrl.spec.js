import { describe, expect, it } from 'vitest';
import { isTrustedCheckoutUrl } from './checkoutUrl.js';

const opts = { hosts: ['app.sandbox.midtrans.com'], dev: false };

describe('isTrustedCheckoutUrl', () => {
  it('menerima HTTPS ke host Snap Sandbox', () => {
    expect(isTrustedCheckoutUrl('https://app.sandbox.midtrans.com/snap/v2/vtweb/abc', opts)).toBe(true);
  });
  it.each([
    'http://app.sandbox.midtrans.com/snap/v2/vtweb/abc',      // bukan HTTPS
    'https://app.midtrans.com/snap/v2/vtweb/abc',             // production
    'https://app.sandbox.midtrans.com.evil.example/x',        // sufiks menyesatkan
    'https://evil.example/?h=app.sandbox.midtrans.com',
    'https://user:pw@app.sandbox.midtrans.com/x',             // kredensial dalam URL
    'javascript:alert(1)', 'data:text/html,hi', '//app.sandbox.midtrans.com/x', '', null, undefined, 123
  ])('menolak %s', (url) => {
    expect(isTrustedCheckoutUrl(url, opts)).toBe(false);
  });
  it('HTTP loopback hanya bila mode dev dan host diizinkan eksplisit', () => {
    const local = { hosts: ['app.sandbox.midtrans.com', '127.0.0.1'], dev: true };
    expect(isTrustedCheckoutUrl('http://127.0.0.1:4010/snap/pay/t', local)).toBe(true);
    expect(isTrustedCheckoutUrl('http://127.0.0.1:4010/snap/pay/t', { ...local, dev: false })).toBe(false);
    expect(isTrustedCheckoutUrl('http://127.0.0.1:4010/snap/pay/t', opts)).toBe(false);
  });
  it('menolak URL terlalu panjang', () => {
    expect(isTrustedCheckoutUrl(`https://app.sandbox.midtrans.com/${'a'.repeat(2100)}`, opts)).toBe(false);
  });
});
