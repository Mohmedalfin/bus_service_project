import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { getSeats, getTrip } from '../api/trips.js';
import { describeError } from '../api/errors.js';
import { saveDraft } from '../booking/draft.js';
import { Icon } from '../components/Icon.jsx';
import { Stepper } from '../components/Stepper.jsx';
import { Topbar } from '../components/Topbar.jsx';
import { MAX_SEATS } from '../config/search.js';
import { useAsync } from '../hooks/useAsync.js';
import { formatRupiah, formatTime } from '../lib/format.js';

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

function Seat({ seat, selected, onToggle }) {
  const taken = seat.availability !== 'AVAILABLE';
  return (
    <button
      type="button"
      className={`seat${taken ? ' booked' : ''}${selected ? ' sel' : ''}`}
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
    return <div className="page"><Topbar title="Pilih Kursi" backTo="/cari" /><div className="card skeleton seat-skeleton" aria-busy="true" aria-label="Memuat peta kursi" /></div>;
  }
  if (status === 'error') {
    const notFound = ['NOT_FOUND', 'INVALID_ID'].includes(error.code);
    const message = notFound ? 'Jadwal tidak ditemukan.' : error.code === 'SCHEDULE_NOT_BOOKABLE' ? 'Jadwal ini sudah tidak dapat dipesan.' : describeError(error);
    return (
      <div className="page">
        <Topbar title="Pilih Kursi" backTo="/cari" />
        <div className="card state-card" role="alert">
          <h2 className="value">Peta kursi belum dapat ditampilkan</h2>
          <p className="muted">{message}</p>
          {error.retryable ? <button type="button" className="btn sm" onClick={reload}>Coba lagi</button> : <Link className="btn sm ghost" to="/cari">Cari jadwal lain</Link>}
        </div>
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

  return (
    <div className="page seats-page">
      <Topbar
        title="Pilih Kursi"
        subtitle={`${trip.origin_city} → ${trip.destination_city} · ${formatTime(trip.departure_at)}`}
        backTo="/cari"
        action={<button type="button" className="icon-btn" aria-label="Muat ulang ketersediaan kursi" onClick={reload} disabled={status === 'loading'}><Icon name="refresh" /></button>}
      />
      <Stepper current={1} />
      {!bookable && <p className="notice wait" role="status"><Icon name="info" />Penjualan jadwal ini sudah ditutup atau kursi habis.</p>}
      <div className="legend" aria-hidden="true">
        <span><i style={{ background: 'var(--blue-500)' }} />Dipilih</span>
        <span><i style={{ background: 'var(--blue-100)', border: '1.5px solid #CFE0FD' }} />Tersedia</span>
        <span><i style={{ background: '#EDF0F6', border: '1.5px solid #E1E6F0' }} />Terisi</span>
      </div>
      <div className="seatmap">
        <div className="cab">
          <span className="cab-item"><Icon name="door" className="sm" />PINTU</span>
          <span className="cab-item">SUPIR<Icon name="wheel" /></span>
        </div>
        <div role="group" aria-label="Peta kursi">
          {rows.map((row) => (
            <div key={row.number} className="srow" style={{ gridTemplateColumns: `${'44px '.repeat(row.leftSize)}30px ${'44px '.repeat(row.rightSize)}`.trim() }}>
              {Array.from({ length: row.leftSize }, (_, i) => row.left[i] ? <Seat key={row.left[i].schedule_seat_id} seat={row.left[i]} selected={selectedIds.has(row.left[i].schedule_seat_id)} onToggle={toggle} /> : <span key={`l${i}`} />)}
              <span className="rownum" aria-hidden="true">{row.number}</span>
              {Array.from({ length: row.rightSize }, (_, i) => row.right[i] ? <Seat key={row.right[i].schedule_seat_id} seat={row.right[i]} selected={selectedIds.has(row.right[i].schedule_seat_id)} onToggle={toggle} /> : <span key={`r${i}`} />)}
            </div>
          ))}
        </div>
      </div>
      <p className="muted seat-note">Ketersediaan bersifat indikatif. Kursi baru ditahan untuk Anda saat pesanan dibuat.</p>

      <div className="sumbar">
        <p className="muted" role="status" aria-live="polite">{notice}</p>
        <div className="row" style={{ marginBottom: 12 }}>
          <div>
            <div className="label">Kursi dipilih</div>
            <div style={{ marginTop: 4, minHeight: 26 }}>{selected.length === 0 ? <span className="label">Belum ada</span> : selected.map((s) => <span className="tag" key={s.id}>{s.label}</span>)}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="label">Perkiraan total · {selected.length} kursi</div>
            <div className="price" style={{ fontSize: 22 }}>{formatRupiah(estimate)}</div>
          </div>
        </div>
        <button type="button" className="btn" disabled={selected.length === 0 || !bookable} onClick={next}>
          Lanjut ke Data Penumpang<Icon name="chev" />
        </button>
      </div>
    </div>
  );
}
