import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Badge, Icon, OptionBar, StateMessage, TextField, useMediaQuery, useToast } from '@travel-booking/ui';
import { createFleet, listFleets } from '../api/masters.js';
import { FormDialog } from '../components/FormDialog.jsx';
import { PagedList } from '../components/PagedList.jsx';
import { PageHead } from '../components/PageHead.jsx';
import { RowCounter } from '../components/RowCounter.jsx';
import { useDialog } from '../hooks/useDialog.js';
import { useForm } from '../hooks/useForm.js';
import { usePagedList } from '../hooks/usePagedList.js';
import { codeError, textError } from '../lib/checks.js';
import { maxRows, resize, seatsPerRow, toSeats } from '../lib/seatLayout.js';
import { useSession } from '../session/SessionProvider.jsx';
import { FleetDetail } from './FleetDetail.jsx';

const TYPES = { BUS: { label: 'Bus, 2 dan 2', rows: 8 }, TRAVEL: { label: 'Travel, 2 dan 1', rows: 3 } };

function FleetDialog({ open, onClose, onCreated }) {
  const { token } = useSession();
  const form = useForm({
    initial: { fleet_code: '', name: '', vehicle_type: 'BUS', rows: TYPES.BUS.rows },
    checks: { fleet_code: codeError, name: textError('Nama', 100) },
    codeFields: { CODE_CONFLICT: 'fleet_code' },
    onSubmit: async ({ fleet_code, name, vehicle_type, rows }) => {
      const seats = toSeats(resize([], rows, vehicle_type));
      const { data } = await createFleet({ fleet_code: fleet_code.trim().toUpperCase(), name: name.trim(), vehicle_type, capacity: seats.length, seats }, token);
      onClose();
      onCreated(data);
    }
  });
  const { vehicle_type: type, rows } = form.fields;
  const pickType = (key) => { form.setField('vehicle_type', key); form.setField('rows', TYPES[key].rows); };
  return (
    <FormDialog open={open} onClose={onClose} title="Tambah armada" form={form}>
      <TextField id="fleet-code" label="Kode, contoh BUS-005" maxLength={32} autoComplete="off" autoCapitalize="characters" {...form.bind('fleet_code')} />
      <TextField id="fleet-new-name" label="Nama" maxLength={100} autoComplete="off" {...form.bind('name')} />
      <OptionBar label="Jenis kendaraan" items={Object.entries(TYPES).map(([key, { label }]) => ({ key, label, active: type === key, onSelect: () => pickType(key) }))} />
      <div className="title-row"><b aria-live="polite">{rows * seatsPerRow(type)} kursi</b><RowCounter rows={rows} max={maxRows(type)} onChange={(n) => form.setField('rows', n)} /></div>
      <p className="muted small">Denah dapat disesuaikan setelah disimpan. Kode dan jenis tidak dapat diubah.</p>
    </FormDialog>
  );
}

// A7 · Armada (PUB-08 sampai 12). Layar lebar: daftar dan rincian berdampingan. Layar sempit: satu per satu.
export function FleetsPage() {
  const { id } = useParams();
  const { search } = useLocation();
  const navigate = useNavigate();
  const list = usePagedList(listFleets);
  const dialog = useDialog();
  const notify = useToast();
  const split = useMediaQuery('(min-width: 1000px)');
  const selected = id || (split ? list.items?.[0]?.id : undefined);

  return (
    <>
      {!split && id && <Link className="back" to={`/armada${search}`}><Icon name="back" className="sm" />Semua armada</Link>}
      <PageHead title="Armada" action="Tambah Armada" onAction={() => dialog.show()} />
      <div className={selected ? 'fleet-cols even' : undefined}>
        {(split || !id) && (
          <PagedList list={list} label="Daftar armada" empty={<StateMessage icon="bus" title="Belum ada armada">Tambahkan kendaraan pertama agar jadwal dapat dibuat.</StateMessage>}>
            {(items) => (
              <ul className="fleet-list">
                {items.map((fleet) => (
                  <li key={fleet.id}>
                    <Link className={`fleet-item${fleet.id === selected ? ' on' : ''}`} to={`/armada/${fleet.id}${search}`} aria-current={fleet.id === selected ? 'true' : undefined}>
                      <Icon name={fleet.vehicle_type === 'BUS' ? 'bus' : 'van'} />
                      <span className="fleet-text"><b>{fleet.name}</b><span className="muted small">{fleet.fleet_code}, {fleet.capacity} kursi</span></span>
                      {fleet.status === 'INACTIVE' && <Badge>Nonaktif</Badge>}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </PagedList>
        )}
        {selected && <FleetDetail key={selected} id={selected} typeLabel={(type) => TYPES[type].label} onChanged={list.reload} />}
      </div>
      <FleetDialog key={dialog.key} open={dialog.open} onClose={dialog.close} onCreated={(fleet) => { notify('Armada ditambahkan'); list.reload(); navigate(`/armada/${fleet.id}${search}`); }} />
    </>
  );
}
