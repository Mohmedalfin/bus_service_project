import { startTransition, useState } from 'react';
import { Navigate, Outlet, useNavigate } from 'react-router-dom';
import { Brand, ConfirmDialog, IconButton, initials, Skeleton } from '@travel-booking/ui';
import { useSession } from '../session/SessionProvider.jsx';

// Semua layar petugas berada di dalam rangka ini, jadi tidak ada rute yang dapat dibuka tanpa sesi petugas.
export function OperatorShell() {
  const { status, user, logout } = useSession();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);

  if (status === 'loading') {
    return <main className="duties"><Skeleton label="Memuat sesi" /></main>;
  }
  if (status !== 'authenticated') {
    return <Navigate to="/masuk" replace />;
  }
  // Keluar = menghapus token di perangkat (tidak ada API logout, PRD-06). Satu transition dengan perpindahan layarnya,
  // supaya layar terlindungi tidak sempat dirender tanpa sesi.
  const leave = () => startTransition(() => {
    navigate('/masuk', { replace: true });
    logout();
  });
  return (
    <>
      <header className="top">
        <Brand />
        <span className="avatar" role="img" aria-label={`Akun ${user.full_name}`}>{initials(user.full_name)}</span>
        <IconButton icon="logout" label="Keluar" onClick={() => setLeaving(true)} />
      </header>
      <Outlet />
      <ConfirmDialog open={leaving} onClose={() => setLeaving(false)} onConfirm={leave} title="Keluar dari akun?" confirmLabel="Keluar">
        Anda perlu masuk lagi untuk melihat tugas.
      </ConfirmDialog>
    </>
  );
}
