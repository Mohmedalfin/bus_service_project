import { useAsync } from '@travel-booking/ui';
import { listCases } from '../api/orders.js';
import { useSession } from '../session/SessionProvider.jsx';

const LIMIT = 100;

// Kasus yang belum selesai, terbaru dahulu. `label`: jumlahnya sebagai teks ("2", "99+"), atau null bila tidak ada atau
// belum diketahui; API tidak memberi jumlah (G-05), jadi barisnya dihitung. Dimuat ulang setiap kali `visit` berubah.
export function useOpenCases(visit) {
  const { token } = useSession();
  const { data, ...state } = useAsync((signal) => Promise.all(['OPEN', 'NEEDS_REVIEW'].map((status) => listCases({ token, signal, page: 1, limit: LIMIT, status }))), [visit]);
  if (!data) {
    return { ...state, items: null, label: null };
  }
  const items = data.flatMap((page) => page.data).sort((a, b) => Date.parse(b.detected_at) - Date.parse(a.detected_at));
  const many = items.length >= LIMIT || data.some((page) => page.hasMore);
  return { ...state, items, label: many ? '99+' : items.length ? String(items.length) : null };
}
