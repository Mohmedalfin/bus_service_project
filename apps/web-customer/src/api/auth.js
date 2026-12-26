import { apiRequest } from '@travel-booking/ui';

// PUB-01. Idempotency-Key wajib; replay dengan kunci sama mengembalikan akun yang sama (200).
export function registerCustomer({ fullName, email, password, phone }, idempotencyKey) {
  const body = { full_name: fullName, email, password };
  if (phone) {
    body.phone = phone;
  }
  return apiRequest({ method: 'POST', path: '/auth/register', body, idempotencyKey });
}

// PUB-04. Hanya `full_name` dan `phone` (phone boleh null) yang dapat diubah; email dan kata sandi tidak.
export function updateMe(patch, { token, signal }) {
  return apiRequest({ method: 'PATCH', path: '/users/me', token, signal, body: patch });
}
