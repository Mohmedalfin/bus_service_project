import { Link } from 'react-router-dom';
import { useIsWide } from '../hooks/useMediaQuery.js';
import { addDays, dayParts, formatDateLong } from '../lib/format.js';

// Tanggal di sekitar tanggal terpilih; tidak pernah menawarkan tanggal yang sudah lewat.
export function DateStrip({ value, today, hrefFor }) {
  const days = useIsWide() ? 7 : 5;
  const ideal = addDays(value, -Math.floor(days / 2));
  const start = ideal < today ? today : ideal;
  return (
    <nav className="dates" aria-label="Pilih tanggal">
      {Array.from({ length: days }, (_, i) => addDays(start, i)).map((key) => {
        const { weekday, day } = dayParts(key);
        return (
          <Link key={key} to={hrefFor(key)} replace className={key === value ? 'on' : ''} aria-current={key === value ? 'date' : undefined}>
            <span>{weekday}</span>{' '}<b>{day}</b><span className="sr-only"> {formatDateLong(key).split(' ').slice(2).join(' ')}</span>
          </Link>
        );
      })}
    </nav>
  );
}
