import { Link } from 'react-router-dom';
import { SessionBar } from '../components/SessionBar.jsx';
import { SCREENS } from '../config/screens.js';

// Kerangka F00: menunjukkan layar mana, fase implementasinya, dan endpoint yang akan dipakai.
// Bukan layar final dan tidak memanggil API.
export function PlaceholderPage({ screen }) {
  return (
    <div className="page">
      <SessionBar />
      <p className="label">Layar {screen.id} · direncanakan {screen.phase}</p>
      <h1 className="page-title">{screen.title}</h1>
      <section className="page-card">
        <span className="label">Belum diimplementasikan</span>
        {screen.endpoints.length > 0 ? (
          <>
            <p className="muted">Endpoint yang akan dipakai (PRD-05):</p>
            <ul className="endpoint-list">
              {screen.endpoints.map((e) => <li key={e}>{e}</li>)}
            </ul>
          </>
        ) : (
          <p className="muted">Layar ini tidak memanggil API sendiri.</p>
        )}
      </section>
      {screen.key === 'welcome' && (
        <nav aria-label="Daftar layar" className="page-card">
          <span className="label">Kerangka rute</span>
          <ul className="nav-list">
            {SCREENS.filter((s) => !s.path.includes(':') && s.key !== 'welcome').map((s) => (
              <li key={s.id}><Link to={s.path}>{s.id} · {s.title}</Link></li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
