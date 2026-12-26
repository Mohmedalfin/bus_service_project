import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge, bookingCode, Button, durationLabel, formatDateTime, formatRupiah, formatTime, Icon, placeSeats, Skeleton, StateMessage, useAsync } from '@travel-booking/ui';
import { describeError } from '../api/errors.js';
import { getFleet, getRoute } from '../api/masters.js';
import { getSchedule, getSeats, listBookings } from '../api/schedules.js';
import { Coach } from '../components/Coach.jsx';
import { CrewPanel } from '../components/CrewPanel.jsx';
import { PagedList } from '../components/PagedList.jsx';
import { PanelFailure } from '../components/PanelFailure.jsx';
import { PublishPanel } from '../components/PublishPanel.jsx';
import { BOOKING_STATUS, SCHEDULE_STATUS } from '../config/status.js';
import { useNow } from '../hooks/useNow.js';
import { usePagedList } from '../hooks/usePagedList.js';
import { filled, nextDayMark, shortDateOf } from '../lib/schedule.js';
import { useSession } from '../session/SessionProvider.jsx';

function TripSummary({ schedule: s }) {
  return (
    <section className="panel" aria-label="Ringkasan perjalanan">
      <div className="trip-hero">
        <div><strong>{formatTime(s.departure_at)}</strong>{shortDateOf(s.departure_at)}<span className="muted">{s.boarding_point}</span></div>
        <div className="mid"><i aria-hidden="true" />{durationLabel(s.departure_at, s.arrival_at)}</div>
        <div><strong>{formatTime(s.arrival_at)}</strong>{shortDateOf(s.arrival_at)}{nextDayMark(s) && <span className="sr-only">,{nextDayMark(s)}</span>}<span className="muted">{s.dropping_point}</span></div>
      </div>
      <dl className="trip-facts">
        <div><dt>Armada</dt><dd>{s.fleet_name}<small>{s.fleet_code}</small></dd></div>
        <div><dt>Harga per kursi</dt><dd>{formatRupiah(s.unit_price)}</dd></div>
        <div><dt>Kursi terisi</dt><dd>{filled(s)} dari {s.capacity}</dd></div>
        <div><dt>Diterbitkan</dt><dd>{s.published_at ? formatDateTime(s.published_at) : 'Belum'}</dd></div>
      </dl>
    </section>
  );
}

// Denah jadwal yang dijual (PUB-28). Draf belum punya denah di API, jadi memakai denah armada saat ini (G-07).
function SeatPanel({ schedule, fleet }) {
  const { token } = useSession();
  const draft = schedule.status === 'DRAFT';
  const sold = useAsync((signal) => (draft ? Promise.resolve(null) : getSeats(schedule.schedule_id, { token, signal })), [schedule.schedule_id, draft]);
  const source = draft ? fleet : sold;
  const seats = draft ? fleet.data?.fleet.seats : sold.data?.data.seats;
  const changed = draft && seats && seats.length !== schedule.capacity;
  const free = seats && !draft ? seats.filter((seat) => seat.availability === 'AVAILABLE').length : 0;
  return (
    <section className="panel" aria-labelledby="seat-title">
      <div className="panel-head wrap"><h2 className="heading" id="seat-title">Denah kursi</h2>{seats && <span className="muted small">{draft ? 'Semua kursi kosong' : `${free} kosong. Biru = terjual atau sedang ditahan`}</span>}</div>
      {source.status === 'error' && <PanelFailure title="Denah tidak dapat dimuat" error={source.error} reload={source.reload} />}
      {source.status !== 'error' && !seats && <div className="pad"><Skeleton rows={1} height={160} label="Memuat denah kursi" /></div>}
      {changed && <p className="pad muted small">Denah armada sudah berubah sejak draf dibuat. Jadwal ini tetap memakai {schedule.capacity} kursi.</p>}
      {seats && (
        <Coach
          slots={placeSeats(seats, schedule.vehicle_type)} vehicleType={schedule.vehicle_type}
          renderSeat={(seat) => seat && <span className={`seat-cell fixed${!draft && seat.availability !== 'AVAILABLE' ? ' taken' : ''}`}>{seat.seat_label}{!draft && seat.availability !== 'AVAILABLE' && <span className="sr-only"> terisi</span>}</span>}
        />
      )}
    </section>
  );
}

function BookingsPanel({ schedule }) {
  const list = usePagedList((options) => listBookings({ ...options, schedule_id: schedule.schedule_id }), [schedule.schedule_id]);
  return (
    <section aria-labelledby="orders-title" className="orders">
      <h2 className="heading" id="orders-title">Pesanan pada jadwal ini</h2>
      <PagedList list={list} label="Pesanan jadwal" empty={<p className="muted">{schedule.status === 'DRAFT' ? 'Pesanan masuk setelah jadwal diterbitkan.' : 'Belum ada pesanan untuk jadwal ini.'}</p>}>
        {(items) => (
          <table className="rows">
            <thead><tr><th>Kode</th><th>Dibuat</th><th>Kursi</th><th className="act">Total</th><th>Status</th></tr></thead>
            <tbody>
              {items.map((b) => (
                <tr key={b.id}>
                  <td className="code"><b>{bookingCode(b.id)}</b></td>
                  <td>{formatDateTime(b.created_at)}</td>
                  <td className="hide-s">{b.seat_count}</td>
                  <td className="act">{b.total_amount === null ? <span className="muted">Belum ada</span> : formatRupiah(b.total_amount)}</td>
                  <td className="st-cell"><Badge tone={BOOKING_STATUS[b.status].tone}>{BOOKING_STATUS[b.status].label}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </PagedList>
    </section>
  );
}

const STATUS_NOTE = {
  PUBLISHED: 'Rute, armada, waktu, dan harga terkunci karena jadwal sudah dijual. Jadwal yang sudah terbit belum dapat dibatalkan dari sistem.',
  DEPARTED: 'Perjalanan sudah berangkat. Data hanya dapat dilihat.',
  COMPLETED: 'Perjalanan sudah selesai. Data hanya dapat dilihat.',
  CANCELLED: 'Jadwal ini dibatalkan saat masih draf dan tidak dapat dibuka kembali.'
};

function Detail({ initial }) {
  const { token } = useSession();
  const now = useNow();
  const [schedule, setSchedule] = useState(initial); // terakhir diterima server
  const draft = schedule.status === 'DRAFT';
  const masters = useAsync(async (signal) => {
    if (!draft) {
      return null;
    }
    const [fleet, route] = await Promise.all([getFleet(schedule.fleet_id, { token, signal }), getRoute(schedule.route_id, { token, signal })]);
    return { fleet: fleet.data, route: route.data };
  }, [draft]);
  const open = draft || schedule.status === 'PUBLISHED';
  const { label, tone } = SCHEDULE_STATUS[schedule.status];
  return (
    <>
      <div className="head">
        <h1 className="title page-title">{schedule.origin_city} ke <b>{schedule.destination_city}</b></h1>
        <div className="head-side"><Badge tone={tone}>{label}</Badge>{draft && <Button variant="secondary" icon="edit" to={`/jadwal?form=${schedule.schedule_id}`}>Ubah Draf</Button>}</div>
      </div>
      <div className="cols">
        <TripSummary schedule={schedule} />
        <div className="cols-side">
          {draft
            ? <PublishPanel schedule={schedule} masters={masters} onChanged={setSchedule} />
            : <section className="panel" aria-labelledby="status-title"><div className="panel-head"><h2 className="heading" id="status-title">Status</h2></div><p className="pad hint muted"><Icon name="lock" className="sm" />{STATUS_NOTE[schedule.status]}</p></section>}
          <CrewPanel schedule={schedule} editable={open && Date.parse(schedule.departure_at) > now} />
        </div>
        <div>
          {open && <SeatPanel schedule={schedule} fleet={masters} />}
          <BookingsPanel schedule={schedule} />
        </div>
      </div>
    </>
  );
}

// A4 · Detail jadwal (PUB-19, 21, 22, 23, 24, 25, 28, 45).
export function ScheduleDetailPage() {
  const { id } = useParams();
  const { token } = useSession();
  const { status, data, error, reload } = useAsync((signal) => getSchedule(id, { token, signal }), [id]);
  const missing = status === 'error' && (error.status === 404 || error.code === 'INVALID_ID');
  return (
    <>
      <Link className="back" to="/jadwal"><Icon name="back" className="sm" />Jadwal</Link>
      {status === 'error' && (
        <section className="card">
          <StateMessage headingLevel="h1" icon="alert" title={missing ? 'Jadwal tidak ditemukan' : 'Jadwal tidak dapat dimuat'} action={!missing && <Button onClick={reload}>Coba Lagi</Button>}>
            {missing ? 'Periksa alamatnya atau pilih jadwal dari papan.' : describeError(error)}
          </StateMessage>
        </section>
      )}
      {status !== 'error' && !data && <Skeleton rows={2} height={220} label="Memuat jadwal" />}
      {status !== 'error' && data && <Detail key={data.data.schedule_id} initial={data.data} />}
    </>
  );
}
