import { useEffect, useRef } from 'react';
import { Alert, Button, DateField, formatTime, Icon, IconButton, Select, Skeleton, StateMessage, TextField, useAsync, wibDateKey } from '@travel-booking/ui';
import { describeError } from '../api/errors.js';
import { listFleets, listRoutes } from '../api/masters.js';
import { listAll } from '../api/resource.js';
import { getSchedule, saveSchedule } from '../api/schedules.js';
import { useFleetTrips } from '../hooks/useFleetTrips.js';
import { useForm } from '../hooks/useForm.js';
import { findClash, lastCity, shiftLocal, shortDateOf, timeOptions, toIso, toLocal } from '../lib/schedule.js';
import { useSession } from '../session/SessionProvider.jsx';
import { FormField } from './FormField.jsx';

const MAX_PRICE_DIGITS = 9;
const digits = (value) => value.replace(/\D/g, '').replace(/^0+/, '').slice(0, MAX_PRICE_DIGITS);
const grouped = (value) => (value ? Number(value).toLocaleString('id-ID') : '');

const CHECKS = {
  fleet_id: (value) => (value ? null : 'Pilih armada.'),
  route_id: (value) => (value ? null : 'Pilih rute.'),
  unit_price: (value) => (value ? null : 'Isi harga per kursi.')
};

function DateTime({ id, label, value, min, today, error, onChange }) {
  const [date, time] = value.split('T');
  return (
    <FormField id={id} error={error}>
      <div className="when">
        <DateField label={label} value={date} min={min} today={today} invalid={Boolean(error)} onChange={(next) => onChange(`${next}T${time}`)} />
        <Select label={`Jam ${label.toLowerCase()}`} value={time} options={timeOptions(time)} invalid={Boolean(error)} describedBy={error && `${id}-msg`} onChange={(next) => onChange(`${date}T${next}`)} />
      </div>
    </FormField>
  );
}

// Hasil pemeriksaan bantu. Hanya bentrok dan urutan waktu yang menahan penyimpanan; lokasi armada sekadar saran.
function FleetNote({ problem, clash, fleet, city, origin }) {
  if (problem || clash) {
    return <Alert tone="bad" role="alert">{problem || `Bentrok dengan jadwal ${shortDateOf(clash.departure_at)} ${formatTime(clash.departure_at)} sampai ${shortDateOf(clash.arrival_at)} ${formatTime(clash.arrival_at)}. Pilih armada atau jam lain.`}</Alert>;
  }
  if (fleet.failed) {
    return <Alert tone="wait">Jadwal armada tidak dapat dimuat, jadi bentrok belum diperiksa. Server tetap memeriksanya saat disimpan.</Alert>;
  }
  if (!fleet.ready) {
    return <p className="hint muted" role="status"><Icon name="clock" className="sm" />Memeriksa jadwal armada…</p>;
  }
  if (city && origin && city !== origin) {
    return <Alert tone="wait" role="status">Armada ini terakhir tiba di {city}, sedangkan jadwal berangkat dari {origin}.</Alert>;
  }
  return <p className="hint muted" role="status"><Icon name="check" className="sm tone-ok" />Armada kosong pada jam ini{city && origin ? ` dan sudah berada di ${city}` : ''}.</p>;
}

function Fields({ schedule, fleets, routes, startKey, now, onDraft, onSaved, onRejected }) {
  const { token } = useSession();
  const form = useForm({
    initial: schedule
      ? {
        // Armada atau rute yang sudah nonaktif tidak dapat dipakai lagi, jadi harus dipilih ulang.
        fleet_id: fleets.some((f) => f.id === schedule.fleet_id) ? schedule.fleet_id : '',
        route_id: routes.some((r) => r.id === schedule.route_id) ? schedule.route_id : '',
        departure_at: toLocal(schedule.departure_at), arrival_at: toLocal(schedule.arrival_at), unit_price: String(schedule.unit_price)
      }
      : { fleet_id: '', route_id: '', departure_at: `${startKey}T08:00`, arrival_at: `${startKey}T14:00`, unit_price: '' },
    checks: CHECKS,
    onSubmit: async (values) => {
      try {
        const { data } = await saveSchedule(schedule?.schedule_id, { fleet_id: values.fleet_id, route_id: values.route_id, departure_at: toIso(values.departure_at), arrival_at: toIso(values.arrival_at), unit_price: Number(values.unit_price) }, token);
        onSaved(data);
      } catch (error) {
        fleet.reload(); // jadwal lain mungkin baru dibuat; bentroknya langsung terlihat
        onRejected();
        throw error;
      }
    }
  });
  const { fleet_id, route_id, departure_at, arrival_at } = form.fields;
  const trip = { id: schedule?.schedule_id, fleet_id, departure_at: toIso(departure_at), arrival_at: toIso(arrival_at) };
  const fleet = useFleetTrips(fleet_id, trip.departure_at, trip.arrival_at);
  const late = trip.arrival_at <= trip.departure_at;
  const problem = late ? 'Waktu tiba harus setelah waktu berangkat.' : Date.parse(trip.departure_at) <= now ? 'Waktu berangkat sudah lewat.' : null;
  const clash = late ? null : findClash(fleet.trips, trip);
  const origin = routes.find((r) => r.id === route_id)?.origin_city;
  const today = wibDateKey(new Date(now));

  const hasClash = Boolean(clash);
  useEffect(() => { onDraft({ id: trip.id, fleet_id, departure_at: trip.departure_at, arrival_at: trip.arrival_at, clash: hasClash }); }, [onDraft, trip.id, fleet_id, trip.departure_at, trip.arrival_at, hasClash]);

  const change = (name) => (value) => form.bind(name).onChange({ target: { value } });
  function setDeparture(next) {
    change('departure_at')(next);
    change('arrival_at')(shiftLocal(arrival_at, departure_at, next));
  }
  const select = (name, label, options) => {
    const { error, value } = form.bind(name);
    return (
      <FormField id={`sch-${name}`} error={error}>
        <Select name={name} label={label} value={value} options={[{ value: '', label: `Pilih ${label.toLowerCase()}` }, ...options]} invalid={Boolean(error)} describedBy={error && `sch-${name}-msg`} onChange={change(name)} />
      </FormField>
    );
  };
  const price = form.bind('unit_price');

  return (
    <form className="form" {...form.formProps}>
      {select('fleet_id', 'Armada', fleets.map((f) => ({ value: f.id, label: `${f.name} (${f.fleet_code}), ${f.capacity} kursi` })))}
      {select('route_id', 'Rute', routes.map((r) => ({ value: r.id, label: `${r.origin_city} ke ${r.destination_city} (${r.boarding_point})` })))}
      <DateTime id="sch-departure" label="Berangkat" value={departure_at} min={today} today={today} error={form.bind('departure_at').error} onChange={setDeparture} />
      <DateTime id="sch-arrival" label="Tiba" value={arrival_at} min={departure_at.slice(0, 10)} today={today} error={form.bind('arrival_at').error} onChange={change('arrival_at')} />
      <TextField id="sch-price" label="Harga per kursi (Rp)" inputMode="numeric" autoComplete="off" {...price} value={grouped(price.value)} onChange={(event) => change('unit_price')(digits(event.target.value))} />
      {(problem || fleet_id) && <FleetNote problem={problem} clash={clash} fleet={fleet} city={lastCity(fleet.trips, trip)} origin={origin} />}
      {form.formError && !clash && <Alert tone="bad" role="alert">{form.formError}</Alert>}
      <div>
        <Button type="submit" block loading={form.pending} disabled={Boolean(problem || clash)}>{form.pending ? 'Menyimpan…' : 'Simpan sebagai Draf'}</Button>
        <p className="muted small side-note">Draf belum terlihat oleh pelanggan sampai diterbitkan.</p>
      </div>
    </form>
  );
}

/**
 * Panel buat atau ubah draf. id: jadwal yang diubah, atau null untuk jadwal baru.
 * onDraft menerima isian terakhir untuk pratinjau di papan dan harus stabil (useCallback).
 */
export function ScheduleForm({ id, startKey, now, onDraft, onSaved, onClose }) {
  const { token } = useSession();
  const headingRef = useRef(null);
  const { status, data, error, reload } = useAsync(async (signal) => {
    const [fleets, routes, current] = await Promise.all([listAll(listFleets, { token, signal }), listAll(listRoutes, { token, signal }), id ? getSchedule(id, { token, signal }) : null]);
    const active = (item) => item.status === 'ACTIVE';
    return { fleets: fleets.filter(active), routes: routes.filter(active), schedule: current?.data };
  }, [id]);

  // Tombol simpan nonaktif selama mengirim dan saat bentrok, jadi fokusnya hilang; dikembalikan ke judul panel.
  const focusHeading = () => headingRef.current?.focus();
  useEffect(focusHeading, []);

  let body = <Skeleton rows={1} height={320} label="Memuat isian jadwal" />;
  if (status === 'error') {
    body = <StateMessage icon="alert" headingLevel="h3" title="Isian tidak dapat dimuat" action={<Button onClick={reload}>Coba Lagi</Button>}>{describeError(error)}</StateMessage>;
  } else if (data?.schedule && data.schedule.status !== 'DRAFT') {
    body = <StateMessage icon="lock" headingLevel="h3" title="Bukan draf lagi">Jadwal yang sudah diterbitkan atau dibatalkan tidak dapat diubah.</StateMessage>;
  } else if (data && (data.fleets.length === 0 || data.routes.length === 0)) {
    const missing = data.fleets.length === 0 ? { name: 'armada', to: '/armada' } : { name: 'rute', to: '/rute' };
    body = <StateMessage icon="info" headingLevel="h3" title={`Belum ada ${missing.name} aktif`} action={<Button to={missing.to}>{`Buka ${missing.name === 'rute' ? 'Rute' : 'Armada'}`}</Button>}>Jadwal memerlukan armada dan rute yang aktif.</StateMessage>;
  } else if (data) {
    body = <Fields schedule={data.schedule} fleets={data.fleets} routes={data.routes} startKey={startKey} now={now} onDraft={onDraft} onSaved={onSaved} onRejected={focusHeading} />;
  }
  return (
    <section className="panel side-form" aria-labelledby="sch-form-title" onKeyDown={(event) => { if (event.key === 'Escape') { onClose(); } }}>
      <div className="title-row">
        <h2 className="heading" id="sch-form-title" tabIndex={-1} ref={headingRef}>{id ? 'Ubah draf' : 'Jadwal baru'}</h2>
        <IconButton icon="close" label="Tutup" onClick={onClose} />
      </div>
      {body}
    </section>
  );
}
