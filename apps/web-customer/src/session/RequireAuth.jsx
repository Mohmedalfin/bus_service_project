import { Navigate, useLocation } from 'react-router-dom';
import { Skeleton } from '../components/ui/Feedback.jsx';
import { useSession } from './SessionProvider.jsx';

// Pelindung rute untuk layar yang memerlukan login (dipakai mulai F03). Server tetap
// memverifikasi token dan kepemilikan; ini hanya pengalaman pengguna.
export function RequireAuth({ children }) {
  const { status } = useSession();
  const location = useLocation();
  if (status === 'loading') {
    return <div className="page page-narrow"><Skeleton rows={2} label="Memuat sesi" /></div>;
  }
  if (status !== 'authenticated') {
    return <Navigate to="/masuk" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  return children;
}
