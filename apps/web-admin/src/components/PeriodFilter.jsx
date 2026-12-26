import { DateField, isDateKey, Select } from '@travel-booking/ui';
import { PERIODS } from '../lib/period.js';

const EARLIEST = '2020-01-01';
const ONE_DAY = 'tanggal';

export function PeriodFilter({ label, filter: { period, today, setPeriod } }) {
  const oneDay = isDateKey(period);
  return (
    <>
      <div className="pill"><Select label={label} value={oneDay ? ONE_DAY : period} options={[...PERIODS, { value: ONE_DAY, label: 'Pilih tanggal' }]} align="end" onChange={(value) => setPeriod(value === ONE_DAY ? (oneDay ? period : today) : value)} /></div>
      {oneDay && <div className="pill"><DateField label="Tanggal" value={period} min={EARLIEST} today={today} onChange={setPeriod} /></div>}
    </>
  );
}
