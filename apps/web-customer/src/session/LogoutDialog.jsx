import { startTransition } from 'react';
import { useNavigate } from 'react-router-dom';
import { clearDraft } from '../booking/draft.js';
import { ConfirmDialog } from '../components/ui/Dialog.jsx';
import { useToast } from '../components/ui/Toast.jsx';
import { useSession } from './SessionProvider.jsx';

// Keluar = menghapus token di perangkat (tidak ada API logout, PRD-06 SEC-D01). Draf pesanan ikut dihapus karena
// niat pemesanan yang tersimpan memuat nama penumpang dan kontak.
export function LogoutDialog({ open, onClose }) {
  const { logout } = useSession();
  const navigate = useNavigate();
  const notify = useToast();
  function confirm() {
    onClose();
    clearDraft();
    // Router memperbarui lokasi di dalam transition; logout harus ikut transition yang sama. Bila tidak, halaman
    // terlindungi sempat dirender tanpa sesi dan mengalihkan ke /masuk.
    startTransition(() => {
      navigate('/cari', { replace: true });
      logout();
    });
    notify('Anda sudah keluar.');
  }
  return (
    <ConfirmDialog open={open} onClose={onClose} onConfirm={confirm} title="Keluar dari akun?" confirmLabel="Keluar">
      Anda perlu masuk lagi untuk melihat pesanan dan e-ticket. Pesanan Anda tetap tersimpan.
    </ConfirmDialog>
  );
}
