import { apiRequest } from '@travel-booking/ui';
import { create, list } from './resource.js';

// Data dasar (PRD-05 §5–6): petugas PUB-05..07, armada PUB-08..12, rute PUB-13..16. Semua khusus ADMIN.
export const listFleets = list('/admin/fleets');
export const getFleet = (id, { token, signal }) => apiRequest({ path: `/admin/fleets/${encodeURIComponent(id)}`, token, signal });
export const createFleet = (body, token) => create('/admin/fleets', body, token);
export const updateFleet = (id, body, token) => apiRequest({ method: 'PATCH', path: `/admin/fleets/${id}`, body, token });
export const replaceLayout = (id, seats, token) => apiRequest({ method: 'PUT', path: `/admin/fleets/${id}/layout`, body: { capacity: seats.length, seats }, token });

export const listRoutes = list('/admin/routes');
export const getRoute = (id, { token, signal }) => apiRequest({ path: `/admin/routes/${encodeURIComponent(id)}`, token, signal });
export const createRoute = (body, token) => create('/admin/routes', body, token);
export const updateRoute = (id, body, token) => apiRequest({ method: 'PATCH', path: `/admin/routes/${id}`, body, token });

export const listOperators = list('/admin/users/operators');
export const createOperator = (body, { token, idempotencyKey }) => apiRequest({ method: 'POST', path: '/admin/users/operators', body, token, idempotencyKey });
export const setOperatorStatus = (id, status, token) => apiRequest({ method: 'PATCH', path: `/admin/users/operators/${id}/status`, body: { status }, token });
