import { ApiError, apiRequest } from '@travel-booking/ui';

const NO_ANSWER = new Set(['NETWORK_ERROR', 'CLIENT_TIMEOUT', 'UPSTREAM_TIMEOUT']);

// Armada, rute, dan jadwal tidak punya Idempotency-Key: tanpa jawaban, datanya mungkin sudah tersimpan. Tidak dikirim
// ulang otomatis (PRD-05 §3.5); admin diminta memeriksa daftar. Kode unik dan aturan bentrok mencegah data ganda.
export async function create(path, body, token) {
  try {
    return await apiRequest({ method: 'POST', path, body, token });
  } catch (error) {
    throw NO_ANSWER.has(error.code) ? new ApiError({ code: 'CREATE_UNCONFIRMED' }) : error;
  }
}
