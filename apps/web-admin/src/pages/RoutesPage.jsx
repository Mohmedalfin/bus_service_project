import { Badge, Button, OptionBar, StateMessage, TextField, useToast } from '@travel-booking/ui';
import { createRoute, listRoutes, updateRoute } from '../api/masters.js';
import { FormDialog } from '../components/FormDialog.jsx';
import { PagedList } from '../components/PagedList.jsx';
import { PageHead } from '../components/PageHead.jsx';
import { useDialog } from '../hooks/useDialog.js';
import { useForm } from '../hooks/useForm.js';
import { usePagedList } from '../hooks/usePagedList.js';
import { codeError, textError } from '../lib/checks.js';
import { useSession } from '../session/SessionProvider.jsx';

const originError = textError('Kota asal', 100);
const cityError = textError('Kota tujuan', 100);
const CHECKS = {
  origin_city: originError,
  destination_city: (value, all) => cityError(value) || (value.trim().toLowerCase() === all.origin_city.trim().toLowerCase() ? 'Kota tujuan harus berbeda dari kota asal.' : null),
  boarding_point: textError('Titik naik', 200),
  dropping_point: textError('Titik turun', 200)
};
const TEXTS = Object.keys(CHECKS);

function RouteDialog({ open, onClose, route, onSaved }) {
  const { token } = useSession();
  const form = useForm({
    initial: route
      ? { ...Object.fromEntries(TEXTS.map((name) => [name, route[name]])), status: route.status }
      : { route_code: '', ...Object.fromEntries(TEXTS.map((name) => [name, ''])) },
    checks: route ? CHECKS : { route_code: codeError, ...CHECKS },
    codeFields: { CODE_CONFLICT: 'route_code' },
    onSubmit: async (fields) => {
      const values = Object.fromEntries(TEXTS.map((name) => [name, fields[name].trim()]));
      if (route) {
        await updateRoute(route.id, { ...values, status: fields.status }, token);
      } else {
        await createRoute({ route_code: fields.route_code.trim().toUpperCase(), ...values }, token);
      }
      onClose();
      onSaved(route ? 'Rute diperbarui' : 'Rute ditambahkan');
    }
  });
  const field = (name, label, maxLength) => <TextField id={`route-${name}`} label={label} maxLength={maxLength} autoComplete="off" {...form.bind(name)} />;
  return (
    <FormDialog open={open} onClose={onClose} title={route ? `Ubah rute ${route.route_code}` : 'Tambah rute'} form={form}>
      {!route && <TextField id="route-route_code" label="Kode, contoh BDG-JKT" maxLength={32} autoComplete="off" autoCapitalize="characters" hint="Kode tidak dapat diubah setelah disimpan." {...form.bind('route_code')} />}
      <div className="two">{field('origin_city', 'Kota asal', 100)}{field('destination_city', 'Kota tujuan', 100)}</div>
      {field('boarding_point', 'Titik naik', 200)}
      {field('dropping_point', 'Titik turun', 200)}
      {route && (
        <OptionBar label="Status rute" items={[['ACTIVE', 'Aktif'], ['INACTIVE', 'Nonaktif']].map(([key, label]) => ({ key, label, active: form.fields.status === key, onSelect: () => form.setField('status', key) }))} />
      )}
      <p className="muted small">{route ? 'Jadwal yang sudah dibuat tetap memakai data lama. Rute nonaktif tidak dapat dipakai untuk jadwal baru.' : 'Arah sebaliknya dibuat sebagai rute terpisah.'}</p>
    </FormDialog>
  );
}

// A8 · Rute (PUB-13, 14, 16).
export function RoutesPage() {
  const list = usePagedList(listRoutes);
  const dialog = useDialog();
  const notify = useToast();
  return (
    <>
      <PageHead title="Rute" action="Tambah Rute" onAction={() => dialog.show()} />
      <PagedList list={list} label="Daftar rute" empty={<StateMessage icon="route" title="Belum ada rute">Tambahkan rute pertama agar jadwal dapat dibuat.</StateMessage>}>
        {(items) => (
          <table className="rows">
            <thead><tr><th>Rute</th><th>Titik naik</th><th>Titik turun</th><th className="hide-m">Kode</th><th>Status</th><th><span className="sr-only">Aksi</span></th></tr></thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id} className={r.status === 'ACTIVE' ? undefined : 'off'}>
                  <td><span className="routeline">{r.origin_city}<span className="sr-only"> ke </span><i aria-hidden="true" />{r.destination_city}</span></td>
                  <td>{r.boarding_point}</td>
                  <td className="hide-s">{r.dropping_point}</td>
                  <td className="hide-s hide-m muted code">{r.route_code}</td>
                  <td className="st-cell"><Badge tone={r.status === 'ACTIVE' ? 'ok' : 'off'}>{r.status === 'ACTIVE' ? 'Aktif' : 'Nonaktif'}</Badge></td>
                  <td className="act"><Button variant="plain" size="sm" onClick={() => dialog.show(r)}>Ubah<span className="sr-only"> rute {r.route_code}</span></Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </PagedList>
      <RouteDialog key={dialog.key} open={dialog.open} route={dialog.item} onClose={dialog.close} onSaved={(message) => { notify(message); list.reload(); }} />
    </>
  );
}
