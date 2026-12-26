import { ApiError, apiRequest } from '@travel-booking/ui';

// Data dasar (PRD-05 §5–6): petugas PUB-05..07, armada PUB-08..12, rute PUB-13..16. Semua khusus ADMIN.
const PAGE_SIZE = 20;
const list = (path) => ({ token, page, signal }) => apiRequest({ path, token, signal, query: { page, limit: PAGE_SIZE } });

const NO_ANSWER = new Set(['NETWORK_ERROR', 'CLIENT_TIMEOUT', 'UPSTREAM_TIMEOUT']);

// Armada dan rute tidak punya Idempotency-Key: tanpa jawaban, datanya mungkin sudah tersimpan. Tidak dikirim ulang
// otomatis (PRD-05 §3.5); admin diminta memeriksa daftar, dan kode unik mencegah data ganda.
async function create(path, body, token) {
  try {
    return await apiRequest({ method: 'POST', path, body, token });
  } catch (error) {
    throw NO_ANSWER.has(error.code) ? new ApiError({ code: 'CREATE_UNCONFIRMED' }) : error;
  }
}

export const listFleets = list('/admin/fleets');
export const getFleet = (id, { token, signal }) => apiRequest({ path: `/admin/fleets/${encodeURIComponent(id)}`, token, signal });
export const createFleet = (body, token) => create('/admin/fleets', body, token);
export const updateFleet = (id, body, token) => apiRequest({ method: 'PATCH', path: `/admin/fleets/${id}`, body, token });
export const replaceLayout = (id, seats, token) => apiRequest({ method: 'PUT', path: `/admin/fleets/${id}/layout`, body: { capacity: seats.length, seats }, token });

export const listRoutes = list('/admin/routes');
export const createRoute = (body, token) => create('/admin/routes', body, token);
export const updateRoute = (id, body, token) => apiRequest({ method: 'PATCH', path: `/admin/routes/${id}`, body, token });

export const listOperators = list('/admin/users/operators');
export const createOperator = (body, { token, idempotencyKey }) => apiRequest({ method: 'POST', path: '/admin/users/operators', body, token, idempotencyKey });
export const setOperatorStatus = (id, status, token) => apiRequest({ method: 'PATCH', path: `/admin/users/operators/${id}/status`, body: { status }, token });
