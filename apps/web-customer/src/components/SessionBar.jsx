import { Link } from 'react-router-dom';
import { useSession } from '../session/SessionProvider.jsx';

// Penanda sesi sederhana di kerangka; tombol keluar menghapus token lokal (tidak ada API logout, SEC-D01).
export function SessionBar() {
  const { status, user, logout } = useSession();
  if (status !== 'authenticated') {
    return (
      <div className="session-bar">
        <Link to="/masuk">Masuk</Link>
      </div>
    );
  }
  return (
    <div className="session-bar">
      <span>Halo, {user.full_name}</span>
      <button type="button" className="link-btn" onClick={logout}>Keluar</button>
    </div>
  );
}
