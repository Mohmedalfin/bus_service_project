import { afterEach, expect, it, vi } from 'vitest';
import { snapCheckout } from './snapCheckout.js';

afterEach(() => { delete window.snap; vi.restoreAllMocks(); });

it('opens the Sandbox popup and uses callbacks only to request a server refresh', async () => {
  window.snap = { pay: vi.fn(), hide: vi.fn() };
  const update = vi.fn();
  await snapCheckout.open('test-token', update);
  const [token, options] = window.snap.pay.mock.calls[0];
  expect(token).toBe('test-token');
  for (const event of ['onSuccess', 'onPending', 'onError', 'onClose']) {
    expect(options[event]).toBe(update);
  }
  options.onSuccess({ transaction_status: 'settlement' });
  expect(update).toHaveBeenCalledTimes(1);
  snapCheckout.close();
  expect(window.snap.hide).toHaveBeenCalledTimes(1);
});

it('tidak membuka popup bila halaman sudah ditinggalkan, dan menutup popup yang tidak terbuka tidak melempar galat', async () => {
  window.snap = { pay: vi.fn(), hide: vi.fn(() => { throw new Error('Invalid state transition'); }) };
  await snapCheckout.open('test-token', vi.fn(), AbortSignal.abort());
  expect(window.snap.pay).not.toHaveBeenCalled();
  expect(() => snapCheckout.close()).not.toThrow();
});

it('skrip yang gagal dimuat menolak, lalu dapat dicoba lagi', async () => {
  const src = 'script[src*="snap.js"]';
  const first = snapCheckout.open('test-token', vi.fn());
  document.querySelector(src).onerror();
  await expect(first).rejects.toThrow();
  expect(document.querySelector(src)).toBeNull();
  const second = snapCheckout.open('test-token', vi.fn());
  window.snap = { pay: vi.fn(), hide: vi.fn() };
  document.querySelector(src).onload();
  await second;
  expect(window.snap.pay).toHaveBeenCalledTimes(1);
});
