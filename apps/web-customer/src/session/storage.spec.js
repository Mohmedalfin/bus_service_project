import { beforeEach, describe, expect, it } from 'vitest';
import { clearSession, loadSession, saveSession } from './storage.js';

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

describe('session storage', () => {
  it('menyimpan hanya token dan kedaluwarsa di sessionStorage, tidak di localStorage', () => {
    saveSession({ accessToken: 'abc', expiresAt: Date.now() + 60000 });
    expect(localStorage.length).toBe(0);
    expect(Object.keys(JSON.parse(sessionStorage.getItem('tb.session.v1')))).toEqual(['accessToken', 'expiresAt']);
    expect(loadSession()).toMatchObject({ accessToken: 'abc' });
  });
  it('membuang token kedaluwarsa dan data rusak', () => {
    saveSession({ accessToken: 'abc', expiresAt: Date.now() - 1 });
    expect(loadSession()).toBeNull();
    expect(sessionStorage.length).toBe(0);
    sessionStorage.setItem('tb.session.v1', '{bukan json');
    expect(loadSession()).toBeNull();
    sessionStorage.setItem('tb.session.v1', JSON.stringify({ accessToken: 5, expiresAt: 'x' }));
    expect(loadSession()).toBeNull();
  });
  it('clearSession menghapus sesi', () => {
    saveSession({ accessToken: 'abc', expiresAt: Date.now() + 1000 });
    clearSession();
    expect(loadSession()).toBeNull();
  });
});
