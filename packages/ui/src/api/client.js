import { newUuid } from '../lib/uuid.js';

// Dasar URL API milik aplikasi yang membangun bundle. Semua nilai VITE_* masuk bundle: jangan menaruh secret.
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/+$/, '');

// Kontrak PRD-05 §3: sukses { data, meta }, gagal { error: { code, message, retryable, details? }, meta }.
export class ApiError extends Error {
  constructor({ status = 0, code = 'UNKNOWN', message = 'Terjadi kesalahan.', retryable = false, details = [], requestId = null, correlationId = null, retryAfter = null }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
    this.details = Array.isArray(details) ? details : [];
    this.requestId = requestId;
    this.correlationId = correlationId;
    this.retryAfter = retryAfter;
  }
}

// Kode yang berarti token yang DIKIRIM tidak berlaku lagi. INVALID_CREDENTIALS (salah password saat login) bukan salah satunya.
const SESSION_INVALID_CODES = new Set(['AUTH_REQUIRED', 'INVALID_TOKEN']);
let unauthorizedHandler = null;

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === 'function' ? handler : null;
}

function buildUrl(path, query) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query || {})) {
    if (value !== undefined && value !== null && value !== '') {
      params.append(key, String(value));
    }
  }
  const qs = params.toString();
  return `${API_BASE_URL}${path}${qs ? `?${qs}` : ''}`;
}

function parseRetryAfter(headers) {
  const raw = headers.get('retry-after');
  const seconds = raw === null ? NaN : Number.parseInt(raw, 10);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

async function readJson(response) {
  const text = await response.text();
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Satu-satunya pintu HTTP ke API Gateway. Mengembalikan { data, meta, status }.
 * Token, Idempotency-Key, dan body tidak pernah dicatat ke console.
 */
export async function apiRequest({ method = 'GET', path, query, body, token, idempotencyKey, signal, timeoutMs = 15000 }) {
  const headers = { Accept: 'application/json', 'X-Correlation-Id': newUuid() };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('timeout')), timeoutMs);
  const onExternalAbort = () => controller.abort(signal.reason);
  if (signal) {
    if (signal.aborted) {
      controller.abort(signal.reason);
    } else {
      signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  let response;
  try {
    response = await fetch(buildUrl(path, query), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
      credentials: 'omit',
      cache: 'no-store'
    });
  } catch (cause) {
    if (signal && signal.aborted) {
      throw cause;
    }
    const timedOut = controller.signal.aborted;
    throw new ApiError({
      code: timedOut ? 'CLIENT_TIMEOUT' : 'NETWORK_ERROR',
      message: timedOut ? 'Batas waktu permintaan terlampaui.' : 'Tidak dapat menghubungi server.',
      retryable: true
    });
  } finally {
    clearTimeout(timer);
    if (signal) {
      signal.removeEventListener('abort', onExternalAbort);
    }
  }

  const json = await readJson(response);
  if (response.ok) {
    return { data: json ? json.data : null, meta: json ? json.meta : null, status: response.status };
  }

  const envelope = json && json.error ? json.error : {};
  const error = new ApiError({
    status: response.status,
    code: typeof envelope.code === 'string' ? envelope.code : `HTTP_${response.status}`,
    message: typeof envelope.message === 'string' ? envelope.message : 'Terjadi kesalahan pada server.',
    retryable: envelope.retryable === true,
    details: envelope.details,
    requestId: json && json.meta ? json.meta.request_id || null : null,
    correlationId: json && json.meta ? json.meta.correlation_id || null : null,
    retryAfter: parseRetryAfter(response.headers)
  });
  if (token && response.status === 401 && SESSION_INVALID_CODES.has(error.code) && unauthorizedHandler) {
    unauthorizedHandler(error);
  }
  throw error;
}
