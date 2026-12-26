import { useState } from 'react';
import { Badge, Button, formatTime, OptionBar, Skeleton, StateMessage } from '@travel-booking/ui';
import { describeError } from '../api/errors.js';

const FILTERS = [['all', 'Semua', () => true], ['waiting', 'Belum naik', (p) => p.status !== 'USED'], ['boarded', 'Sudah naik', (p) => p.status === 'USED']];

// O4 · Penumpang bertiket pada jadwal ini (PUB-47).
export function Passengers({ manifest, tally, fresh }) {
  const [filter, setFilter] = useState('all');
  if (manifest.status === 'error') {
    return <StateMessage icon="alert" role="alert" title="Penumpang belum dapat dimuat" action={<Button variant="secondary" icon="refresh" onClick={manifest.reload}>Muat ulang</Button>}>{describeError(manifest.error)}</StateMessage>;
  }
  if (!manifest.data) {
    return <Skeleton rows={2} label="Memuat penumpang" />;
  }
  if (tally.total === 0) {
    return <StateMessage icon="users" title="Belum ada penumpang">Penumpang muncul di sini setelah tiketnya terbit.</StateMessage>;
  }
  const rows = manifest.data.filter(FILTERS.find(([key]) => key === filter)[2]);
  return (
    <>
      <div className="tally"><h2>{tally.boarded} dari {tally.total} naik</h2><span className="muted">{tally.total - tally.boarded} belum</span></div>
      <div className="seats" aria-hidden="true">
        {manifest.data.map((p) => <span key={p.ticket_number} className={`${p.status === 'USED' ? 'on' : ''} ${p.ticket_number === fresh ? 'new' : ''}`.trim()}>{p.seat_label}</span>)}
      </div>
      <OptionBar className="filter" label="Saring penumpang" items={FILTERS.map(([key, label]) => ({ key, label, active: key === filter, onSelect: () => setFilter(key) }))} />
      {rows.length === 0 ? <p className="list empty muted">{filter === 'waiting' ? 'Semua penumpang sudah naik.' : 'Belum ada yang naik.'}</p> : (
        <ul className="list">
          {rows.map((p) => (
            <li className="pax" key={p.ticket_number}>
              <b>{p.seat_label}</b><strong>{p.passenger_name}</strong>
              <Badge tone={p.status === 'USED' ? 'ok' : 'off'}>{p.status === 'USED' ? `Naik ${formatTime(p.checked_in_at)}` : 'Belum naik'}</Badge>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
