import { Link } from 'react-router-dom';
import { addDays, formatTime, wibDateKey } from '@travel-booking/ui';
import { barLabel, barPosition, buildLanes, DAY_MS, dayStart, nextDayMark, seatText, shortDate, shortDateOf } from '../lib/schedule.js';

const BAR_CLASS = { DRAFT: 'draft', PUBLISHED: 'pub', DEPARTED: 'done', COMPLETED: 'done' };

const frame = (at) => ({ left: `calc(${at.left}% + 1px)`, width: `calc(${at.width}% - 2px)` });
const cuts = (at) => `${at.cutLeft ? ' cut-l' : ''}${at.cutRight ? ' cut-r' : ''}`;

function TripBar({ trip, from, to }) {
  const at = barPosition(trip, from, to);
  if (!at) {
    return null;
  }
  const label = `${trip.origin_city} ke ${trip.destination_city}, berangkat ${shortDateOf(trip.departure_at)} ${formatTime(trip.departure_at)}, tiba ${formatTime(trip.arrival_at)}${nextDayMark(trip)}, ${trip.status === 'DRAFT' ? 'draf' : `terisi ${trip.capacity - trip.available_seats} dari ${trip.capacity} kursi`}`;
  return (
    <Link to={`/jadwal/${trip.schedule_id}`} className={`trip-bar ${BAR_CLASS[trip.status]}${cuts(at)}`} style={{ ...frame(at), '--v': `${((trip.capacity - trip.available_seats) / trip.capacity) * 100}%` }} title={label}>
      <span className="sr-only">{label}</span>
      <b aria-hidden="true">{formatTime(trip.departure_at)}<span>{seatText(trip)}</span></b>
      <small aria-hidden="true">{barLabel(trip)}</small>
    </Link>
  );
}

// Pratinjau jadwal yang sedang diisi di form.
function GhostBar({ draft, from, to }) {
  const at = barPosition(draft, from, to);
  return at && (
    <div className={`trip-bar ghost${draft.clash ? ' bad' : ''}${cuts(at)}`} style={frame(at)}>
      <b>{formatTime(draft.departure_at)}<span>{draft.clash ? 'Bentrok' : 'Jadwal ini'}</span></b>
      <small>{draft.clash ? 'Bentrok' : 'Belum disimpan'}</small>
    </div>
  );
}

/** Papan armada: satu lajur per armada, waktu WIB dari kiri ke kanan. draft: { id, fleet_id, departure_at, arrival_at, clash }. */
export function ScheduleBoard({ fleets, schedules, fromKey, days, now, draft }) {
  const from = dayStart(fromKey);
  const to = from + days * DAY_MS;
  const visible = schedules.filter((s) => s.status !== 'CANCELLED' && s.schedule_id !== draft?.id && barPosition(s, from, to));
  const lanes = buildLanes(fleets, visible);
  const step = days > 3 ? 24 : 6;
  const lines = Array.from({ length: (days * 24) / step }, (_, i) => i * step);
  const today = wibDateKey(new Date(now));
  return (
    <>
      <div className="board" tabIndex={0} role="region" aria-label="Papan armada">
        <div className="board-in">
          <div className="board-days">
            {Array.from({ length: days }, (_, i) => {
              const key = addDays(fromKey, i);
              return <div key={key} className={`day${key === today ? ' today' : ''}`} style={{ left: `${(i / days) * 100}%` }}>{shortDate(key)}{key === today && <span>Hari ini</span>}</div>;
            })}
          </div>
          {lanes.map((lane) => (
            <div className="lane" key={lane.id}>
              <div className="lane-name"><b>{lane.name}</b><span className="muted small">{lane.code}</span></div>
              <div className="lane-track">
                {lines.map((hour) => <i key={hour} className={hour % 24 ? 'soft' : ''} style={{ left: `${(hour / (days * 24)) * 100}%` }} />)}
                {lane.trips.map((trip) => <TripBar key={trip.schedule_id} trip={trip} from={from} to={to} />)}
                {draft?.fleet_id === lane.id && <GhostBar draft={draft} from={from} to={to} />}
              </div>
            </div>
          ))}
          {now >= from && now < to && <div className="now"><div style={{ left: `${((now - from) / (to - from)) * 100}%` }}><span>{formatTime(now)}</span></div></div>}
        </div>
      </div>
      <div className="legend"><span><i className="draft" />Draf, belum dijual</span><span><i className="pub" />Dijual, garis biru = kursi terisi</span><span><i className="done" />Sudah berangkat</span></div>
    </>
  );
}
