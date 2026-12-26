import { apiRequest } from './client.js';

const PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

// Daftar berhalaman; selain token, halaman, dan sinyal, sisanya menjadi saringan di query. PRD-05 §3 menaruh has_more
// langsung di meta (dipatuhi Aggregation), tetapi Transport dan User Service menaruhnya di meta.pagination.
export const list = (path) => async ({ token, page, signal, limit = PAGE_SIZE, ...query }) => {
  const { data, meta } = await apiRequest({ path, token, signal, query: { page, limit, ...query } });
  return { data, hasMore: Boolean((meta?.pagination || meta)?.has_more) };
};

// Seluruh halaman sebuah daftar, untuk layar yang baru benar bila datanya lengkap (papan, pilihan armada dan rute).
export async function listAll(load, { limit = MAX_PAGE_SIZE, ...options }) {
  const all = [];
  for (let page = 1; ; page += 1) {
    const { data, hasMore } = await load({ ...options, page, limit });
    all.push(...data);
    if (!hasMore || data.length === 0) {
      return all;
    }
  }
}
