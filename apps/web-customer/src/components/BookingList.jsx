import { Link } from 'react-router-dom';
import { describeError } from '../api/errors.js';
import { bookingCode } from '../booking/bookingCode.js';
import { BOOKING_STATUS_LABEL } from '../booking/statusLabels.js';
import { formatDateTime, formatRupiah } from '../lib/format.js';
import { Icon } from './Icon.jsx';
import { Button } from './ui/Button.jsx';
import { Badge, Skeleton, StateMessage } from './ui/Feedback.jsx';

function actionFor(item) {
  if (item.status === 'PENDING_PAYMENT') {
    return { to: `/pesanan/${item.id}/bayar`, label: 'Lanjut bayar', primary: true };
  }
  if (item.status === 'CONFIRMED' && item.issuance_status === 'ISSUED') {
    return { to: `/pesanan/${item.id}/tiket`, label: 'Lihat tiket' };
  }
  return { to: `/pesanan/${item.id}`, label: 'Detail' };
}

export function BookingCard({ item, showStatus = true, heading: Heading = 'h2' }) {
  const status = BOOKING_STATUS_LABEL[item.status] || { label: item.status, tone: 'wait' };
  const action = actionFor(item);
  const title = item.origin_city && item.destination_city ? `${item.origin_city} → ${item.destination_city}` : 'Perjalanan';
  const closed = status.tone === 'off';
  return (
    <li className={`card booking${closed ? ' is-closed' : ''}`}>
      <div className="booking-head"><Heading className="heading">{title}</Heading>{showStatus && <Badge tone={status.tone}>{status.label}</Badge>}</div>
      {item.departure_at && <p className="booking-when">{formatDateTime(item.departure_at)}</p>}
      <p className="booking-meta"><span>{item.seat_count} kursi</span><span>Kode {bookingCode(item.id)}</span></p>
      <div className="booking-foot">
        <span className="price">{item.total_amount !== null ? formatRupiah(item.total_amount) : 'Belum ada total'}</span>
        {action.primary
          ? <Button size="sm" to={action.to}>{action.label}</Button>
          : <Link className="text-link" to={action.to} aria-label={`${action.label} ${title}`}>{action.label}<Icon name="chev" className="sm" /></Link>}
      </div>
    </li>
  );
}

// Daftar + seluruh keadaannya (memuat, gagal, kosong, muat lagi). `render` mengatur susunan kartu.
export function BookingList({ list, empty, render }) {
  if (list.status === 'loading') {
    return <Skeleton rows={3} height={164} label="Memuat pesanan" />;
  }
  if (list.status === 'error' && list.items.length === 0) {
    return <StateMessage title="Pesanan belum dapat dimuat" role="alert" action={<Button variant="secondary" onClick={list.loadNext}>Coba lagi</Button>}>{describeError(list.error)}</StateMessage>;
  }
  if (list.items.length === 0) {
    return empty;
  }
  return (
    <>
      {render(list.items)}
      {list.status === 'error' && <p className="form-note tone-bad" role="alert">{describeError(list.error)}</p>}
      {(list.hasMore || list.status === 'error') && <Button variant="secondary" block loading={list.status === 'more'} onClick={list.loadNext}>{list.status === 'more' ? 'Memuat…' : 'Muat lebih banyak'}</Button>}
    </>
  );
}
