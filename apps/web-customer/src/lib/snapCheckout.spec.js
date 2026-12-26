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
