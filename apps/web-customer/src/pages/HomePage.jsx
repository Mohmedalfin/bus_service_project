import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BusHero } from '../components/BusHero.jsx';
import { Icon } from '../components/Icon.jsx';
import { Button, IconButton } from '../components/ui/Button.jsx';
import { CityField } from '../components/ui/CityField.jsx';
import { DateField } from '../components/ui/DateField.jsx';
import { OptionBar } from '../components/ui/OptionBar.jsx';
import { Select } from '../components/ui/Select.jsx';
import { addRecent, clearRecent, loadRecent } from '../booking/recentSearches.js';
import { MAX_SEATS, SUGGESTED_CITIES, VEHICLE_FILTERS } from '../config/search.js';
import { useIsWide } from '../hooks/useMediaQuery.js';
import { greeting, initials, wibDateKey } from '../lib/format.js';
import { useNotifications } from '../notifications/NotificationProvider.jsx';
import { useSession } from '../session/SessionProvider.jsx';

const PAX_OPTIONS = Array.from({ length: MAX_SEATS }, (_, i) => ({ value: i + 1, label: `${i + 1} orang` }));
const VEHICLE_ICON = { BUS: 'bus', TRAVEL: 'van' };

// Baris akun pada hero ponsel (mockup); di layar lebar perannya diambil navbar atas.
function HeroAccount() {
  const { status, user } = useSession();
  const { unread } = useNotifications();
  if (status !== 'authenticated') {
    return <div className="hero-account"><div><span>{greeting()}</span><Link to="/masuk">Masuk atau daftar</Link></div></div>;
  }
  return (
    <div className="hero-account">
      <Link to="/profil" className="avatar"><span aria-hidden="true">{initials(user.full_name)}</span><span className="sr-only">Buka profil</span></Link>
      <div><span>{greeting()}</span><b>{user.full_name}</b></div>
      <Link to="/notifikasi" className="icon-btn" aria-label={unread > 0 ? `Notifikasi, ${unread} belum dibaca` : 'Notifikasi'}>
        <Icon name="bell" />{unread > 0 && <span className="count" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
      </Link>
    </div>
  );
}

// Layar 02 · Beranda & cari jadwal (PUB-26 dipanggil di layar hasil). Tamu boleh mencari.
export function HomePage() {
  const navigate = useNavigate();
  const wide = useIsWide();
  const today = wibDateKey();
  const [form, setForm] = useState({ origin: '', destination: '', date: today, vehicle: '', pax: 1 });
  const [error, setError] = useState(null); // { field, message }
  const [recent, setRecent] = useState(loadRecent);

  const set = (name) => (value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    setError(null);
  };
  const swap = () => setForm((prev) => ({ ...prev, origin: prev.destination, destination: prev.origin }));

  function go(next) {
    const origin = next.origin.trim();
    const destination = next.destination.trim();
    if (!origin || !destination) {
      setError({ fields: [!origin && 'origin', !destination && 'destination'], message: 'Isi kota asal dan tujuan.' });
      return;
    }
    if (origin.toLowerCase() === destination.toLowerCase()) {
      setError({ fields: ['destination'], message: 'Kota asal dan tujuan harus berbeda.' });
      return;
    }
    addRecent({ origin, destination, pax: next.pax });
    const params = new URLSearchParams({ origin_city: origin, destination_city: destination, date: next.date, pax: String(next.pax) });
    if (next.vehicle) {
      params.set('vehicle_type', next.vehicle);
    }
    navigate(`/hasil?${params.toString()}`);
  }

  const invalid = (field) => Boolean(error?.fields.includes(field));
  return (
    <div className="home">
      <header className="hero">
        <div className="hero-in">
          {!wide && <HeroAccount />}
          <h1>Mau pergi ke <b>mana hari ini?</b></h1>
          <BusHero className="hero-bus" />
        </div>
      </header>

      <div className="home-body">
        <form className="search-card" aria-label="Cari jadwal" onSubmit={(e) => { e.preventDefault(); go(form); }} noValidate>
          <OptionBar label="Jenis kendaraan" className="search-type" items={VEHICLE_FILTERS.map((v) => ({ key: v.value || 'ALL', label: v.label, icon: VEHICLE_ICON[v.value], active: form.vehicle === v.value, onSelect: () => set('vehicle')(v.value) }))} />
          <div className="search-grid">
            <div className="search-cities">
              <CityField label="Asal" name="origin" icon="dot" iconClass="route-start" placeholder="Kota asal" cities={SUGGESTED_CITIES} value={form.origin} onChange={set('origin')} invalid={invalid('origin')} />
              <CityField label="Tujuan" name="destination" icon="pin" iconClass="route-end" placeholder="Kota tujuan" cities={SUGGESTED_CITIES} value={form.destination} onChange={set('destination')} invalid={invalid('destination')} />
              <IconButton icon="swap" label="Tukar asal dan tujuan" className="swap" tip="top" onClick={swap} />
            </div>
            <div className="search-when">
              <DateField label="Berangkat" value={form.date} min={today} today={today} onChange={set('date')} />
              <Select label="Penumpang" name="pax" icon="users" value={form.pax} options={PAX_OPTIONS} onChange={set('pax')} />
            </div>
            <Button type="submit" icon="search" className="search-submit">Cari Jadwal</Button>
          </div>
          {error && <p className="form-note tone-bad" role="alert"><Icon name="alert" className="sm" />{error.message}</p>}
        </form>

        {recent.length > 0 && (
          <section className="recent">
            <div className="title-row"><h2 className="heading">Pencarian terakhir</h2><Button variant="plain" size="sm" onClick={() => { clearRecent(); setRecent([]); }}>Hapus</Button></div>
            <ul>
              {recent.map((r) => (
                <li key={`${r.origin}-${r.destination}`}>
                  <button type="button" className="recent-item" onClick={() => go({ ...form, origin: r.origin, destination: r.destination, pax: r.pax })}>
                    <Icon name="hist" />
                    <span><span className="strong">{r.origin} → {r.destination}</span><span className="muted small">{r.pax} orang</span></span>
                    <Icon name="chev" className="sm" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className="assure"><Icon name="shield" /><span><b>Kursi dijamin setelah pembayaran.</b> Pembayaran diverifikasi sebelum tiket terbit.</span></p>
      </div>
    </div>
  );
}
