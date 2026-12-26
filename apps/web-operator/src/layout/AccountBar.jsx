import { startTransition, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Brand, ConfirmDialog, Disclosure, Icon, initials } from '@travel-booking/ui';
import { useSession } from '../session/SessionProvider.jsx';

export function AccountBar() {
  const { user, logout } = useSession();
  const navigate = useNavigate();
  const { pathname } = useLocation();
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
      <Disclosure pathname={pathname} buttonClass="user-btn" panelClass="popover-menu align-end"
        button={(open) => <><span className="sr-only">Menu akun </span><span className="avatar" aria-hidden="true">{initials(user.full_name)}</span><span className="user-name">{user.full_name}</span><Icon name="down" className={`sm chevron${open ? ' up' : ''}`} /></>}>
        {(close) => (
          <>
            <div className="menu-id"><b>{user.full_name}</b><span className="muted small">{user.email}</span><span className="muted small">Petugas</span></div>
            <button type="button" className="menu-item danger" onClick={() => { close({ restoreFocus: true }); setLeaving(true); }}><Icon name="logout" />Keluar</button>
          </>
        )}
      </Disclosure>
      <ConfirmDialog open={leaving} onClose={() => setLeaving(false)} onConfirm={leave} title="Keluar dari akun?" confirmLabel="Keluar">
        Anda perlu masuk lagi untuk melihat tugas.
      </ConfirmDialog>
    </header>
  );
}
