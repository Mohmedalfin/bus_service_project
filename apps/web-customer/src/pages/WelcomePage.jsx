import { Link, useNavigate } from 'react-router-dom';
import { Brand } from '../components/Brand.jsx';
import { BusHero } from '../components/BusHero.jsx';
import { Icon } from '../components/Icon.jsx';

// Layar 01 · Welcome. Tanpa data bisnis dan tanpa panggilan API.
export function WelcomePage() {
  const navigate = useNavigate();
  return (
    <div className="welcome">
      <div className="blob" style={{ width: 300, height: 300, right: -80, top: 60 }} />
      <div className="blob" style={{ width: 200, height: 200, left: -60, top: 300 }} />
      <header className="row welcome-head">
        <Brand />
        <Link className="pill" to="/cari">Lewati</Link>
      </header>
      <BusHero className="welcome-bus" />
      <section className="welcome-copy">
        <h1 className="h-title welcome-title">Pilih Perjalanan<b>Terbaikmu!</b></h1>
        <p className="muted">Cari jadwal bus dan travel antarkota, pilih kursi sendiri, bayar, dan terima e-ticket langsung di ponsel.</p>
        <button type="button" className="btn slider" onClick={() => navigate('/cari')}>
          <span className="knob"><Icon name="chev" /></span>
          <span className="txt">Mulai Sekarang</span>
        </button>
        <p className="muted welcome-login">Sudah punya akun? <Link to="/masuk">Masuk</Link></p>
      </section>
    </div>
  );
}
