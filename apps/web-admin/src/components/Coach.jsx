import { Icon, SEATS_PER_SIDE } from '@travel-booking/ui';
import { seatsPerRow } from '../lib/seatLayout.js';

// Denah rebah, depan kendaraan di kiri. Urutan DOM tetap A, B, C, D per baris; posisinya diatur lewat grid.
export function Coach({ slots, vehicleType, renderSeat }) {
  const perRow = seatsPerRow(vehicleType);
  const [left] = SEATS_PER_SIDE[vehicleType];
  const rows = slots.length / perRow;
  const lineOf = (i) => perRow + 1 - i - (i >= left ? 1 : 0);
  return (
    <div className="coach-scroll" tabIndex={0} role="region" aria-label="Denah kursi, bagian depan di kiri">
      <div className="coach">
        <Icon name="wheel" />
        {slots.map((slot, i) => {
          const at = { gridColumn: Math.floor(i / perRow) + 1, gridRow: lineOf(i % perRow) };
          return <div key={i} style={at}>{renderSeat(slot, i)}</div>;
        })}
        {Array.from({ length: rows }, (_, r) => <span key={r} className="coach-row" aria-hidden="true" style={{ gridColumn: r + 1, gridRow: perRow + 1 - left }}>{r + 1}</span>)}
      </div>
    </div>
  );
}
