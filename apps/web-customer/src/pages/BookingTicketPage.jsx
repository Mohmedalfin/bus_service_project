import { Navigate, useParams } from 'react-router-dom';
import { listBookingTickets } from '../api/tickets.js';
import { Skeleton } from '../components/ui/Feedback.jsx';
import { useAsync } from '../hooks/useAsync.js';
import { PageHeader } from '../layout/PageHeader.jsx';
import { useSession } from '../session/SessionProvider.jsx';

// Jalan pintas "Lihat tiket" dari daftar: daftar hanya mengenal id pesanan, jadi id tiket dicari lewat PUB-39.
// Bila tiket belum ada atau gagal dimuat, halaman pesanan yang menjelaskan keadaannya.
export function BookingTicketPage() {
  const { bookingId } = useParams();
  const { token } = useSession();
  const { status, data } = useAsync((signal) => listBookingTickets(bookingId, { token, signal }), [bookingId, token]);
  if (status === 'loading') {
    return <div className="page page-ticket"><PageHeader title="E-ticket" backTo="/tiket" /><Skeleton height={480} label="Memuat e-ticket" /></div>;
  }
  const first = data?.data.tickets[0];
  return <Navigate to={first ? `/tiket/${first.id}` : `/pesanan/${bookingId}`} replace />;
}
