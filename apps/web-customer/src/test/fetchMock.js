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

export const CUSTOMER = { id: 'u1', email: 'a@example.test', full_name: 'Budi Santoso', phone: null, role: 'CUSTOMER', status: 'ACTIVE' };
export const loginData = (user = CUSTOMER) => ({ access_token: 'tok.en.value', token_type: 'Bearer', expires_in: 900, user });
