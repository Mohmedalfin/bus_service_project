import { useId, useState } from 'react';
import { Alert, Button, Skeleton, StateMessage, TextField, useAsync, useToast } from '@travel-booking/ui';
import { describeError } from '../api/errors.js';
import { getFleet, replaceLayout, updateFleet } from '../api/masters.js';
import { Coach } from '../components/Coach.jsx';
import { RowCounter } from '../components/RowCounter.jsx';
import { StatusDialog } from '../components/StatusDialog.jsx';
import { useDialog } from '../hooks/useDialog.js';
import { textError } from '../lib/checks.js';
import { maxRows, resize, sameSeats, seatsPerRow, toSeats, toSlots } from '../lib/seatLayout.js';
import { useSession } from '../session/SessionProvider.jsx';

const nameCheck = textError('Nama', 100);
const slotsOf = (fleet) => toSlots(fleet.seats, fleet.vehicle_type);

function FleetEditor({ initial, typeLabel, onChanged }) {
  const { token } = useSession();
  const notify = useToast();
  const titleId = useId();
  const [fleet, setFleet] = useState(initial); // terakhir diterima server
  const [name, setName] = useState(initial.name);
  const [slots, setSlots] = useState(() => slotsOf(initial));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const status = useDialog();

  const type = fleet.vehicle_type;
  const active = fleet.status === 'ACTIVE';
  const nameChanged = name.trim() !== fleet.name;
  const layoutChanged = !sameSeats(slots, slotsOf(fleet));
  const count = slots.filter((slot) => slot.on).length;
  const nameError = nameCheck(name);

  function discard() {
    setName(fleet.name);
    setSlots(slotsOf(fleet));
    setError(null);
  }

  // Nama dan denah adalah dua permintaan. Yang sudah diterima server langsung dicatat, jadi bila yang kedua gagal
  // hanya sisanya yang masih menunggu disimpan.
  async function save() {
    setSaving(true);
    setError(null);
    try {
      if (nameChanged) {
        const { data } = await updateFleet(fleet.id, { name: name.trim() }, token);
        setFleet(data);
        setName(data.name);
      }
      if (layoutChanged) {
        const { data } = await replaceLayout(fleet.id, toSeats(slots), token);
        setFleet(data);
        setSlots(slotsOf(data));
      }
      notify('Perubahan armada disimpan');
    } catch (cause) {
      setError(describeError(cause));
    } finally {
      setSaving(false);
      onChanged();
    }
  }

  async function changeStatus() {
    const { data } = await updateFleet(fleet.id, { status: active ? 'INACTIVE' : 'ACTIVE' }, token);
    setFleet(data);
    notify(active ? 'Armada dinonaktifkan' : 'Armada diaktifkan');
    onChanged();
  }

  return (
    <section className="panel" aria-labelledby={titleId}>
      <div className="panel-head">
        <h2 className="heading" id={titleId}>{fleet.name}</h2>
        <Button variant="plain" size="sm" className={active ? 'btn-danger-text' : ''} disabled={saving} onClick={() => status.show()}>{active ? 'Nonaktifkan' : 'Aktifkan'}</Button>
      </div>
      <div className="pad">
        <TextField id="fleet-name" label="Nama" maxLength={100} autoComplete="off" value={name} error={nameError} onChange={(event) => setName(event.target.value)} disabled={saving} />
        <dl className="facts"><div><dt>Kode</dt><dd>{fleet.fleet_code}</dd></div><div><dt>Jenis</dt><dd>{typeLabel(type)}</dd></div><div><dt>Status</dt><dd>{active ? 'Aktif' : 'Nonaktif'}</dd></div></dl>
        <div className="plan-head">
          <div><h3 className="heading">Denah kursi</h3><p className="muted small">Pilih kursi untuk menghapus atau mengembalikannya.</p></div>
          <RowCounter rows={slots.length / seatsPerRow(type)} max={maxRows(type)} onChange={(rows) => setSlots(resize(slots, rows, type))} />
        </div>
      </div>
      <Coach
        slots={slots} vehicleType={type}
        renderSeat={(slot, i) => (
          <button type="button" className={`seat-cell${slot.on ? '' : ' removed'}`} aria-pressed={slot.on} aria-label={`Kursi ${slot.label}`} disabled={saving} onClick={() => setSlots(slots.map((s, at) => (at === i ? { ...s, on: !s.on } : s)))}>{slot.label}</button>
        )}
      />
      <div className="pad save-row">
        <div>
          <b aria-live="polite">{count === 0 ? 'Denah harus punya minimal 1 kursi' : `${count} kursi`}</b>
          <p className="muted small">Jadwal yang sudah dibuat tetap memakai denah lama.</p>
        </div>
        <div className="save-actions">
          {(nameChanged || layoutChanged) && <Button variant="secondary" disabled={saving} onClick={discard}>Batalkan</Button>}
          <Button onClick={save} loading={saving} disabled={(!nameChanged && !layoutChanged) || Boolean(nameError) || count === 0}>{saving ? 'Menyimpan…' : 'Simpan Perubahan'}</Button>
        </div>
        {error && <Alert tone="bad" role="alert">{error}</Alert>}
      </div>
      <StatusDialog key={status.key} open={status.open} onClose={status.close} name={fleet.name} active={active} run={changeStatus}>
        {active ? 'Armada tidak dapat dipakai untuk jadwal baru, dan draf yang memakainya tidak dapat diterbitkan. Jadwal yang sudah terbit tetap berjalan.' : 'Armada dapat dipakai lagi untuk jadwal baru.'}
      </StatusDialog>
    </section>
  );
}

export function FleetDetail({ id, typeLabel, onChanged }) {
  const { token } = useSession();
  const { status, data, error, reload } = useAsync((signal) => getFleet(id, { token, signal }), [id]);
  if (status === 'error') {
    const missing = error.status === 404 || error.code === 'INVALID_ID';
    return (
      <section className="card">
        <StateMessage icon="alert" title={missing ? 'Armada tidak ditemukan' : 'Armada tidak dapat dimuat'} action={!missing && <Button onClick={reload}>Coba Lagi</Button>}>
          {missing ? 'Periksa alamatnya atau pilih armada dari daftar.' : describeError(error)}
        </StateMessage>
      </section>
    );
  }
  return data ? <FleetEditor initial={data.data} typeLabel={typeLabel} onChanged={onChanged} /> : <Skeleton rows={1} height={420} label="Memuat armada" />;
}
