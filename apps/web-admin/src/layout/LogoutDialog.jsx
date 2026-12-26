import { startTransition } from 'react';
import { useNavigate } from 'react-router-dom';
import { ConfirmDialog } from '@travel-booking/ui';
import { useSession } from '../session/SessionProvider.jsx';

// Keluar = menghapus token di perangkat (tidak ada API logout, PRD-06 SEC-D01).
export function LogoutDialog({ open, onClose }) {
  const { logout } = useSession();
  const navigate = useNavigate();
  function confirm() {
    onClose();
    // Router memperbarui lokasi di dalam transition; logout ikut transition yang sama. Bila tidak, halaman terlindungi
    // sempat dirender tanpa sesi dan alamatnya terbawa sebagai tujuan kembali admin berikutnya.
    startTransition(() => {
      navigate('/masuk', { replace: true });
      logout();
    });
  }
  return (
    <ConfirmDialog open={open} onClose={onClose} onConfirm={confirm} title="Keluar dari akun?" confirmLabel="Keluar">
      Anda perlu masuk lagi untuk membuka konsol admin.
    </ConfirmDialog>
  );
}
