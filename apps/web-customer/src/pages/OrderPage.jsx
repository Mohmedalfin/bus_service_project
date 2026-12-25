import { Link, Navigate, useParams } from 'react-router-dom';
import { getBookingDetail } from '../api/bookings.js';
import { describeError } from '../api/errors.js';
import { listBookingTickets } from '../api/tickets.js';
import { bookingCode } from '../booking/bookingCode.js';
import { Icon } from '../components/Icon.jsx';
import { TripRoute } from '../components/TripRoute.jsx';
import { Alert } from '../components/ui/Alert.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Badge, Skeleton, StateMessage } from '../components/ui/Feedback.jsx';
import { useAsync } from '../hooks/useAsync.js';
import { useBookingStatus } from '../hooks/useBookingStatus.js';
import { usePaymentFact } from '../hooks/usePaymentFact.js';
import { PageHeader } from '../layout/PageHeader.jsx';
import { formatDateLong, formatDateTime, formatRupiah, formatTime, wibDateKey } from '../lib/format.js';
import { useSession } from '../session/SessionProvider.jsx';

// Pantau sampai keadaan menetap. Berhenti otomatis setelah 5 menit; selanjutnya pengguna memuat ulang manual.
export const ORDER_POLL = { pollMs: 3000, maxPollMs: 5 * 60 * 1000 };
const shouldPoll = (b) => ['CREATING', 'CLOSING', 'CONFIRMING', 'PENDING_PAYMENT'].includes(b.status) || (b.status === 'CONFIRMED' && b.issuance_status !== 'ISSUED');

const ISSUANCE = {
  NOT_REQUESTED: { tone: 'wait', label: 'Sedang diterbitkan', text: 'Biasanya selesai dalam beberapa detik. Anda tidak perlu membayar ulang.' },
  PENDING: { tone: 'wait', label: 'Sedang diterbitkan', text: 'Biasanya selesai dalam beberapa detik. Anda tidak perlu membayar ulang.' },
  ISSUED: { tone: 'ok', label: 'Diterbitkan', text: 'E-ticket sudah diterbitkan untuk pesanan ini.' },
  RETRY_REQUIRED: { tone: 'wait', label: 'Penerbitan tertunda', text: 'Penerbitan sedang dicoba ulang oleh sistem. Pesanan Anda tetap sah dan tidak perlu dibayar ulang.' }
};

// Layar 07 · Status setelah bayar (PUB-30, PUB-33). "Berhasil" hanya ditampilkan bila booking CONFIRMED menurut server;
// kembali dari halaman provider tidak pernah dianggap bukti bayar.
export function OrderPage() {
  const { bookingId } = useParams();
  const { status, booking, error, reload, pollingStopped } = useBookingStatus(bookingId, { ...ORDER_POLL, shouldPoll });
  const { payment } = usePaymentFact(bookingId, booking?.status);
  const { token } = useSession();
  const ready = Boolean(token && booking);
  const issued = ready && booking.status === 'CONFIRMED' && booking.issuance_status === 'ISSUED';
  // Pelengkap tampilan (PUB-44) — kegagalannya tidak boleh merusak status; tautan tiket lewat PUB-39 (service pemilik tiket).
  const detail = useAsync((signal) => (ready ? getBookingDetail(bookingId, { token, signal }).catch(() => null) : Promise.resolve(null)), [bookingId, token, booking?.status, ready]);
  const tickets = useAsync((signal) => (issued ? listBookingTickets(bookingId, { token, signal }) : Promise.resolve(null)), [bookingId, token, issued]);

  if (status === 'error') {
    const missing = ['NOT_FOUND', 'INVALID_ID'].includes(error.code);
    return (
      <div className="page page-flow">
        <PageHeader title="Pesanan" backTo="/pesanan" />
        <StateMessage icon="alert" role="alert" title="Pesanan belum dapat ditampilkan" action={missing ? <Button variant="secondary" to="/cari">Cari jadwal</Button> : <Button variant="secondary" onClick={reload}>Coba lagi</Button>}>
          {missing ? 'Pesanan tidak ditemukan.' : describeError(error)}
        </StateMessage>
      </div>
    );
  }
  if (!booking) {
    return <div className="page page-flow"><PageHeader title="Pesanan" backTo="/pesanan" /><Skeleton height={220} label="Memuat pesanan" /></div>;
  }

  const state = booking.status;
  if (['CREATING', 'CLOSING', 'EXPIRED', 'CANCELLED', 'FAILED'].includes(state)) {
    return <Navigate to={`/pesanan/${booking.id}/bayar`} replace />; // layar hold menangani status ini
  }

  const code = bookingCode(booking.id);
  const confirmed = state === 'CONFIRMED';
  const issuance = ISSUANCE[booking.issuance_status] || ISSUANCE.PENDING;
  const hero = {
    CONFIRMED: { chip: 'Terkonfirmasi', tone: 'ok', title: <>Pembayaran <b>Berhasil!</b></>, text: 'Pesanan Anda terkonfirmasi dan kursi sudah menjadi milik Anda.' },
    CONFIRMING: { chip: 'Memverifikasi', tone: 'wait', title: <>Memverifikasi <b>Pembayaran</b></>, text: 'Kami sedang memastikan pembayaran Anda dengan penyedia pembayaran. Jangan membayar ulang.' },
    PENDING_PAYMENT: { chip: 'Menunggu pembayaran', tone: 'wait', title: <>Menunggu <b>Konfirmasi</b></>, text: 'Belum ada pembayaran yang terkonfirmasi. Bila Anda sudah membayar, status akan diperbarui otomatis.' },
    PAYMENT_EXCEPTION: { chip: 'Perlu bantuan petugas', tone: 'wait', title: <>Pembayaran <b>Perlu Ditinjau</b></>, text: 'Pembayaran Anda memerlukan penanganan petugas. Jangan membayar ulang dan sebutkan kode booking saat menghubungi petugas.' }
  }[state];

  const trip = detail.data?.data.booking;
  return (
    <div className="page page-flow">
      <PageHeader title="Pesanan" subtitle={code} backTo="/pesanan" />
      <div className="flow">
        <div className="flow-main stack">
          <div className="outcome" role="status" aria-live="polite">
            <span className={`outcome-mark is-${hero.tone}`}><Icon name={confirmed ? 'check' : 'clock'} /></span>
            <h2 className="title">{hero.title}</h2>
            <p className="muted">{hero.text}</p>
          </div>

          <section className="card">
            <dl className="details">
              <div><dt>Pesanan</dt><dd><Badge tone={hero.tone}>{hero.chip}</Badge></dd></div>
              {confirmed && <div><dt>E-ticket</dt><dd><Badge tone={issuance.tone}>{issuance.label}</Badge></dd></div>}
            </dl>
            {confirmed && !issued && <p className="muted details-note">{issuance.text}</p>}
          </section>

          {trip?.trip_snapshot && <TripSection booking={trip} />}

          <section className="card">
            <h2 className="heading">Rincian pembayaran</h2>
            <dl className="details">
              <div><dt>Kode booking</dt><dd>{code}</dd></div>
              <div><dt>Jumlah kursi</dt><dd>{booking.seat_count} kursi</dd></div>
              {confirmed && payment?.paid_at && <div><dt>Dibayar</dt><dd>{formatDateTime(payment.paid_at)}</dd></div>}
              {booking.total_amount !== null && <div className="details-total"><dt>{confirmed ? 'Total dibayar' : 'Total pesanan'}</dt><dd className="price">{formatRupiah(booking.total_amount)}</dd></div>}
            </dl>
          </section>

          {state === 'PENDING_PAYMENT' && <Alert tone="wait">Anda dapat <Link to={`/pesanan/${booking.id}/bayar`}>kembali ke halaman pembayaran</Link> selama waktu tahan kursi belum habis.</Alert>}
          {pollingStopped && <Alert role="status" action={<Button variant="plain" size="sm" onClick={reload}>Perbarui status</Button>}>Pembaruan otomatis dihentikan.</Alert>}
          {error && <Alert tone="bad" role="alert">{describeError(error)}</Alert>}
        </div>

        <aside className="action-bar" aria-label="Tindakan pesanan">
          {confirmed && <TicketAction issued={issued} tickets={tickets} />}
          <Button variant="secondary" block to="/cari">Ke Beranda</Button>
        </aside>
      </div>
    </div>
  );
}

function TripSection({ booking }) {
  const t = booking.trip_snapshot;
  return (
    <section className="card">
      <h2 className="heading">Perjalanan</h2>
      <p className="muted">{formatDateLong(wibDateKey(new Date(t.departure_at)))}, {formatTime(t.departure_at)} WIB</p>
      <TripRoute departureAt={t.departure_at} arrivalAt={t.arrival_at} origin={t.origin_city} destination={t.destination_city} boarding={t.boarding_point} dropping={t.dropping_point} />
      <dl className="details">
        {booking.items.map((i) => <div key={i.id}><dt>Kursi {i.seat_label}</dt><dd>{i.passenger_name}</dd></div>)}
      </dl>
    </section>
  );
}

// Tombol hanya aktif bila server sudah menerbitkan tiket (PUB-39 mengembalikan tiket milik pemesan).
function TicketAction({ issued, tickets }) {
  const list = tickets.data?.data.tickets ?? [];
  if (issued && list.length > 0) {
    return <Button block icon="ticket" to={`/tiket/${list[0].id}`}>Lihat E-ticket{list.length > 1 ? ` (${list.length})` : ''}</Button>;
  }
  if (issued && tickets.status === 'error') {
    return (
      <>
        <p className="form-note tone-bad" role="alert">E-ticket belum dapat dimuat. {describeError(tickets.error)}</p>
        <Button block icon="refresh" onClick={tickets.reload}>Muat e-ticket</Button>
      </>
    );
  }
  return (
    <>
      <Button block icon="ticket" disabled>Lihat E-ticket</Button>
      <p className="muted small secure-note">{issued ? 'Memuat e-ticket…' : 'E-ticket dapat dibuka setelah selesai diterbitkan.'}</p>
    </>
  );
}
