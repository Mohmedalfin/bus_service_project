import { formatTime } from '@travel-booking/ui';

const minutesLeft = (trip, now) => Math.max(1, Math.ceil((Date.parse(trip.departure_at) - now) / 60000));

// Jadwal yang check-in-nya sedang dibuka.
export function OpenDuty({ trip, now }) {
  return (
    <article className="now" aria-label={`${trip.origin_city} ke ${trip.destination_city}, check-in dibuka`}>
      <div className="now-body">
        <div className="now-time"><b>{formatTime(trip.departure_at)}</b><span>{trip.fleet_name}</span></div>
        <div className="stops">
          <div><b>{trip.origin_city}</b><span>{trip.boarding_point}</span></div>
          <div><b>{trip.destination_city}</b><span>{trip.dropping_point}</span></div>
        </div>
      </div>
      <p className="now-foot"><b>Check-in dibuka</b><span>Tutup {minutesLeft(trip, now)} menit lagi</span></p>
    </article>
  );
}
