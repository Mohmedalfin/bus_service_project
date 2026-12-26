import { Button, formatTime } from '@travel-booking/ui';
import { useManifest } from '../hooks/useManifest.js';

const minutesLeft = (trip, now) => Math.max(1, Math.ceil((Date.parse(trip.departure_at) - now) / 60000));

// Jadwal yang check-in-nya sedang dibuka. Jumlah penumpang tidak ditulis bila belum atau gagal dimuat.
export function OpenDuty({ trip, now, token }) {
  const { tally } = useManifest(trip.schedule_id, token);
  return (
    <article className="now" aria-label={`${trip.origin_city} ke ${trip.destination_city}, check-in dibuka`}>
      <div className="now-body">
        <div className="now-time"><b>{formatTime(trip.departure_at)}</b><p><span>{trip.fleet_name}</span>{tally && <span>{tally.total === 0 ? 'Belum ada penumpang' : `${tally.boarded} dari ${tally.total} naik`}</span>}</p></div>
        <div className="stops">
          <div><b>{trip.origin_city}</b><span>{trip.boarding_point}</span></div>
          <div><b>{trip.destination_city}</b><span>{trip.dropping_point}</span></div>
        </div>
      </div>
      <div className="now-foot"><p><b>Check-in dibuka</b><span>Tutup {minutesLeft(trip, now)} menit lagi</span></p><Button to={`/jadwal/${trip.schedule_id}/pindai`}>Mulai pindai</Button></div>
    </article>
  );
}
