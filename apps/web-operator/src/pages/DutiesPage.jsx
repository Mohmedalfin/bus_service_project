import { useEffect } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { formatTime, Icon, IconButton, StateMessage } from '@travel-booking/ui';
import { OpenDuty } from '../components/OpenDuty.jsx';
import { groupDuties, opensAt } from '../lib/duty.js';
import { useSession } from '../session/SessionProvider.jsx';

const todayFmt = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long' });

function Duties({ trips, now }) {
  const { token } = useSession();
  const { open, days } = groupDuties(trips, now);
  return (
    <div className={open.length > 0 && days.length > 0 ? 'duty-grid split' : 'duty-grid'}>
      {open.length > 0 && <div className="stack">{open.map((trip) => <OpenDuty key={trip.schedule_id} trip={trip} now={now} token={token} />)}</div>}
      {days.length > 0 && (
        <div className="stack">
          {days.map((day) => (
            <section key={day.key} aria-label={day.label}>
              <h2>{day.label}</h2>
              <ul className="list">
                {day.items.map((trip) => (
                  <li key={trip.schedule_id}>
                    <Link className={`task ${trip.state}`} to={`/jadwal/${trip.schedule_id}/${trip.state === 'done' ? 'penumpang' : 'pindai'}`}>
                      <b>{formatTime(trip.departure_at)}</b>
                      <div>
                        <strong>{trip.origin_city} ke {trip.destination_city}</strong>
                        <span>{trip.boarding_point}, {trip.fleet_name}</span>
                        <span>{trip.state === 'done' ? 'Sudah berangkat' : `Check-in dibuka ${formatTime(opensAt(trip))}`}</span>
                      </div>
                      <Icon name="chev" />
                    </Link>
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

// O2 · Tugas saya (PUB-48).
export function DutiesPage() {
  const { duties, now } = useOutletContext();
  useEffect(() => { document.title = 'Tugas saya · Petugas NusaTrans'; }, []);
  const loading = duties.status === 'loading';
  return (
    <main className="duties" id="isi" tabIndex={-1}>
      <div className="duty-head">
        <h1 className="title">Tugas saya <b>{todayFmt.format(now)}</b></h1>
        <IconButton icon="refresh" label="Muat ulang" busy={loading} className={loading ? 'spin' : ''} onClick={duties.reload} />
      </div>
      {duties.data.length === 0
        ? <StateMessage icon="bus" title="Belum ada tugas">Jadwal muncul di sini setelah admin menugaskan Anda.</StateMessage>
        : <Duties trips={duties.data} now={now} />}
    </main>
  );
}
