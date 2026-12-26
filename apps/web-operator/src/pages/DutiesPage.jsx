import { useEffect } from 'react';
import { Button, formatTime, IconButton, listAll, Skeleton, StateMessage, useAsync, useLiveRefresh, useNow, wibDateKey } from '@travel-booking/ui';
import { describeError } from '../api/errors.js';
import { listOwnSchedules } from '../api/schedules.js';
import { OpenDuty } from '../components/OpenDuty.jsx';
import { groupDuties, opensAt } from '../lib/duty.js';
import { useSession } from '../session/SessionProvider.jsx';

const todayFmt = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long' });

function Duties({ trips, now }) {
  const { open, days } = groupDuties(trips, now);
  return (
    <div className={open.length > 0 && days.length > 0 ? 'duty-grid split' : 'duty-grid'}>
      {open.length > 0 && <div className="stack">{open.map((trip) => <OpenDuty key={trip.schedule_id} trip={trip} now={now} />)}</div>}
      {days.length > 0 && (
        <div className="stack">
          {days.map((day) => (
            <section key={day.key} aria-label={day.label}>
              <h2>{day.label}</h2>
              <ul className="list">
                {day.items.map((trip) => (
                  <li className={`task ${trip.state}`} key={trip.schedule_id}>
                    <b>{formatTime(trip.departure_at)}</b>
                    <div>
                      <strong>{trip.origin_city} ke {trip.destination_city}</strong>
                      <span>{trip.boarding_point}, {trip.fleet_name}</span>
                      <span>{trip.state === 'done' ? 'Sudah berangkat' : `Check-in dibuka ${formatTime(opensAt(trip))}`}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

// O2 · Tugas saya (PUB-48), mulai dari awal hari ini.
export function DutiesPage() {
  const { token } = useSession();
  const now = useNow();
  const today = wibDateKey(new Date(now));
  const duties = useAsync((signal) => listAll(listOwnSchedules, { token, signal, from: `${today}T00:00:00+07:00` }), [token, today]);
  useLiveRefresh(duties.refresh);
  useEffect(() => { document.title = 'Tugas saya · Petugas NusaTrans'; }, []);

  const trips = duties.data;
  const again = <Button variant="secondary" icon="refresh" onClick={duties.reload}>Muat ulang</Button>;
  return (
    <main className="duties">
      <div className="duty-head">
        <h1 className="title">Tugas saya <b>{todayFmt.format(now)}</b></h1>
        {trips?.length > 0 && <IconButton icon="refresh" label="Muat ulang" busy={duties.status === 'loading'} className={duties.status === 'loading' ? 'spin' : ''} onClick={duties.reload} />}
      </div>
      {duties.status === 'error' && <StateMessage icon="alert" role="alert" title="Tugas belum dapat dimuat" action={again}>{describeError(duties.error)}</StateMessage>}
      {!trips && duties.status === 'loading' && <Skeleton rows={2} label="Memuat tugas" />}
      {trips?.length === 0 && <StateMessage icon="bus" title="Belum ada tugas" action={again}>Jadwal muncul di sini setelah admin menugaskan Anda.</StateMessage>}
      {trips?.length > 0 && <Duties trips={trips} now={now} />}
    </main>
  );
}
