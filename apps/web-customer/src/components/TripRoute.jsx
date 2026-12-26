import { dayDifference, durationLabel, formatTime } from '@travel-booking/ui';

// Garis rute: jam dan kota berangkat, durasi, jam dan kota tiba. Satu bentuk untuk hasil pencarian dan ringkasan pesanan.
export function TripRoute({ departureAt, arrivalAt, origin, destination, boarding, dropping }) {
  const nextDays = dayDifference(departureAt, arrivalAt);
  return (
    <div className="trip-route">
      <div className="trip-end">
        <span className="trip-time">{formatTime(departureAt)}</span>
        <span className="strong">{origin}</span>
        {boarding && <span className="muted small">{boarding}</span>}
      </div>
      <div className="trip-line"><span className="muted small">{durationLabel(departureAt, arrivalAt)}</span><i aria-hidden="true" /></div>
      <div className="trip-end is-last">
        <span className="trip-time"><span>{formatTime(arrivalAt)}</span>{nextDays > 0 && <small>+{nextDays} hari</small>}</span>
        <span className="strong">{destination}</span>
        {dropping && <span className="muted small">{dropping}</span>}
      </div>
    </div>
  );
}
