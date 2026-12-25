import { useParams } from 'react-router-dom';
import { describeError } from '../api/errors.js';
import { getTicket, listBookingTickets } from '../api/tickets.js';
import { Icon } from '../components/Icon.jsx';
import { QrCode } from '../components/QrCode.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Badge, Skeleton, StateMessage } from '../components/ui/Feedback.jsx';
import { OptionBar } from '../components/ui/OptionBar.jsx';
import { useAsync } from '../hooks/useAsync.js';
import { PageHeader } from '../layout/PageHeader.jsx';
import { cityCode, formatShortDateTime } from '../lib/format.js';
import { useSession } from '../session/SessionProvider.jsx';

// Layar 08 · E-ticket (PUB-40; saudara satu booking lewat PUB-39). QR hanya di memori: tidak dicatat, tidak ke URL/storage.
export function TicketPage() {
  const { ticketId } = useParams();
  const { token } = useSession();
  const ticketState = useAsync((signal) => (token ? getTicket(ticketId, { token, signal }) : new Promise(() => {})), [ticketId, token]);
  const bookingId = ticketState.data?.data.booking_id;
  const siblings = useAsync((signal) => (bookingId ? listBookingTickets(bookingId, { token, signal }) : Promise.resolve(null)), [bookingId, token]);

  if (ticketState.status === 'error') {
    const missing = ['NOT_FOUND', 'INVALID_ID'].includes(ticketState.error.code);
    return (
      <div className="page page-ticket">
        <PageHeader title="E-ticket" backTo="/tiket" />
        <StateMessage icon="ticket" role="alert" title="E-ticket belum dapat ditampilkan" action={missing ? <Button variant="secondary" to="/pesanan">Ke riwayat</Button> : <Button variant="secondary" onClick={ticketState.reload}>Coba lagi</Button>}>
          {missing ? 'Tiket tidak ditemukan.' : describeError(ticketState.error)}
        </StateMessage>
      </div>
    );
  }
  const ticket = ticketState.data?.data;
  if (!ticket) {
    return <div className="page page-ticket"><PageHeader title="E-ticket" backTo="/tiket" /><Skeleton height={480} label="Memuat e-ticket" /></div>;
  }

  const used = ticket.status === 'USED';
  const trip = ticket.trip_snapshot;
  const tabs = siblings.data?.data.tickets ?? [];
  return (
    <div className="page page-ticket">
      <PageHeader title="E-ticket" backTo={`/pesanan/${ticket.booking_id}`} />
      {tabs.length > 1 && <OptionBar variant="chips" label="Penumpang" items={tabs.map((t) => ({ key: t.id, label: `${t.seat_label}, ${t.passenger_name}`, to: `/tiket/${t.id}`, replace: true, active: t.id === ticket.id, current: 'page' }))} />}
      <article className="ticket" aria-label={`Tiket ${ticket.passenger_name}`}>
        <div className="ticket-band"><span><Icon name="bus" />Tiket Perjalanan</span><Badge tone={used ? 'off' : 'ok'}>{used ? 'Sudah digunakan' : 'Diterbitkan'}</Badge></div>
        <div className="ticket-top">
          <div className="ticket-route">
            <div><b>{cityCode(trip.origin_city)}</b><span>{trip.origin_city}</span></div>
            <i aria-hidden="true" />
            <div><b>{cityCode(trip.destination_city)}</b><span>{trip.destination_city}</span></div>
          </div>
          <dl className="ticket-facts">
            <div><dt>Berangkat</dt><dd>{formatShortDateTime(trip.departure_at)}</dd></div>
            <div><dt>Tiba</dt><dd>{formatShortDateTime(trip.arrival_at)}</dd></div>
            <div><dt>Titik naik</dt><dd>{trip.boarding_point}</dd></div>
            <div><dt>Titik turun</dt><dd>{trip.dropping_point}</dd></div>
            <div><dt>Penumpang</dt><dd>{ticket.passenger_name}</dd></div>
            <div><dt>Kursi</dt><dd>{ticket.seat_label}</dd></div>
          </dl>
        </div>
        <div className="ticket-stub">
          {used ? (
            <div className="ticket-used" role="status">
              <Icon name="check" className="lg" />
              <b>Sudah digunakan</b>
              <span className="muted">Check-in {formatShortDateTime(ticket.used_at)}&nbsp;WIB. QR tidak berlaku lagi.</span>
            </div>
          ) : (
            <>
              <QrCode value={ticket.qr_code} />
              <p className="muted">Tunjukkan QR kepada petugas saat naik. Berlaku untuk 1× check-in.</p>
            </>
          )}
          <p className="ticket-number"><span className="muted">No. tiket</span> <b>{ticket.ticket_number}</b></p>
        </div>
      </article>
      {siblings.status === 'error' && <p className="muted small page-note">Tiket penumpang lain belum dapat dimuat.</p>}

      <div className="action-bar action-row">
        <Button variant="secondary" to={`/pesanan/${ticket.booking_id}`}>Detail Pesanan</Button>
        <Button variant="secondary" to="/pesanan">Riwayat</Button>
      </div>
    </div>
  );
}
