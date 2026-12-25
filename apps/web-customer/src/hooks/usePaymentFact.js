import { useEffect, useState } from 'react';
import { getPayment } from '../api/payments.js';
import { useSession } from '../session/SessionProvider.jsx';

/**
 * Fakta pembayaran dari server (PUB-33), dimuat ulang tiap `refreshKey` berubah (mis. status booking).
 * Hanya pelengkap tampilan: keputusan sukses/gagal tetap dari status booking. 404 = belum ada percobaan bayar.
 */
export function usePaymentFact(bookingId, refreshKey) {
  const { token } = useSession();
  const [state, setState] = useState({ payment: null, error: null });
  useEffect(() => {
    if (!token) {
      return undefined;
    }
    const controller = new AbortController();
    getPayment(bookingId, { token, signal: controller.signal }).then(
      ({ data }) => { if (!controller.signal.aborted) { setState({ payment: data, error: null }); } },
      (error) => { if (!controller.signal.aborted) { setState({ payment: null, error: error.code === 'PAYMENT_NOT_FOUND' || error.code === 'NOT_FOUND' ? null : error }); } }
    );
    return () => controller.abort();
  }, [bookingId, token, refreshKey]);
  return state;
}
