import { ApiError, apiRequest } from '@travel-booking/ui';

const PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

// Daftar berhalaman; selain token, halaman, dan sinyal, sisanya menjadi saringan di query. PRD-05 §3 menaruh has_more
// langsung di meta (dipatuhi Aggregation), tetapi Transport dan User Service menaruhnya di meta.pagination.
export const list = (path) => async ({ token, page, signal, limit = PAGE_SIZE, ...query }) => {
  const { data, meta } = await apiRequest({ path, token, signal, query: { page, limit, ...query } });
  return { data, hasMore: Boolean((meta?.pagination || meta)?.has_more) };
};

// Seluruh halaman sebuah daftar, untuk layar yang baru benar bila datanya lengkap (papan, pilihan armada dan rute).
export async function listAll(load, options) {
  const all = [];
  for (let page = 1; ; page += 1) {
    const { data, hasMore } = await load({ ...options, page, limit: MAX_PAGE_SIZE });
    all.push(...data);
    if (!hasMore || data.length === 0) {
      return all;
    }
  }
}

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
