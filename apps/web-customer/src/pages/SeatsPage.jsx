import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { getSeats, getTrip } from '../api/trips.js';
import { describeError } from '../api/errors.js';
import { saveDraft } from '../booking/draft.js';
import { Icon } from '../components/Icon.jsx';
import { Stepper } from '../components/Stepper.jsx';
import { Alert } from '../components/ui/Alert.jsx';
import { Button, IconButton } from '../components/ui/Button.jsx';
import { Skeleton, StateMessage } from '../components/ui/Feedback.jsx';
import { MAX_SEATS } from '../config/search.js';
import { useAsync } from '../hooks/useAsync.js';
import { PageHeader } from '../layout/PageHeader.jsx';
import { formatDateLong, formatRupiah, formatTime, wibDateKey } from '../lib/format.js';

// Presentasi: API hanya memberi label + urutan kursi (tanpa baris/kolom), jadi tata letak mengikuti jenis kendaraan.
const SEATS_PER_SIDE = { BUS: [2, 2], TRAVEL: [2, 1] };

function buildRows(seats, vehicleType) {
  const [left, right] = SEATS_PER_SIDE[vehicleType] || SEATS_PER_SIDE.BUS;
  const perRow = left + right;
  const rows = [];
  for (let i = 0; i < seats.length; i += perRow) {
    const chunk = seats.slice(i, i + perRow);
    rows.push({ number: rows.length + 1, left: chunk.slice(0, left), right: chunk.slice(left), leftSize: left, rightSize: right });
  }
  return rows;
}

// Huruf kolom (A–D) hanya ditampilkan bila label kursi benar-benar seragam per kolom, mis. 1A/2A/3A.
function columnLetters(rows, side, size) {
  return Array.from({ length: size }, (_, i) => {
    const letters = new Set(rows.map((r) => r[side][i]).filter(Boolean).map((s) => s.seat_label.replace(/\d/g, '')));
    return letters.size === 1 ? [...letters][0] : '';
  });
}

function Seat({ seat, selected, onToggle }) {
  const taken = seat.availability !== 'AVAILABLE';
  return (
    <button
      type="button"
      className={`seat${selected ? ' on' : ''}`}
      disabled={taken}
      aria-pressed={taken ? undefined : selected}
      aria-label={`Kursi ${seat.seat_label}, ${taken ? 'tidak tersedia' : selected ? 'dipilih' : 'tersedia'}`}
      onClick={() => onToggle(seat)}
    >
      {seat.seat_label}
    </button>
  );
}

// Layar 04 · Pilih kursi (PUB-27, PUB-28). Kursi di-hold server saat pesanan dibuat, bukan saat dipilih.
export function SeatsPage() {
  const { scheduleId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const paxRaw = Number.parseInt(params.get('pax'), 10);
  const maxSelectable = Number.isInteger(paxRaw) ? Math.min(Math.max(paxRaw, 1), MAX_SEATS) : 1;

  const [selected, setSelected] = useState([]); // [{ id, label }]
  const [notice, setNotice] = useState(null);

  const { status, data, error, reload } = useAsync(async (signal) => {
    const [trip, seats] = await Promise.all([getTrip(scheduleId, signal), getSeats(scheduleId, signal)]);
    return { trip: trip.data, seats: seats.data };
  }, [scheduleId]);

  const seats = useMemo(() => (data ? [...data.seats.seats].sort((a, b) => a.sort_order - b.sort_order) : []), [data]);
  const rows = useMemo(() => (data ? buildRows(seats, data.trip.vehicle_type) : []), [seats, data]);

  // Setelah muat ulang: kursi terpilih yang sudah diambil orang lain dilepas dan pengguna diberi tahu.
  useEffect(() => {
    if (!data) {
      return;
    }
    const free = new Set(seats.filter((s) => s.availability === 'AVAILABLE').map((s) => s.schedule_seat_id));
    setSelected((prev) => {
      const kept = prev.filter((s) => free.has(s.id));
      if (kept.length !== prev.length) {
        setNotice('Beberapa kursi pilihan Anda sudah tidak tersedia dan dilepas dari pilihan.');
      }
      return kept;
    });
  }, [data, seats]);

  function toggle(seat) {
    setNotice(null);
    setSelected((prev) => {
      if (prev.some((s) => s.id === seat.schedule_seat_id)) {
        return prev.filter((s) => s.id !== seat.schedule_seat_id);
      }
      if (prev.length >= maxSelectable) {
        setNotice(`Maksimal ${maxSelectable} kursi untuk ${maxSelectable} penumpang.`);
        return prev;
      }
      return [...prev, { id: seat.schedule_seat_id, label: seat.seat_label }];
    });
  }

  if (status === 'loading' && !data) {
    return <div className="page page-flow"><PageHeader title="Pilih Kursi" backTo="/cari" /><Stepper current={1} /><Skeleton height={480} label="Memuat peta kursi" /></div>;
  }
  if (status === 'error') {
    const notFound = ['NOT_FOUND', 'INVALID_ID'].includes(error.code);
    const message = notFound ? 'Jadwal tidak ditemukan.' : error.code === 'SCHEDULE_NOT_BOOKABLE' ? 'Jadwal ini sudah tidak dapat dipesan.' : describeError(error);
    return (
      <div className="page page-flow">
        <PageHeader title="Pilih Kursi" backTo="/cari" />
        <StateMessage icon="alert" role="alert" title="Peta kursi belum dapat ditampilkan" action={error.retryable ? <Button variant="secondary" onClick={reload}>Coba lagi</Button> : <Button variant="secondary" to="/cari">Cari jadwal lain</Button>}>{message}</StateMessage>
      </div>
    );
  }

  const { trip, seats: seatMap } = data;
  const unitPrice = Number(trip.unit_price);
  const bookable = trip.bookable && seatMap.bookable;
  const selectedIds = new Set(selected.map((s) => s.id));
  const estimate = unitPrice * selected.length; // perkiraan; total final dihitung server saat pesanan dibuat

  function next() {
    saveDraft({
      scheduleId: trip.schedule_id,
      pax: maxSelectable,
      unitPrice,
      seats: selected.map((s) => ({ scheduleSeatId: s.id, seatLabel: s.label })),
      trip: {
        originCity: trip.origin_city, destinationCity: trip.destination_city,
        departureAt: trip.departure_at, arrivalAt: trip.arrival_at,
        fleetName: trip.fleet_name, vehicleType: trip.vehicle_type
      }
    });
    navigate('/pesan/penumpang');
  }

  const { leftSize = 0, rightSize = 0 } = rows[0] || {};
  const columns = { gridTemplateColumns: `repeat(${leftSize}, var(--seat)) 28px repeat(${rightSize}, var(--seat))` };
  const letters = [...columnLetters(rows, 'left', leftSize), null, ...columnLetters(rows, 'right', rightSize)];
  const cells = (list, size, side) => Array.from({ length: size }, (_, i) => (list[i]
    ? <Seat key={list[i].schedule_seat_id} seat={list[i]} selected={selectedIds.has(list[i].schedule_seat_id)} onToggle={toggle} />
    : <span key={`${side}${i}`} />));

  return (
    <div className="page page-flow">
      <PageHeader
        title="Pilih Kursi"
        subtitle={`${trip.origin_city} → ${trip.destination_city}, ${formatTime(trip.departure_at)} WIB`}
        backTo="/cari"
        action={<IconButton icon="refresh" label="Muat ulang ketersediaan kursi" className={status === 'loading' ? 'spin' : ''} onClick={reload} disabled={status === 'loading'} />}
      />
      <Stepper current={1} />
      <div className="flow">
        <div className="flow-main">
          {!bookable && <Alert tone="wait" icon="info" role="status">Penjualan jadwal ini sudah ditutup atau kursi habis.</Alert>}
          <div className="card seatmap">
            <ul className="legend" aria-hidden="true">
              <li><i className="on" />Dipilih</li><li><i />Tersedia</li><li><i className="taken" />Terisi</li>
            </ul>
            <div className="cab" aria-hidden="true"><span><Icon name="door" />Pintu</span><span>Sopir<Icon name="wheel" /></span></div>
            {letters.some(Boolean) && <div className="srow srow-head" style={columns} aria-hidden="true">{letters.map((l, i) => <span key={i}>{l}</span>)}</div>}
            <div role="group" aria-label="Peta kursi">
              {rows.map((row) => (
                <div key={row.number} className="srow" style={columns}>
                  {cells(row.left, leftSize, 'l')}
                  <span className="rownum" aria-hidden="true">{row.number}</span>
                  {cells(row.right, rightSize, 'r')}
                </div>
              ))}
            </div>
          </div>
          <p className="muted small page-note">Kursi baru ditahan untuk Anda saat pesanan dibuat.</p>
        </div>

        <aside className="action-bar" aria-label="Ringkasan pilihan">
          <div className="wide-only aside-trip"><h2 className="heading">{trip.fleet_name}</h2><p className="muted">{formatDateLong(wibDateKey(new Date(trip.departure_at)))}, {formatTime(trip.departure_at)} WIB</p><p className="muted">Naik di {trip.boarding_point}</p></div>
          <p className="form-note tone-wait" role="status" aria-live="polite">{notice}</p>
          <dl className="action-sum">
            <div><dt>Kursi dipilih</dt><dd className="strong">{selected.length === 0 ? <span className="muted">Belum ada</span> : selected.map((s) => s.label).join(', ')}</dd></div>
            <div><dt>Perkiraan total</dt><dd className="price">{formatRupiah(estimate)}</dd></div>
          </dl>
          <Button block iconEnd="chev" disabled={selected.length === 0 || !bookable} onClick={next}>Lanjut ke Data Penumpang</Button>
        </aside>
      </div>
    </div>
  );
}
