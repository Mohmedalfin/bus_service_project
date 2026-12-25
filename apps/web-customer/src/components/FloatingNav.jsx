import { NavLink, useNavigate } from 'react-router-dom';
import { useSession } from '../session/SessionProvider.jsx';
import { Icon } from './Icon.jsx';

// Navigasi mengambang (mockup). Tab "Tiket" dan "Profil" belum punya layar di mockup sehingga tidak ditampilkan (D-F06).
export function FloatingNav() {
  const { status, logout } = useSession();
  const navigate = useNavigate();
  const authed = status === 'authenticated';
  return (
    <nav className="fnav" aria-label="Navigasi utama">
      <NavLink to="/cari" className={({ isActive }) => (isActive ? 'on' : '')}><Icon name="home" /><span>Beranda</span></NavLink>
      <NavLink to="/pesanan" className={({ isActive }) => (isActive ? 'on' : '')}><Icon name="hist" /><span>Riwayat</span></NavLink>
      {authed
        ? <button type="button" onClick={logout}><Icon name="user" /><span>Keluar</span></button>
        : <button type="button" onClick={() => navigate('/masuk')}><Icon name="user" /><span>Masuk</span></button>}
    </nav>
  );
}
