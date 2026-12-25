import { useCallback, useEffect, useRef, useState } from 'react';
import { cancelBooking, getBookingStatus, serverOffsetMs } from '../api/bookings.js';
import { useSession } from '../session/SessionProvider.jsx';

// Status yang masih bergerak di server: pantau sampai berubah (FE-06, tidak pernah menyimpulkan sukses/gagal sendiri).
const TRANSIENT = new Set(['CREATING', 'CLOSING']);
const POLL_MS = 2000;

/**
 * Memuat PUB-30 dan polling selama status CREATING/CLOSING. Hasil `cancel` memakai respons server;
 * 202 (CLOSING) berlanjut lewat polling yang sama.
 */
export function useBookingStatus(bookingId, pollMs = POLL_MS) {
  const { token } = useSession();
  const [state, setState] = useState({ status: 'loading', booking: null, offsetMs: 0, error: null });
  const [tick, setTick] = useState(0);
  const aliveRef = useRef(true);
  const lastRef = useRef(null); // status server terakhir yang diketahui

  const apply = useCallback((data, meta) => setState({ status: 'ready', booking: data, offsetMs: serverOffsetMs(meta), error: null }), []);

  useEffect(() => {
    aliveRef.current = true;
    if (!token) {
      return undefined; // menunggu sesi; rute dilindungi RequireAuth sehingga token pasti ada saat tampil
    }
    const controller = new AbortController();
    let timer = null;

    async function load() {
      try {
        const { data, meta } = await getBookingStatus(bookingId, { token, signal: controller.signal });
        if (controller.signal.aborted) {
          return;
        }
        lastRef.current = data.status;
        apply(data, meta);
        if (TRANSIENT.has(data.status)) {
          timer = setTimeout(load, pollMs);
        }
      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }
        // Gagal sementara saat polling tidak menghapus status terakhir yang diketahui.
        setState((prev) => ({ status: prev.booking ? 'ready' : 'error', booking: prev.booking, offsetMs: prev.offsetMs, error }));
        // Baca bersifat aman diulang: lanjutkan hanya bila status belum pernah diketahui atau masih bergerak.
        if (isTransientError(error) && (lastRef.current === null || TRANSIENT.has(lastRef.current))) {
          timer = setTimeout(load, pollMs * 2);
        }
      }
    }
    load();
    return () => { aliveRef.current = false; controller.abort(); clearTimeout(timer); };
  }, [bookingId, token, tick, pollMs, apply]);

  const reload = useCallback(() => setTick((n) => n + 1), []);

  const cancel = useCallback(async () => {
    const { data, meta } = await cancelBooking(bookingId, { token });
    if (aliveRef.current) {
      lastRef.current = data.status;
      apply(data, meta);
      if (TRANSIENT.has(data.status)) {
        setTick((n) => n + 1); // mulai polling sampai CANCELLED
      }
    }
    return data;
  }, [bookingId, token, apply]);

  return { ...state, reload, cancel };
}

function isTransientError(error) {
  return ['NETWORK_ERROR', 'CLIENT_TIMEOUT', 'UPSTREAM_UNAVAILABLE', 'UPSTREAM_TIMEOUT'].includes(error.code);
}
