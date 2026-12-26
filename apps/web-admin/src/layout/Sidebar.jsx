import { Link } from 'react-router-dom';
import { Icon, IconButton, initials } from '@travel-booking/ui';
import { isActive, MENU } from '../config/screens.js';
import { useSession } from '../session/SessionProvider.jsx';

// Isi sidebar: menu dan akun. Dipakai panel tetap (tablet/desktop) dan laci (ponsel). data-tip menampilkan nama menu
// saat sidebar menyempit menjadi rel ikon.
export function SidebarContent({ pathname, openCases, onNavigate, onLogout }) {
  const { user } = useSession();
  return (
    <>
      <nav aria-label="Navigasi utama">
        {MENU.map(({ group, items }) => (
          <div key={group} role="group" aria-label={group}>
            <p className="side-group" aria-hidden="true">{group}</p>
            {items.map(({ path, label, icon }) => {
              const active = isActive(path, pathname);
              return (
                <Link key={path} to={path} className={`side-link${active ? ' on' : ''}`} aria-current={active ? 'page' : undefined} data-tip={label} data-tip-pos="side" onClick={onNavigate}>
                  <Icon name={icon} /><span className="side-text">{label}</span>
                  {path === '/pembayaran' && openCases && <><span className="sr-only">{`, ${openCases} kasus terbuka`}</span><span className="count-pill" aria-hidden="true">{openCases}</span></>}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="side-user">
        <span className="avatar" aria-hidden="true">{initials(user.full_name)}</span>
        <div className="side-user-text"><b>{user.full_name}</b><span className="muted small" title={user.email}>{user.email}</span></div>
        <IconButton icon="logout" label="Keluar" tip="top" onClick={onLogout} />
      </div>
    </>
  );
}
