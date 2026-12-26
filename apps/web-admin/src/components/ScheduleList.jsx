import { Link } from 'react-router-dom';
import { Badge, formatRupiah, formatTime, StateMessage } from '@travel-booking/ui';
import { listSchedules } from '../api/schedules.js';
import { SCHEDULE_STATUS } from '../config/status.js';
import { usePagedList } from '../hooks/usePagedList.js';
import { dayStart, filled, nextDayMark, shortDateOf } from '../lib/schedule.js';
import { PagedList } from './PagedList.jsx';
import { RouteLine } from './RouteLine.jsx';

// Jadwal mulai tanggal tertentu, urut waktu berangkat (urutan dari PUB-18).
export function ScheduleList({ fromKey, status, version }) {
  const from = new Date(dayStart(fromKey)).toISOString();
  const list = usePagedList((options) => listSchedules({ ...options, from, status }), [from, status, version]);
  return (
    <PagedList list={list} label="Daftar jadwal" empty={<StateMessage icon="cal" title="Tidak ada jadwal">Ubah tanggal mulai atau status untuk melihat jadwal lain.</StateMessage>}>
      {(items) => (
        <table className="rows">
          <thead><tr><th>Berangkat</th><th>Rute</th><th>Armada</th><th>Terisi</th><th className="act">Harga</th><th>Status</th></tr></thead>
          <tbody>
            {items.map((s) => (
              <tr key={s.schedule_id} className="linked">
                <td><Link to={`/jadwal/${s.schedule_id}`}><b>{shortDateOf(s.departure_at)}, {formatTime(s.departure_at)}</b><small>tiba {formatTime(s.arrival_at)}{nextDayMark(s)}</small></Link></td>
                <td><RouteLine from={s.origin_city} to={s.destination_city} /></td>
                <td className="hide-s">{s.fleet_name}<small>{s.fleet_code}</small></td>
                <td className="hide-s">{filled(s)} / {s.capacity}</td>
                <td className="act"><b>{formatRupiah(s.unit_price)}</b></td>
                <td className="st-cell"><Badge tone={SCHEDULE_STATUS[s.status].tone}>{SCHEDULE_STATUS[s.status].label}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </PagedList>
  );
}
