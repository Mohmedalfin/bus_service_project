import { vi } from 'vitest';

export function jsonResponse(status, body, headers = {}) {
  return new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}

export function ok(data, status = 200) {
  return jsonResponse(status, { data, meta: { request_id: 'req-1', correlation_id: 'cor-1' } });
}

export function fail(status, code, message = 'x', extra = {}, headers = {}) {
  return jsonResponse(status, { error: { code, message, retryable: false, ...extra }, meta: { request_id: 'req-1', correlation_id: 'cor-1' } }, headers);
}

// Mengganti fetch global; handler dipanggil sebagai (url, init) dan mengembalikan Response.
export function mockFetch(handler) {
  const fn = vi.fn(async (url, init) => handler(String(url), init || {}));
  vi.stubGlobal('fetch', fn);
  return fn;
}

// Jawaban PUB-02 untuk seorang pengguna.
export const loginData = (user) => ({ access_token: 'tok.en.value', token_type: 'Bearer', expires_in: 28800, user });
