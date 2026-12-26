import { Link } from 'react-router-dom';
import { Brand, BusHero, Button, useIsWide } from '@travel-booking/ui';

// Layar 01 · Welcome. Tanpa data bisnis dan tanpa panggilan API.
export function WelcomePage() {
  const wide = useIsWide();
  return (
    <div className="welcome">
      {!wide && <div className="welcome-head"><Brand /></div>}
      <BusHero className="welcome-bus" />
      <section className="welcome-copy">
        <h1 className="title">Pilih Perjalanan <b>Terbaikmu!</b></h1>
        <p className="muted">Cari jadwal bus dan travel antarkota, pilih kursi sendiri, bayar, dan terima e-ticket langsung di ponsel.</p>
        <Button to="/cari" block iconEnd="chev">Mulai Sekarang</Button>
        <p className="muted welcome-login">Sudah punya akun? <Link to="/masuk">Masuk</Link></p>
      </section>
    </div>
  );
}
