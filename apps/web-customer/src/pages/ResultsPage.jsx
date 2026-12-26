import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { searchTrips } from '../api/trips.js';
import { describeError } from '../api/errors.js';
import { addRecent } from '../booking/recentSearches.js';
import { TripRoute } from '../components/TripRoute.jsx';
import { Badge, Button, formatDateLong, formatRupiah, formatTime, IconButton, isDateKey, OptionBar, Select, Skeleton, StateMessage, wibDateKey } from '@travel-booking/ui';
import { DateStrip } from '../components/DateStrip.jsx';
import { MAX_SEATS, VEHICLE_FILTERS } from '../config/search.js';
import { PageHeader } from '../layout/PageHeader.jsx';
import { useStaggerIn } from '../motion/useStaggerIn.js';

const SORTS = [{ value: '', label: 'Berangkat paling awal' }, { value: 'harga', label: 'Harga terendah' }];

// Badge hanya untuk keadaan yang perlu diperhatikan; ketersediaan biasa cukup dari teks "Sisa n kursi".
function warning(trip) {
  if (!trip.bookable) {
    return { label: trip.available_seats === 0 ? 'Penuh' : 'Penjualan ditutup', tone: 'off' };
  }
  // Label visual saja (bukan aturan bisnis): sisa ≤ 5 kursi atau ≤ 25% kapasitas.
  return trip.available_seats <= 5 || trip.available_seats / trip.capacity <= 0.25 ? { label: 'Hampir penuh', tone: 'wait' } : null;
}

function TripCard({ trip, pax }) {
  const badge = warning(trip);
  return (
    <li>
      <article className={`card trip${trip.bookable ? '' : ' is-closed'}`}>
        <div className="trip-operator">
          <h2 className="strong">{trip.fleet_name}</h2>
          <p className="muted small">{trip.vehicle_type === 'TRAVEL' ? 'Travel' : 'Bus'} {trip.capacity} kursi</p>
          {badge && <Badge tone={badge.tone}>{badge.label}</Badge>}
        </div>
        <TripRoute departureAt={trip.departure_at} arrivalAt={trip.arrival_at} origin={trip.origin_city} destination={trip.destination_city} boarding={trip.boarding_point} dropping={trip.dropping_point} />
        <div className="trip-buy">
          <div>
            <p className="price">{formatRupiah(trip.unit_price)}<small> /kursi</small></p>
            <p className={`small ${badge?.tone === 'wait' ? 'tone-wait strong' : 'muted'}`}>{trip.available_seats > 0 ? `Sisa ${trip.available_seats} kursi` : 'Kursi habis'}</p>
          </div>
          <Button to={`/trip/${trip.schedule_id}/kursi?pax=${pax}`} disabled={!trip.bookable} aria-label={`Pilih ${trip.fleet_name} berangkat ${formatTime(trip.departure_at)}`}>Pilih</Button>
        </div>
      </article>
    </li>
  );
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

  // Pengurutan harga dilakukan di klien, jadi hanya ditawarkan bila seluruh hasil sudah termuat (API tidak menerima `sort`).
  const sort = params.get('urut') === 'harga' ? 'harga' : '';
  const sorted = useMemo(() => (sort && !state.hasMore ? [...state.items].sort((a, b) => a.unit_price - b.unit_price) : state.items), [sort, state.hasMore, state.items]);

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
  const { items, hasMore } = state;
  // Mengganti alamat, bukan menambah riwayat, supaya Kembali tetap menuju layar cari.
  function swapCities() {
    addRecent({ origin: destinationCity, destination: originCity, pax });
    navigate(withParam({ origin_city: destinationCity, destination_city: originCity }), { replace: true });
  }
  return (
    <div className="page page-results">
      <PageHeader title={`${originCity} → ${destinationCity}`} subtitle={`${formatDateLong(date)}, ${pax} penumpang`} backTo="/cari" action={<IconButton icon="swap" label="Tukar asal dan tujuan" className="swap-route" onClick={swapCities} />} />
      <DateStrip value={date} today={today} hrefFor={(key) => withParam({ date: key })} />
      <div className="results-bar">
        <OptionBar variant="chips" label="Jenis kendaraan" items={VEHICLE_FILTERS.map((v) => ({ key: v.value || 'ALL', label: v.label, to: withParam({ vehicle_type: v.value }), replace: true, active: vehicleType === v.value }))} />
        {state.status === 'success' && items.length > 1 && !hasMore && <Select label="Urutkan" className="select-inline" align="end" value={sort} options={SORTS} onChange={(value) => navigate(withParam({ urut: value }), { replace: true })} />}
      </div>

      {state.status === 'loading' && <Skeleton rows={3} height={170} label="Memuat jadwal" />}

      {state.status === 'error' && (
        <StateMessage icon="alert" role="alert" title="Jadwal belum dapat dimuat" action={<Button variant="secondary" onClick={() => setTick((n) => n + 1)}>Coba lagi</Button>}>{describeError(state.error)}</StateMessage>
      )}

      {state.status === 'success' && items.length === 0 && (
        <StateMessage icon="bus" title="Belum ada jadwal" action={<Button variant="secondary" to="/cari">Ubah pencarian</Button>}>
          Tidak ada perjalanan {originCity} → {destinationCity} pada {formatDateLong(date)}. Coba tanggal lain atau jenis kendaraan lain.
        </StateMessage>
      )}

      {state.status === 'success' && items.length > 0 && (
        <>
          <ul className="stack" ref={listRef}>{sorted.map((trip) => <TripCard key={trip.schedule_id} trip={trip} pax={pax} />)}</ul>
          {state.loadMoreError && <p className="form-note tone-bad" role="alert">{describeError(state.loadMoreError)}</p>}
          {hasMore && <Button variant="secondary" block className="load-more" loading={state.loadingMore} onClick={loadMore}>{state.loadingMore ? 'Memuat…' : 'Muat jadwal lainnya'}</Button>}
        </>
      )}
    </div>
  );
}
