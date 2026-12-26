import { webcrypto } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { safeReturnPath } from './returnPath.js';
import { newUuid } from './uuid.js';

describe('safeReturnPath', () => {
  it('menerima path internal', () => {
    expect(safeReturnPath('/pesanan/abc?x=1', '/cari')).toBe('/pesanan/abc?x=1');
  });
  it.each([
    ['https://evil.test'], ['//evil.test'], ['/\\evil.test'], ['javascript:alert(1)'], ['evil'], [''], [null], [undefined], [42],
    ['/ok\nX'], ['/masuk'], ['/daftar?x=1'], ['/' + 'a'.repeat(600)]
  ])('menolak %s', (value) => {
    expect(safeReturnPath(value, '/cari')).toBe('/cari');
  });
  it('memakai fallback yang diberikan', () => {
    expect(safeReturnPath('//x', '/')).toBe('/');
  });
});

describe('newUuid', () => {
  const v4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  it('menghasilkan UUID v4', () => {
    expect(newUuid()).toMatch(v4);
  });

  it('punya fallback getRandomValues bila randomUUID tidak ada (konteks tidak aman, mis. http://IP-LAN)', () => {
    vi.stubGlobal('crypto', { getRandomValues: (array) => webcrypto.getRandomValues(array) });
    const a = newUuid();
    const b = newUuid();
    vi.unstubAllGlobals();
    expect(a).toMatch(v4);
    expect(b).toMatch(v4);
    expect(a).not.toBe(b);
  });
});
