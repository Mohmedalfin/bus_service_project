import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BusHero } from '../components/BusHero.jsx';
import { FloatingNav } from '../components/FloatingNav.jsx';
import { Icon } from '../components/Icon.jsx';
import { addRecent, clearRecent, loadRecent } from '../booking/recentSearches.js';
import { MAX_SEATS, SUGGESTED_CITIES, VEHICLE_FILTERS } from '../config/search.js';
import { formatDateLong, greeting, initials, wibDateKey } from '../lib/format.js';
import { useSession } from '../session/SessionProvider.jsx';

// Layar 02 · Beranda & cari jadwal (PUB-26 dipanggil di layar hasil). Tamu boleh mencari.
export function HomePage() {
  const navigate = useNavigate();
  const { status, user } = useSession();
  const today = wibDateKey();
  const [form, setForm] = useState({ origin: '', destination: '', date: today, vehicle: '', pax: 1 });
  const [error, setError] = useState(null);
  const [recent, setRecent] = useState(loadRecent);

  const set = (name) => (event) => {
    setForm((prev) => ({ ...prev, [name]: event.target.value }));
    setError(null);
  };

  function swap() {
    setForm((prev) => ({ ...prev, origin: prev.destination, destination: prev.origin }));
  }

  function go(next) {
    const origin = next.origin.trim();
    const destination = next.destination.trim();
    if (!origin || !destination) {
      setError('Isi kota asal dan tujuan.');
      return;
    }
    if (origin.toLowerCase() === destination.toLowerCase()) {
      setError('Kota asal dan tujuan harus berbeda.');
      return;
    }
    if (!next.date || next.date < today) {
      setError('Pilih tanggal keberangkatan hari ini atau setelahnya.');
      return;
    }
    addRecent({ origin, destination, pax: Number(next.pax) });
    setRecent(loadRecent());
    const params = new URLSearchParams({ origin_city: origin, destination_city: destination, date: next.date, pax: String(next.pax) });
    if (next.vehicle) {
      params.set('vehicle_type', next.vehicle);
    }
    navigate(`/hasil?${params.toString()}`);
  }

  const authed = status === 'authenticated';
  return (
    <div className="home">
      <header className="hero">
        <div className="blob" style={{ width: 240, height: 240, right: -70, top: -40 }} />
        <div className="row hero-top">
          <div className="row" style={{ gap: 12 }}>
            <div className="avatar" aria-hidden="true">{authed ? initials(user.full_name) : <Icon name="user" />}</div>
            <div>
              <div className="label hero-label">{greeting()}</div>
              <div className="value" style={{ fontSize: 16 }}>{authed ? user.full_name : <Link to="/masuk" className="hero-link">Masuk atau daftar</Link>}</div>
            </div>
          </div>
        </div>
        <h1 className="hero-title">Mau pergi ke <b>mana hari ini?</b></h1>
        <BusHero className="hero-bus" />
      </header>

      <div className="home-body">
        <form className="card search-card" onSubmit={(e) => { e.preventDefault(); go(form); }} noValidate>
          <div className="seg seg-buttons" role="group" aria-label="Jenis kendaraan">
            {VEHICLE_FILTERS.map((v) => (
              <button type="button" key={v.value} className={form.vehicle === v.value ? 'on' : ''} aria-pressed={form.vehicle === v.value} onClick={() => setForm((p) => ({ ...p, vehicle: v.value }))}>
                {v.value === 'BUS' && <Icon name="bus" className="sm" />}
                {v.value === 'TRAVEL' && <Icon name="van" className="sm" />}
                {v.label}
              </button>
            ))}
          </div>
          <div className="route-box">
            <span className="dot" />
            <label className="route-row">
              <span className="label">Asal</span>
              <input className="value route-input" name="origin" list="city-options" autoComplete="off" placeholder="Kota asal" value={form.origin} onChange={set('origin')} maxLength={100} />
            </label>
            <div className="divider route-divider" />
            <Icon name="pin" className="sm pinicon" />
            <label className="route-row">
              <span className="label">Tujuan</span>
              <input className="value route-input" name="destination" list="city-options" autoComplete="off" placeholder="Kota tujuan" value={form.destination} onChange={set('destination')} maxLength={100} />
            </label>
            <button type="button" className="swap" aria-label="Tukar asal dan tujuan" onClick={swap}><Icon name="swap" /></button>
          </div>
          <datalist id="city-options">{SUGGESTED_CITIES.map((c) => <option key={c} value={c} />)}</datalist>
          <div className="two">
            <label className="field">
              <Icon name="cal" />
              <span className="field-body">
                <span className="label">Berangkat</span>
                <input className="value" type="date" name="date" min={today} value={form.date} onChange={set('date')} aria-label={`Tanggal berangkat, ${form.date ? formatDateLong(form.date) : ''}`} />
              </span>
            </label>
            <label className="field">
              <Icon name="users" />
              <span className="field-body">
                <span className="label">Penumpang</span>
                <select className="value" name="pax" value={form.pax} onChange={set('pax')}>
                  {Array.from({ length: MAX_SEATS }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} orang</option>)}
                </select>
              </span>
            </label>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" className="btn"><Icon name="search" />Cari Jadwal</button>
        </form>

        {recent.length > 0 && (
          <>
            <div className="sec-title"><b>Pencarian terakhir</b><button type="button" className="link-btn" onClick={() => { clearRecent(); setRecent([]); }}>Hapus</button></div>
            <ul className="recent">
              {recent.map((r) => (
                <li key={`${r.origin}-${r.destination}`}>
                  <button type="button" className="r" onClick={() => go({ ...form, origin: r.origin, destination: r.destination, pax: r.pax })}>
                    <span className="value" style={{ fontSize: 13.5 }}>{r.origin} → {r.destination}</span>
                    <span className="label">{r.pax} orang</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        <div className="card assure">
          <span className="icon-btn assure-icon"><Icon name="shield" /></span>
          <div>
            <div className="value" style={{ fontSize: 13.5 }}>Kursi dijamin setelah pembayaran</div>
            <div className="label">Pembayaran diverifikasi sebelum tiket terbit.</div>
          </div>
        </div>
      </div>
      <FloatingNav />
    </div>
  );
}
