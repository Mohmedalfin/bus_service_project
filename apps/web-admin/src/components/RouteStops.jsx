import { Icon, IconButton, TextField } from '@travel-booking/ui';

const STOPS = [
  { key: 'from', icon: 'dot', tone: 'route-start', fields: [['origin_city', 'Kota asal', 100], ['boarding_point', 'Titik naik', 200]] },
  { key: 'to', icon: 'pin', tone: 'route-end', fields: [['destination_city', 'Kota tujuan', 100], ['dropping_point', 'Titik turun', 200]] }
];

// Isian rute sebagai dua perhentian yang tersambung garis. Menukar arah memindahkan kota beserta titiknya.
export function RouteStops({ form }) {
  const { origin_city, destination_city, boarding_point, dropping_point } = form.fields;
  const swap = () => form.setValues({ origin_city: destination_city, destination_city: origin_city, boarding_point: dropping_point, dropping_point: boarding_point });
  return (
    <div className="stops">
      {STOPS.map(({ key, icon, tone, fields }) => (
        <div className="stop" key={key}>
          <div className="stop-rail">
            <Icon name={icon} className={tone} />
            {key === 'from' && <><i aria-hidden="true" /><IconButton icon="swap" label="Tukar asal dan tujuan" onClick={swap} disabled={form.pending} /><i aria-hidden="true" /></>}
          </div>
          <div className="stop-fields">
            {fields.map(([name, label, maxLength]) => <TextField key={name} id={`route-${name}`} label={label} maxLength={maxLength} autoComplete="off" {...form.bind(name)} />)}
          </div>
        </div>
      ))}
    </div>
  );
}
