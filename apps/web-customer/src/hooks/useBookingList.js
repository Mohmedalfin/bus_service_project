import { useCallback, useEffect, useRef, useState } from 'react';
import { listBookings } from '../api/bookings.js';
import { useSession } from '../session/SessionProvider.jsx';

const PAGE_SIZE = 10;

// Daftar pesanan milik pelanggan (PUB-43) berhalaman; dimuat ulang dari halaman 1 saat `status` berubah.
export function useBookingList(status) {
  const { token } = useSession();
  const [state, setState] = useState({ items: [], page: 0, hasMore: false, status: 'loading', error: null });
  const abortRef = useRef(null);

  const load = useCallback(async (page) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setState((prev) => ({ ...prev, status: page === 1 ? 'loading' : 'more', error: null, items: page === 1 ? [] : prev.items }));
    try {
      const { data, meta } = await listBookings({ page, limit: PAGE_SIZE, status }, { token, signal: controller.signal });
      if (!controller.signal.aborted) {
        setState((prev) => ({ items: page === 1 ? data : [...prev.items, ...data], page, hasMore: Boolean(meta.has_more), status: 'ready', error: null }));
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setState((prev) => ({ ...prev, status: 'error', error, page: page - 1 }));
      }
    }
  }, [token, status]);

  useEffect(() => {
    if (token) {
      load(1);
    }
    return () => abortRef.current?.abort();
  }, [token, load]);

  const loadNext = useCallback(() => load(state.page + 1), [load, state.page]);
  return { ...state, loadNext };
}
