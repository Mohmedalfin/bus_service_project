import { useEffect, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { Button, formatTime, Icon, IconButton, OptionBar, StateMessage, useMediaQuery, useToast } from '@travel-booking/ui';
import { Passengers } from '../components/Passengers.jsx';
import { ScanPanel } from '../components/ScanPanel.jsx';
import { ScanResult } from '../components/ScanResult.jsx';
import { useManifest } from '../hooks/useManifest.js';
import { useScan } from '../hooks/useScan.js';
import { dutyState, opensAt } from '../lib/duty.js';
import { useSession } from '../session/SessionProvider.jsx';

// Di luar jam check-in: kamera tidak menyala (PRD-11 OP-05).
function Shut({ trip, state, tally, passengersTo }) {
  const soon = state === 'soon';
  return (
    <section className="shut" aria-label="Pindai tiket">
      <p className="muted">{soon ? 'Check-in dibuka pukul' : 'Check-in ditutup pukul'}</p>
      <b>{formatTime(soon ? opensAt(trip) : trip.departure_at)}</b>
      <p>{soon ? 'Satu jam sebelum berangkat. Pemindaian baru bisa dipakai mulai jam itu.' : tally?.total ? `${tally.boarded} dari ${tally.total} penumpang naik.` : 'Jadwal ini sudah berangkat.'}</p>
      {passengersTo && <Button variant="secondary" to={passengersTo} replace>Lihat penumpang</Button>}
    </section>
  );
}

function Schedule({ trip, now, view }) {
  const { token } = useSession();
  const notify = useToast();
  const wide = useMediaQuery('(min-width: 760px)');
  const manifest = useManifest(trip.schedule_id, token);
  const [fresh, setFresh] = useState(null);
  const scan = useScan({
    scheduleId: trip.schedule_id,
    token,
    onUsed: manifest.refresh,
    onBoarded: (ticket) => {
      setFresh(ticket.ticket_number);
      notify(`${ticket.seat_label} ${ticket.passenger_name} sudah naik`);
      manifest.refresh();
    }
  });
  const at = (part) => `/jadwal/${trip.schedule_id}/${part}`;
  const state = dutyState(trip, now);
  const passengersTo = wide ? null : at('penumpang');
  const result = scan.result && <ScanResult scan={scan} trip={trip} passengersTo={passengersTo} />;

  return (
    <main className="trip" id="isi" tabIndex={-1}>
      <header className="top">
        <Link className="icon-btn" to="/" aria-label="Kembali ke Tugas saya"><Icon name="back" /></Link>
        <h1 className="where"><b>{trip.origin_city} ke {trip.destination_city}</b><span>{formatTime(trip.departure_at)}, {trip.fleet_name}</span></h1>
        <IconButton icon="refresh" label="Muat ulang" className={manifest.status === 'loading' ? 'spin' : ''} busy={manifest.status === 'loading'} onClick={manifest.reload} />
      </header>
      {!wide && <OptionBar className="switch" label="Bagian jadwal" items={[['pindai', 'Pindai'], ['penumpang', 'Penumpang']].map(([key, label]) => ({ key, label, to: at(key), replace: true, active: key === view, current: 'page' }))} />}
      <div className="pane">
        {(wide || view === 'pindai') && (state === 'open'
          ? <ScanPanel scan={scan} tally={manifest.tally}>{result}</ScanPanel>
          : result // jawaban yang belum pasti tetap dapat diselesaikan setelah jam check-in habis
            ? <section className="cam" aria-label="Pindai tiket">{result}</section>
            : <Shut trip={trip} state={state} tally={manifest.tally} passengersTo={passengersTo} />)}
        {(wide || view === 'penumpang') && <section className="pax-pane" aria-label="Penumpang"><Passengers manifest={manifest} tally={manifest.tally} fresh={fresh} /></section>}
      </div>
    </main>
  );
}

// O3 dan O4 · satu jadwal: Pindai dan Penumpang.
export function SchedulePage({ view }) {
  const { id } = useParams();
  const { duties, now } = useOutletContext();
  const trip = duties.data?.find((item) => item.schedule_id === id);
  useEffect(() => { document.title = `${view === 'penumpang' ? 'Penumpang' : 'Pindai tiket'} · Petugas NusaTrans`; }, [view]);
  if (!trip) {
    return (
      <main className="duties lone" id="isi" tabIndex={-1}>
        <StateMessage icon="lock" title="Jadwal tidak ada dalam tugas Anda" headingLevel="h1" action={<Button to="/">Ke Tugas saya</Button>}>Penugasannya mungkin sudah diubah. Hubungi admin bila ini keliru.</StateMessage>
      </main>
    );
  }
  return <Schedule key={id} trip={trip} now={now} view={view} />;
}
