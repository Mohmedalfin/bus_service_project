import { useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { clearPayingMarker, peekPayingMarker } from '../booking/paymentMarker.js';

// Tujuan "Finish/Unfinish/Error Redirect URL" Snap. Parameter query dari provider (order_id, status_code,
// transaction_status) sengaja diabaikan: itu bukan bukti bayar. Status final hanya dari server di halaman pesanan.
export function PaymentReturnPage() {
  const bookingId = peekPayingMarker(); // tanpa efek samping saat render
  useEffect(() => clearPayingMarker(), []);
  return <Navigate to={bookingId ? `/pesanan/${bookingId}` : '/pesanan'} replace />;
}
