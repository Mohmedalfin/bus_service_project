import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { bookingCode, Button, IconButton, OptionBar, StateMessage } from '@travel-booking/ui';
import { getBooking, listBookings } from '../api/orders.js';
import { BookingDetail } from '../components/BookingDetail.jsx';
import { BookingTable } from '../components/BookingTable.jsx';
import { DetailDrawer } from '../components/DetailDrawer.jsx';
import { PagedList } from '../components/PagedList.jsx';
import { PeriodFilter } from '../components/PeriodFilter.jsx';
import { BOOKING_STATUS } from '../config/status.js';
import { useListFilter } from '../hooks/useListFilter.js';
import { useLiveRefresh } from '../hooks/useLiveRefresh.js';
import { usePagedList } from '../hooks/usePagedList.js';

// Status sesaat (menyiapkan, memverifikasi, membatalkan) hanya tampil di "Semua".
const STATUSES = ['PENDING_PAYMENT', 'CONFIRMED', 'PAYMENT_EXCEPTION', 'EXPIRED', 'CANCELLED', 'FAILED'];

// A5 · Pesanan (PUB-45, 44).
export function OrdersPage() {
  const { id } = useParams();
  const { search } = useLocation();
  const navigate = useNavigate();
  const filter = useListFilter({ statuses: STATUSES, defaultPeriod: 'semua' });
  const { status, dates } = filter;
  const list = usePagedList((options) => listBookings({ ...options, ...dates, status }), [dates.from, dates.to, status]);
  useLiveRefresh(list.refresh);
  return (
    <>
      <div className="head"><h1 className="title page-title"><b>Pesanan</b></h1><IconButton icon="refresh" label="Muat ulang" onClick={list.reload} /></div>
      <div className="toolbar">
        <OptionBar variant="chips" label="Status pesanan" items={[{ key: '', label: 'Semua' }, ...STATUSES.map((key) => ({ key, label: BOOKING_STATUS[key].label }))].map((item) => ({ ...item, active: status === item.key, onSelect: () => filter.setStatus(item.key) }))} />
        <div className="end"><PeriodFilter label="Tanggal dibuat" filter={filter} /></div>
      </div>
      <PagedList list={list} label="Daftar pesanan" empty={<StateMessage icon="ticket" title={filter.narrowed ? 'Tidak ada pesanan yang cocok' : 'Belum ada pesanan'} action={filter.narrowed && <Button variant="secondary" onClick={filter.showAll}>Tampilkan Semua</Button>}>{filter.narrowed && 'Ubah status atau tanggal dibuat untuk melihat pesanan lain.'}</StateMessage>}>
        {(items) => <BookingTable items={items} trip search={search} />}
      </PagedList>
      <DetailDrawer id={id} load={getBooking} label="Pesanan" title={() => bookingCode(id)} onClose={() => navigate({ pathname: '/pesanan', search })}>
        {(detail) => <BookingDetail detail={detail} />}
      </DetailDrawer>
    </>
  );
}
