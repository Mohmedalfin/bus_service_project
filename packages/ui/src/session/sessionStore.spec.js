import { beforeEach, expect, it } from 'vitest';
import { createSessionStore } from './sessionStore.js';

beforeEach(() => sessionStorage.clear());

it('sesi dengan kunci berbeda tidak saling membaca atau menghapus', () => {
  const a = createSessionStore('a');
  const b = createSessionStore('b');
  a.saveSession({ accessToken: 't', expiresAt: Date.now() + 1000 });
  expect(b.loadSession()).toBeNull();
  b.clearSession();
  expect(a.loadSession()).toMatchObject({ accessToken: 't' });
});
