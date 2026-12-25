import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { describeError } from '../api/errors.js';
import { listBookings } from '../api/bookings.js';
import { BOOKING_STATUS_LABEL, HISTORY_FILTERS } from '../booking/statusLabels.js';
import { FloatingNav } from '../components/FloatingNav.jsx';
import { Icon } from '../components/Icon.jsx';
import { formatDateTime, formatRupiah } from '../lib/format.js';
import { useSession } from '../session/SessionProvider.jsx';

const PAGE_SIZE = 10;
const bookingCode = (id) => `BKG-${id.slice(0, 8).toUpperCase()}`;

function action(item) {
  if (item.status === 'PENDING_PAYMENT') {
    return { to: `/pesanan/${item.id}/bayar`, label: 'Lanjut bayar', button: true };
  }
  if (item.status === 'CONFIRMED') {
    return { to: `/pesanan/${item.id}`, label: 'Lihat tiket' };
  }
  return { to: `/pesanan/${item.id}`, label: 'Detail' };
}

// Layar 09 · Riwayat pesanan (PUB-43). Hanya milik pelanggan yang login; server yang menegakkan kepemilikan.
export function HistoryPage() {
  const { token } = useSession();
  const [filter, setFilter] = useState(HISTORY_FILTERS[0]);
  const [state, setState] = useState({ items: [], page: 0, hasMore: false, status: 'loading', error: null });
  const abortRef = useRef(null);

  const load = useCallback(async (nextFilter, page) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setState((prev) => ({ ...prev, status: page === 1 ? 'loading' : 'more', error: null, items: page === 1 ? [] : prev.items }));
    try {
      const { data, meta } = await listBookings({ page, limit: PAGE_SIZE, status: nextFilter.status }, { token, signal: controller.signal });
      if (controller.signal.aborted) {
        return;
      }
      setState((prev) => ({ items: page === 1 ? data : [...prev.items, ...data], page, hasMore: Boolean(meta.has_more), status: 'ready', error: null }));
    } catch (error) {
      if (!controller.signal.aborted) {
        setState((prev) => ({ ...prev, status: 'error', error }));
      }
    }
  }, [token]);

  useEffect(() => {
    if (token) {
      load(filter, 1);
    }
    return () => abortRef.current?.abort();
  }, [token, filter, load]);

  const busy = state.status === 'loading' || state.status === 'more';
  return (
    <div className="page hist pad-nav">
      <div className="row" style={{ margin: '4px 0 16px' }}>
        <h1 className="h-title">Riwayat <b>Pesanan</b></h1>
      </div>
      <div className="pills scroll" role="group" aria-label="Filter status">
        {HISTORY_FILTERS.map((f) => (
          <button key={f.key} type="button" className={`pill${f.key === filter.key ? ' on' : ''}`} aria-pressed={f.key === filter.key} onClick={() => setFilter(f)}>{f.label}</button>
        ))}
      </div>

      {state.status === 'loading' && <div className="card skeleton" aria-busy="true" aria-label="Memuat riwayat" />}
      {state.status === 'error' && (
        <div className="card state-card" role="alert">
          <p className="muted">{describeError(state.error)}</p>
          <button type="button" className="btn sm" onClick={() => load(filter, state.page === 0 ? 1 : state.page + 1)}>Coba lagi</button>
        </div>
      )}
      {state.status !== 'loading' && state.status !== 'error' && state.items.length === 0 && (
        <div className="card state-card">
          <h2 className="value">Belum ada pesanan</h2>
          <p className="muted">{filter.status ? 'Tidak ada pesanan dengan status ini.' : 'Pesanan Anda akan muncul di sini.'}</p>
          <Link className="btn sm" to="/cari">Cari jadwal</Link>
        </div>
      )}

      <ul className="plain-list">
        {state.items.map((item) => {
          const st = BOOKING_STATUS_LABEL[item.status] || { label: item.status, tone: 'wait' };
          const act = action(item);
          const route = item.origin_city && item.destination_city ? `${item.origin_city} → ${item.destination_city}` : 'Perjalanan';
          return (
            <li key={item.id} className="card">
              <div className="top"><span className="cities">{route}</span><span className={`chip ${st.tone}`}>{st.label}</span></div>
              <div className="sub">
                {item.departure_at ? `${formatDateTime(item.departure_at)} · ` : ''}{item.seat_count} kursi · {bookingCode(item.id)}
              </div>
              <div className="dash" style={{ margin: '12px 0' }} />
              <div className="row">
                <span className="price">{item.total_amount !== null ? formatRupiah(item.total_amount) : '—'}</span>
                {act.button
                  ? <Link className="btn sm" to={act.to}>{act.label}</Link>
                  : <Link className="link" to={act.to}>{act.label}<Icon name="chev" className="sm" /></Link>}
              </div>
            </li>
          );
        })}
      </ul>

      {state.status === 'ready' && state.hasMore && <button type="button" className="btn ghost sm more" onClick={() => load(filter, state.page + 1)} disabled={busy}>Muat lebih banyak</button>}
      {state.status === 'more' && <p className="muted" role="status" style={{ textAlign: 'center' }}>Memuat…</p>}
      <FloatingNav />
    </div>
  );
}
