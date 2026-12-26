import { useAsync } from '@travel-booking/ui';
import { listCases } from '../api/orders.js';
import { useSession } from '../session/SessionProvider.jsx';

const LIMIT = 100;

// Jumlah kasus yang belum selesai sebagai teks ("2", "99+"), atau null bila tidak ada atau belum diketahui. API tidak
// memberi jumlah (G-05), jadi barisnya dihitung. Diperiksa lagi saat masuk dan keluar dari layar Pembayaran.
export function useOpenCases(onPayments) {
  const { token } = useSession();
  const { data } = useAsync((signal) => Promise.all(['OPEN', 'NEEDS_REVIEW'].map((status) => listCases({ token, signal, page: 1, limit: LIMIT, status }))), [onPayments]);
  if (!data) {
    return null;
  }
  const count = data.reduce((sum, page) => sum + page.data.length, 0);
  if (count >= LIMIT || data.some((page) => page.hasMore)) {
    return '99+';
  }
  return count ? String(count) : null;
}
