import { startTransition, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Brand, ConfirmDialog, IconButton, initials } from '@travel-booking/ui';
import { useSession } from '../session/SessionProvider.jsx';

export function AccountBar() {
  const { user, logout } = useSession();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);
  // Keluar = menghapus token di perangkat (tidak ada API logout, PRD-06). Satu transition dengan perpindahan layarnya,
  // supaya layar terlindungi tidak sempat dirender tanpa sesi.
  const leave = () => startTransition(() => {
    navigate('/masuk', { replace: true });
    logout();
  });
  return (
    <header className="top">
      <Brand />
      <span className="avatar" role="img" aria-label={`Akun ${user.full_name}`}>{initials(user.full_name)}</span>
      <IconButton icon="logout" label="Keluar" onClick={() => setLeaving(true)} />
      <ConfirmDialog open={leaving} onClose={() => setLeaving(false)} onConfirm={leave} title="Keluar dari akun?" confirmLabel="Keluar">
        Anda perlu masuk lagi untuk melihat tugas.
      </ConfirmDialog>
    </header>
  );
}
