import { afterEach, describe, expect, it, vi } from 'vitest';
import { API_BASE_URL, ApiError, apiRequest, setUnauthorizedHandler } from './client.js';
import { fail, jsonResponse, mockFetch, ok } from '../testing/fetchMock.js';

afterEach(() => {
  setUnauthorizedHandler(null);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('apiRequest', () => {
  it('memakai dasar API relatif ke Gateway tanpa garis miring penutup', () => {
    expect(API_BASE_URL).toBe('/api/v1');
  });

  it('membangun URL + query, header, dan mengembalikan { data, meta, status }', async () => {
    const fetchFn = mockFetch(() => ok({ id: 1 }, 201));
    const res = await apiRequest({ method: 'POST', path: '/x', query: { a: 1, b: '', c: null, d: 'z' }, body: { k: 'v' }, token: 'T', idempotencyKey: 'K'.repeat(20) });
    expect(res).toEqual({ data: { id: 1 }, meta: { request_id: 'req-1', correlation_id: 'cor-1' }, status: 201 });
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('/api/v1/x?a=1&d=z');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer T');
    expect(init.headers['Idempotency-Key']).toBe('K'.repeat(20));
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(init.headers['X-Correlation-Id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(init.body).toBe('{"k":"v"}');
    expect(init.credentials).toBe('omit');
  });

  it('tidak mengirim Authorization/Content-Type bila tidak diperlukan', async () => {
    const fetchFn = mockFetch(() => ok([]));
    await apiRequest({ path: '/trips' });
    const { headers, body } = fetchFn.mock.calls[0][1];
    expect(headers.Authorization).toBeUndefined();
    expect(headers['Content-Type']).toBeUndefined();
    expect(body).toBeUndefined();
  });

  it('memetakan envelope galat ke ApiError lengkap dengan id dan Retry-After', async () => {
    mockFetch(() => fail(429, 'RATE_LIMITED', 'pelan', { retryable: true, details: [{ field: 'f', reason: 'R' }] }, { 'retry-after': '60' }));
    const err = await apiRequest({ path: '/x' }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 429, code: 'RATE_LIMITED', retryable: true, retryAfter: 60, requestId: 'req-1', correlationId: 'cor-1', details: [{ field: 'f', reason: 'R' }] });
  });

  it('menangani respons non-JSON (mis. 502 proxy) tanpa melempar galat parsing', async () => {
    mockFetch(() => new Response('<html>bad gateway</html>', { status: 502 }));
    const err = await apiRequest({ path: '/x' }).catch((e) => e);
    expect(err).toMatchObject({ status: 502, code: 'HTTP_502' });
    expect(err.message).not.toContain('html');
  });

  it('galat jaringan menjadi NETWORK_ERROR yang dapat diulang', async () => {
    mockFetch(() => { throw new TypeError('Failed to fetch'); });
    const err = await apiRequest({ path: '/x' }).catch((e) => e);
    expect(err).toMatchObject({ code: 'NETWORK_ERROR', retryable: true });
  });

  it('timeout klien menjadi CLIENT_TIMEOUT', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn((_u, init) => new Promise((_r, reject) => {
      init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    })));
    const pending = apiRequest({ path: '/x', timeoutMs: 50 }).catch((e) => e);
    await vi.advanceTimersByTimeAsync(60);
    expect(await pending).toMatchObject({ code: 'CLIENT_TIMEOUT' });
  });

  it('memanggil handler 401 hanya untuk token yang dikirim dan kode sesi tidak berlaku', async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    mockFetch(() => fail(401, 'INVALID_TOKEN'));
    await apiRequest({ path: '/users/me', token: 'T' }).catch(() => {});
    expect(handler).toHaveBeenCalledTimes(1);

    handler.mockClear();
    mockFetch(() => fail(401, 'INVALID_CREDENTIALS'));
    await apiRequest({ method: 'POST', path: '/auth/login', body: {} }).catch(() => {});
    mockFetch(() => fail(401, 'AUTH_REQUIRED'));
    await apiRequest({ path: '/x' }).catch(() => {});
    expect(handler).not.toHaveBeenCalled();
  });

  it('respons sukses kosong (204) menghasilkan data null', async () => {
    mockFetch(() => jsonResponse(204, null));
    expect(await apiRequest({ method: 'DELETE', path: '/x' })).toMatchObject({ data: null, status: 204 });
  });
});
