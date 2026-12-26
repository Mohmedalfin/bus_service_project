import { apiRequest } from '@travel-booking/ui';

const body = (scheduleId, code) => ({ schedule_id: scheduleId, qr_code: code });

// PUB-41: hanya memeriksa. Isi QR selalu di body, tidak pernah di URL.
export const validateTicket = (scheduleId, code, token) => apiRequest({ method: 'POST', path: '/operator/tickets/validate', body: body(scheduleId, code), token });

// PUB-42: mencatat penumpang naik. Percobaan ulang wajib memakai kunci yang sama.
export const checkIn = (scheduleId, code, { token, key }) => apiRequest({ method: 'POST', path: '/operator/tickets/check-in', body: body(scheduleId, code), token, idempotencyKey: key });
