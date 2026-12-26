import { ApiError, apiRequest } from '@travel-booking/ui';
import { create, list } from './resource.js';

// Jadwal dan penugasan (PRD-05 §6): PUB-17..25, denah PUB-28, pesanan per jadwal PUB-45.
const at = (id) => `/admin/schedules/${encodeURIComponent(id)}`;

// INVALID_STATE dipakai server untuk banyak sebab; kodenya diperjelas menurut tindakan supaya pesannya dapat ditindaklanjuti.
async function explain(request, code) {
  try {
    return await request;
  } catch (error) {
    throw error.code === 'INVALID_STATE' ? new ApiError({ status: error.status, code }) : error;
  }
}

export const listSchedules = list('/admin/schedules');
export const getSchedule = (id, { token, signal }) => apiRequest({ path: at(id), token, signal });
export const saveSchedule = (id, body, token) => explain(id ? apiRequest({ method: 'PATCH', path: at(id), body, token }) : create('/admin/schedules', body, token), 'SAVE_BLOCKED');
export const publishSchedule = (id, token) => explain(apiRequest({ method: 'POST', path: `${at(id)}/publish`, body: {}, token }), 'PUBLISH_BLOCKED');
export const cancelSchedule = (id, token) => explain(apiRequest({ method: 'POST', path: `${at(id)}/cancel`, body: {}, token }), 'CANCEL_BLOCKED');

export const listAssignments = (id) => list(`${at(id)}/operators`);
export const assignOperator = (id, operatorId, token) => explain(apiRequest({ method: 'PUT', path: `${at(id)}/operators/${operatorId}`, body: {}, token }), 'ASSIGN_BLOCKED');
export const releaseOperator = (id, operatorId, token) => apiRequest({ method: 'DELETE', path: `${at(id)}/operators/${operatorId}`, token });

export const getSeats = (id, { token, signal }) => apiRequest({ path: `/trips/${encodeURIComponent(id)}/seats`, token, signal });
export const listBookings = list('/admin/bookings');
