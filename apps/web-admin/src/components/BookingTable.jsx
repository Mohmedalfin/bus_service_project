import { Link } from 'react-router-dom';
import { Badge, bookingCode, formatDateTime, formatRupiah } from '@travel-booking/ui';
import { BOOKING_STATUS } from '../config/status.js';

// Baris pesanan (PUB-45). `trip` menampilkan kolom perjalanan; `search` menjaga saringan daftar saat rincian dibuka.
export function BookingTable({ items, trip = false, search = '' }) {
  return (
    <table className="rows">
      <thead><tr><th>Kode</th>{trip && <th>Perjalanan</th>}<th>Dibuat</th><th>Kursi</th><th className="act">Total</th><th>Status</th></tr></thead>
      <tbody>
        {items.map((b) => (
          <tr key={b.id} className="linked">
            <td className="code"><Link to={{ pathname: `/pesanan/${b.id}`, search }}><b>{bookingCode(b.id)}</b></Link></td>
            {trip && <td>{b.origin_city ? <>{b.origin_city} ke {b.destination_city}<small>{formatDateTime(b.departure_at)}</small></> : <span className="muted">Kursi belum ditahan</span>}</td>}
            <td className={trip ? 'hide-s' : undefined}>{formatDateTime(b.created_at)}</td>
            <td className="hide-s">{b.seat_count}</td>
            <td className="act">{b.total_amount === null ? <span className="muted">Belum ada</span> : <b>{formatRupiah(b.total_amount)}</b>}</td>
            <td className="st-cell"><Badge tone={BOOKING_STATUS[b.status].tone}>{BOOKING_STATUS[b.status].label}</Badge></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
