import { Link } from 'react-router-dom';
import { Alert, Badge, Button, formatDateTime, formatRupiah, formatShortDateTime, useAsync } from '@travel-booking/ui';
import { listCases } from '../api/orders.js';
import { BOOKING_STATUS, PAYMENT_STATUS, reasonOf } from '../config/status.js';
import { bookingTrail, ticketNote } from '../lib/booking.js';
import { useSession } from '../session/SessionProvider.jsx';
import { PanelFailure } from './PanelFailure.jsx';

// Kasus dimuat terpisah (PUB-36): bila gagal, rincian pesanan tetap tampil dan kegagalannya disebut.
function CaseNotice({ booking }) {
  const { token } = useSession();
  const { status, data, error, reload } = useAsync((signal) => listCases({ token, signal, page: 1, booking_id: booking.id }), [booking.id]);
  const open = data?.data.filter((c) => c.status !== 'RESOLVED') || [];
  return (
    <>
      {open.map((c) => <Alert key={c.id} tone="bad" action={<Link to={`/pembayaran/kasus/${c.id}`}>Lihat kasus</Link>}>{reasonOf(c.reason).text}</Alert>)}
      {open.length === 0 && booking.exception_reason && <Alert tone="bad">{reasonOf(booking.exception_reason).text}</Alert>}
      {status === 'error' && <PanelFailure title="Kasus pembayaran tidak dapat dimuat" error={error} reload={reload} />}
    </>
  );
}

export function BookingDetail({ detail: { booking, payment, tickets } }) {
  const trip = booking.trip_snapshot;
  const { label, tone } = BOOKING_STATUS[booking.status];
  return (
    <>
      <div><Badge tone={tone}>{label}</Badge></div>
      {payment && <CaseNotice booking={booking} />}
      <section aria-labelledby="bk-trip">
        <h3 className="heading" id="bk-trip">Perjalanan</h3>
        <dl className="dl">
          {trip && <div><dt>Rute</dt><dd>{trip.origin_city} ke {trip.destination_city}</dd></div>}
          {trip && <div><dt>Berangkat</dt><dd>{formatDateTime(trip.departure_at)}</dd></div>}
          {trip && <div><dt>Armada</dt><dd>{trip.fleet_name}</dd></div>}
          <div><dt>Jadwal</dt><dd><Link to={`/jadwal/${booking.schedule_id}`}>Lihat jadwal</Link></dd></div>
        </dl>
      </section>
      <section aria-labelledby="bk-people">
        <h3 className="heading" id="bk-people">Penumpang</h3>
        <ul className="people">
          {booking.items.map((item) => {
            const ticket = tickets.find((t) => t.booking_item_id === item.id);
            return (
              <li key={item.id}>
                <span className="seat-cell fixed"><span className="sr-only">Kursi </span>{item.seat_label}</span>
                <div><b>{item.passenger_name}</b><span className="muted small">{ticket ? ticket.ticket_number : ticketNote(booking)}</span></div>
                {ticket && <Badge tone={ticket.status === 'USED' ? 'ok' : 'off'}>{ticket.status === 'USED' ? 'Sudah naik' : 'Belum naik'}</Badge>}
              </li>
            );
          })}
        </ul>
      </section>
      <section aria-labelledby="bk-pay">
        <h3 className="heading" id="bk-pay">Pembayaran</h3>
        <dl className="dl">
          <div><dt>Total</dt><dd>{booking.total_amount === null ? 'Belum ada' : formatRupiah(booking.total_amount)}</dd></div>
          <div><dt>Status</dt><dd>{payment ? <Badge tone={PAYMENT_STATUS[payment.status].tone}>{PAYMENT_STATUS[payment.status].label}</Badge> : 'Belum ada transaksi'}</dd></div>
        </dl>
        {payment && <Button variant="secondary" block to={`/pembayaran/transaksi/${payment.id}`}>Lihat Transaksi</Button>}
      </section>
      <section aria-labelledby="bk-trail">
        <h3 className="heading" id="bk-trail">Riwayat</h3>
        <ol className="trail">{bookingTrail({ booking, payment, tickets }).map((step) => <li key={`${step.text}${step.at}`} className={step.bad ? 'bad' : undefined}><span>{step.text}</span><time dateTime={step.at}>{formatShortDateTime(step.at)}</time></li>)}</ol>
      </section>
      <p className="muted small">ID pelanggan {booking.customer_id}. Kontak pelanggan tidak ditampilkan kepada admin.</p>
    </>
  );
}
