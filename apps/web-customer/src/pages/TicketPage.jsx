import { Link, useParams } from 'react-router-dom';
import { describeError } from '../api/errors.js';
import { getTicket, listBookingTickets } from '../api/tickets.js';
import { Icon } from '../components/Icon.jsx';
import { QrCode } from '../components/QrCode.jsx';
import { Topbar } from '../components/Topbar.jsx';
import { useAsync } from '../hooks/useAsync.js';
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
      <div className="page">
        <Topbar title="E-ticket" backTo="/pesanan" />
        <div className="card state-card" role="alert">
          <h2 className="value">E-ticket belum dapat ditampilkan</h2>
          <p className="muted">{missing ? 'Tiket tidak ditemukan.' : describeError(ticketState.error)}</p>
          {missing ? <Link className="btn sm ghost" to="/pesanan">Ke riwayat</Link> : <button type="button" className="btn sm" onClick={ticketState.reload}>Coba lagi</button>}
        </div>
      </div>
    );
  }
  const ticket = ticketState.data?.data;
  if (!ticket) {
    return <div className="page"><Topbar title="E-ticket" backTo="/pesanan" /><div className="card skeleton" aria-busy="true" aria-label="Memuat e-ticket" /></div>;
  }

  const used = ticket.status === 'USED';
  const trip = ticket.trip_snapshot;
  const tabs = siblings.data?.data.tickets ?? [];
  return (
    <div className="page ticket-page">
      <Topbar title="E-ticket" backTo={`/pesanan/${ticket.booking_id}`} />
      {tabs.length > 1 && (
        <nav className="tabs" aria-label="Penumpang">
          {tabs.map((t) => (
            <Link key={t.id} to={`/tiket/${t.id}`} replace className={`pill${t.id === ticket.id ? ' on' : ''}`} aria-current={t.id === ticket.id ? 'page' : undefined}>{t.seat_label} · {t.passenger_name}</Link>
          ))}
        </nav>
      )}
      <div className="ticket-top">
        <div className="band">
          <span className="band-t"><Icon name="bus" />Tiket Perjalanan</span>
          <span className={`chip glass${used ? ' used' : ''}`}>{used ? 'Sudah digunakan' : 'Diterbitkan'}</span>
        </div>
        <div className="row">
          <div><div className="big-city">{cityCode(trip.origin_city)}</div><div className="label">{trip.origin_city}</div></div>
          <div className="route-mini"><Icon name="bus" /></div>
          <div style={{ textAlign: 'right' }}><div className="big-city">{cityCode(trip.destination_city)}</div><div className="label">{trip.destination_city}</div></div>
        </div>
        <div className="row" style={{ marginTop: 18 }}>
          <div><div className="label">Berangkat</div><div className="value">{formatShortDateTime(trip.departure_at)}</div></div>
          <div style={{ textAlign: 'center' }}><div className="label">Tiba</div><div className="value">{formatShortDateTime(trip.arrival_at)}</div></div>
          <div style={{ textAlign: 'right' }}><div className="label">Kursi</div><div className="value">{ticket.seat_label}</div></div>
        </div>
        <div className="row" style={{ marginTop: 14 }}>
          <div><div className="label">Titik naik</div><div className="value sm">{trip.boarding_point}</div></div>
          <div style={{ textAlign: 'right' }}><div className="label">Titik turun</div><div className="value sm">{trip.dropping_point}</div></div>
        </div>
      </div>
      <div className="ticket-bot">
        <div className="cut" />
        <div className="row">
          <div><div className="label">Penumpang</div><div className="value">{ticket.passenger_name}</div></div>
          <div style={{ textAlign: 'right' }}><div className="label">No. tiket</div><div className="value">{ticket.ticket_number}</div></div>
        </div>
        {used ? (
          <div className="qrbox used" role="status">
            <Icon name="check" />
            <b>Sudah digunakan</b>
            <span className="muted">Check-in {formatShortDateTime(ticket.used_at)} WIB. QR tidak berlaku lagi.</span>
          </div>
        ) : (
          <>
            <div className="qrbox"><QrCode value={ticket.qr_code} /></div>
            <p className="muted qr-note">Tunjukkan QR kepada petugas saat naik. Berlaku untuk 1× check-in.</p>
          </>
        )}
      </div>
      {siblings.status === 'error' && <p className="muted" style={{ fontSize: 12.5, textAlign: 'center' }}>Tiket penumpang lain belum dapat dimuat.</p>}

      <div className="bottombar row-actions">
        <Link className="btn ghost" to={`/pesanan/${ticket.booking_id}`}>Detail Pesanan</Link>
        <Link className="btn ghost" to="/pesanan">Riwayat</Link>
      </div>
    </div>
  );
}
