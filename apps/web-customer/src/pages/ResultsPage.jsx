import { useCallback, useEffect, useRef, useState } from 'react';
import { useStaggerIn } from '../motion/useStaggerIn.js';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { searchTrips } from '../api/trips.js';
import { describeError } from '../api/errors.js';
import { Icon } from '../components/Icon.jsx';
import { Topbar } from '../components/Topbar.jsx';
import { MAX_SEATS, VEHICLE_FILTERS } from '../config/search.js';
import { addDays, dayParts, durationLabel, formatDateLong, formatRupiah, formatTime, isDateKey, wibDateKey } from '../lib/format.js';

const DATE_STRIP_DAYS = 5;

function availability(trip) {
  if (!trip.bookable) {
    return trip.available_seats === 0 ? { label: 'Penuh', tone: 'off' } : { label: 'Penjualan ditutup', tone: 'off' };
  }
  // Label visual saja (bukan aturan bisnis): sisa ≤ 5 kursi atau ≤ 25% kapasitas.
  return trip.available_seats <= 5 || trip.available_seats / trip.capacity <= 0.25 ? { label: 'Hampir penuh', tone: 'wait' } : { label: 'Tersedia', tone: 'ok' };
}

function TripCard({ trip, pax }) {
  const state = availability(trip);
  const ratio = trip.capacity > 0 ? Math.round((trip.available_seats / trip.capacity) * 100) : 0;
  const body = (
    <>
      <div className="head">
        <div className="op">
          <span className="logo"><Icon name={trip.vehicle_type === 'TRAVEL' ? 'van' : 'bus'} /></span>
          <div>
            <div className="value" style={{ fontSize: 14 }}>{trip.fleet_name}</div>
            <div className="label">{trip.fleet_code} · {trip.capacity} kursi</div>
          </div>
        </div>
        <span className={`chip ${state.tone}`}>{state.label}</span>
      </div>
      <div className="route">
        <div><div className="time">{formatTime(trip.departure_at)}</div><div className="label">{trip.origin_city}</div></div>
        <div className="line"><span>{durationLabel(trip.departure_at, trip.arrival_at)}</span></div>
        <div style={{ textAlign: 'right' }}><div className="time">{formatTime(trip.arrival_at)}</div><div className="label">{trip.destination_city}</div></div>
      </div>
      <div className="label trip-point">Naik: {trip.boarding_point} · Turun: {trip.dropping_point}</div>
      <div className="dash" />
      <div className="row">
        <div>
          <div className="label">{trip.available_seats > 0 ? `Sisa ${trip.available_seats} kursi` : 'Kursi habis'}</div>
          <div className="meter" aria-hidden="true"><i style={{ width: `${ratio}%`, background: state.tone === 'wait' ? '#E8A317' : undefined }} /></div>
        </div>
        <div className="row" style={{ gap: 12 }}>
          <div className="price">{formatRupiah(trip.unit_price)}<small>/kursi</small></div>
          {trip.bookable
            ? <Link className="btn sm" to={`/trip/${trip.schedule_id}/kursi?pax=${pax}`} aria-label={`Pilih ${trip.fleet_name} berangkat ${formatTime(trip.departure_at)}`}>Pilih</Link>
            : <span className="btn sm btn-off" aria-disabled="true">Pilih</span>}
        </div>
      </div>
    </>
  );
  return <li><article className={`card trip${trip.bookable ? '' : ' disabled'}`}>{body}</article></li>;
}

// Layar 03 · Hasil pencarian (PUB-26). Gagal upstream tidak pernah ditampilkan sebagai hasil kosong.
export function ResultsPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const today = wibDateKey();

  const originCity = (params.get('origin_city') || '').trim();
  const destinationCity = (params.get('destination_city') || '').trim();
  const date = params.get('date');
  const vehicleType = ['BUS', 'TRAVEL'].includes(params.get('vehicle_type')) ? params.get('vehicle_type') : '';
  const paxRaw = Number.parseInt(params.get('pax'), 10);
  const pax = Number.isInteger(paxRaw) ? Math.min(Math.max(paxRaw, 1), MAX_SEATS) : 1;
  const valid = originCity && destinationCity && isDateKey(date) && date >= today;

  const [state, setState] = useState({ status: 'loading', items: [], page: 1, hasMore: false, error: null, loadingMore: false });
  const [tick, setTick] = useState(0);
  const controllerRef = useRef(null);
  const listRef = useRef(null);
  useStaggerIn(listRef, state.status === 'success' ? `${originCity}|${destinationCity}|${date}|${vehicleType}` : null);

  useEffect(() => {
    if (!valid) {
      return undefined;
    }
    const controller = new AbortController();
    controllerRef.current = controller;
    setState({ status: 'loading', items: [], page: 1, hasMore: false, error: null, loadingMore: false });
    searchTrips({ originCity, destinationCity, date, vehicleType: vehicleType || undefined, page: 1 }, controller.signal).then(
      ({ data, meta }) => {
        if (!controller.signal.aborted) {
          setState({ status: 'success', items: data, page: 1, hasMore: Boolean(meta && meta.has_more), error: null, loadingMore: false });
        }
      },
      (error) => {
        if (!controller.signal.aborted) {
          setState({ status: 'error', items: [], page: 1, hasMore: false, error, loadingMore: false });
        }
      }
    );
    return () => controller.abort();
  }, [valid, originCity, destinationCity, date, vehicleType, tick]);

  const loadMore = useCallback(() => {
    const controller = controllerRef.current;
    setState((prev) => ({ ...prev, loadingMore: true }));
    searchTrips({ originCity, destinationCity, date, vehicleType: vehicleType || undefined, page: state.page + 1 }, controller.signal).then(
      ({ data, meta }) => {
        if (!controller.signal.aborted) {
          setState((prev) => ({ ...prev, items: [...prev.items, ...data], page: prev.page + 1, hasMore: Boolean(meta && meta.has_more), loadingMore: false, loadMoreError: null }));
        }
      },
      (error) => {
        if (!controller.signal.aborted) {
          setState((prev) => ({ ...prev, loadingMore: false, loadMoreError: error }));
        }
      }
    );
  }, [originCity, destinationCity, date, vehicleType, state.page]);

  if (!valid) {
    return <Navigate to="/cari" replace />;
  }

  const withParam = (patch) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) {
        next.set(k, v);
      } else {
        next.delete(k);
      }
    }
    return `/hasil?${next.toString()}`;
  };
  const stripStart = (() => {
    const start = addDays(date, -2);
    return start < today ? today : start;
  })();
  const strip = Array.from({ length: DATE_STRIP_DAYS }, (_, i) => addDays(stripStart, i));

  return (
    <div className="page results">
      <Topbar title={`${originCity} → ${destinationCity}`} subtitle={`${pax} penumpang · ${formatDateLong(date)}`} backTo="/cari" />
      <nav className="dates" aria-label="Pilih tanggal">
        {strip.map((key) => {
          const d = dayParts(key);
          return (
            <Link key={key} to={withParam({ date: key })} replace className={`d${key === date ? ' on' : ''}`} aria-current={key === date ? 'date' : undefined} aria-label={formatDateLong(key).replace(', ', ' ')}>
              <small>{d.weekday}</small>{" "}<b>{d.day}</b>
            </Link>
          );
        })}
      </nav>
      <div className="pills" role="group" aria-label="Jenis kendaraan">
        {VEHICLE_FILTERS.map((v) => (
          <Link key={v.value} to={withParam({ vehicle_type: v.value })} replace className={`pill${vehicleType === v.value ? ' on' : ''}`} aria-current={vehicleType === v.value ? 'true' : undefined}>{v.label}</Link>
        ))}
      </div>

      {state.status === 'loading' && (
        <ul className="trip-list" aria-busy="true" aria-label="Memuat jadwal">
          {[0, 1].map((i) => <li key={i}><div className="card trip skeleton" /></li>)}
        </ul>
      )}

      {state.status === 'error' && (
        <div className="card state-card" role="alert">
          <h2 className="value">Jadwal belum dapat dimuat</h2>
          <p className="muted">{describeError(state.error)}</p>
          <button type="button" className="btn sm" onClick={() => setTick((n) => n + 1)}>Coba lagi</button>
        </div>
      )}

      {state.status === 'success' && state.items.length === 0 && (
        <div className="card state-card">
          <h2 className="value">Belum ada jadwal</h2>
          <p className="muted">Tidak ada perjalanan {originCity} → {destinationCity} pada {formatDateLong(date)}. Coba tanggal lain atau jenis kendaraan lain.</p>
          <button type="button" className="btn sm ghost" onClick={() => navigate('/cari')}>Ubah pencarian</button>
        </div>
      )}

      {state.status === 'success' && state.items.length > 0 && (
        <>
          <ul className="trip-list" ref={listRef}>{state.items.map((trip) => <TripCard key={trip.schedule_id} trip={trip} pax={pax} />)}</ul>
          {state.loadMoreError && <p className="form-error" role="alert">{describeError(state.loadMoreError)}</p>}
          {state.hasMore && (
            <button type="button" className="btn ghost more" disabled={state.loadingMore} onClick={loadMore}>
              {state.loadingMore ? 'Memuat…' : 'Muat jadwal lainnya'}
            </button>
          )}
        </>
      )}
    </div>
  );
}
