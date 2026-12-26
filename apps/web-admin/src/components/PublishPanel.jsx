import { Alert, Button, formatRupiah, Icon, Skeleton, useToast } from '@travel-booking/ui';
import { cancelSchedule, publishSchedule } from '../api/schedules.js';
import { useDialog } from '../hooks/useDialog.js';
import { useFleetTrips } from '../hooks/useFleetTrips.js';
import { useNow } from '../hooks/useNow.js';
import { BOOKING_CUTOFF_MS, findClash } from '../lib/schedule.js';
import { useSession } from '../session/SessionProvider.jsx';
import { ActionDialog } from './ActionDialog.jsx';

// Daftar periksa sebelum terbit. Membantu saja: server memeriksa ulang semuanya (AD-04).
export function PublishPanel({ schedule: s, masters, onChanged }) {
  const { token } = useSession();
  const notify = useToast();
  const now = useNow();
  const publish = useDialog();
  const cancel = useDialog();
  const trips = useFleetTrips(s.fleet_id, s.departure_at, s.arrival_at);
  const { fleet, route } = masters.data || {};
  const failed = masters.status === 'error' || trips.failed;
  const loaded = Boolean(fleet) && trips.ready;
  const checks = loaded ? [
    [fleet.status === 'ACTIVE', 'Armada aktif', 'Armada sudah nonaktif'],
    [route.status === 'ACTIVE', 'Rute aktif', 'Rute sudah nonaktif'],
    [s.available_seats === s.capacity, `${s.capacity} kursi lengkap`, 'Kursi jadwal tidak lengkap'],
    [!findClash(trips.trips, { ...s, id: s.schedule_id }), 'Tidak bentrok dengan jadwal lain', 'Bentrok dengan jadwal lain armada ini'],
    [Date.parse(s.departure_at) - now > BOOKING_CUTOFF_MS, 'Lebih dari 15 menit sebelum berangkat', 'Kurang dari 15 menit sebelum berangkat']
  ] : [];
  const ready = loaded && checks.every(([ok]) => ok);

  const act = (request, message) => async () => {
    const { data } = await request(s.schedule_id, token);
    onChanged(data);
    notify(message);
  };
  return (
    <section className="panel" aria-labelledby="publish-title">
      <div className="panel-head"><h2 className="heading" id="publish-title">{ready ? 'Siap diterbitkan' : 'Penerbitan'}</h2></div>
      <div className="pad">
        {failed && <Alert tone="wait">Syarat terbit tidak dapat diperiksa di sini. Server tetap memeriksanya saat diterbitkan.</Alert>}
        {!failed && !loaded && <Skeleton rows={1} height={120} label="Memeriksa syarat terbit" />}
        {!failed && loaded && <ul className="checks">{checks.map(([ok, good, bad]) => <li key={good} className={ok ? '' : 'bad'}><Icon name={ok ? 'check' : 'alert'} />{ok ? good : bad}</li>)}</ul>}
        <div className="panel-actions">
          <Button block disabled={!failed && !ready} onClick={() => publish.show()}>Terbitkan Jadwal</Button>
          <Button block variant="plain" className="btn-danger-text" onClick={() => cancel.show()}>Batalkan Draf</Button>
        </div>
      </div>
      <ActionDialog key={`p${publish.key}`} open={publish.open} onClose={publish.close} run={act(publishSchedule, 'Jadwal diterbitkan')} title="Terbitkan jadwal ini?" confirmLabel="Terbitkan" tone="primary">
        Pelanggan langsung dapat memesan. Setelah terbit, rute, armada, waktu, dan harga {formatRupiah(s.unit_price)} tidak dapat diubah, dan jadwal tidak dapat dibatalkan.
      </ActionDialog>
      <ActionDialog key={`c${cancel.key}`} open={cancel.open} onClose={cancel.close} run={act(cancelSchedule, 'Draf dibatalkan')} title="Batalkan draf ini?" confirmLabel="Batalkan Draf">
        Jadwal yang dibatalkan tidak dapat dibuka kembali.
      </ActionDialog>
    </section>
  );
}
