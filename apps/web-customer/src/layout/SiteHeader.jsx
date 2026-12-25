import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { activeTab, NAV_ITEMS } from '../config/nav.js';
import { Brand } from '../components/Brand.jsx';
import { Icon } from '../components/Icon.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Popover } from '../components/ui/Popover.jsx';
import { NotificationList } from '../notifications/NotificationList.jsx';
import { useNotifications } from '../notifications/NotificationProvider.jsx';
import { initials } from '../lib/format.js';
import { LogoutDialog } from '../session/LogoutDialog.jsx';
import { useSession } from '../session/SessionProvider.jsx';

// Tombol + panel yang menempel; menutup sendiri saat berpindah halaman.
function Disclosure({ pathname, button, buttonClass, label, panelClass, children }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  useEffect(() => setOpen(false), [pathname]);
  const close = (o) => {
    setOpen(false);
    if (o?.restoreFocus) {
      buttonRef.current?.focus();
    }
  };
  return (
    <div className="disclosure" ref={rootRef}>
      <button ref={buttonRef} type="button" className={buttonClass} aria-expanded={open} aria-label={label} onClick={() => setOpen((v) => !v)}>{button(open)}</button>
      <Popover open={open} onClose={close} anchorRef={rootRef} className={panelClass}>{children(close)}</Popover>
    </div>
  );
}

function Bell({ pathname }) {
  const { unread, markAllRead } = useNotifications();
  return (
    <Disclosure pathname={pathname} buttonClass="icon-btn" label={unread > 0 ? `Notifikasi, ${unread} belum dibaca` : 'Notifikasi'} panelClass="popover-notif align-end"
      button={() => <><Icon name="bell" />{unread > 0 && <span className="count" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}</>}>
      {(close) => (
        <>
          <div className="popover-head"><h2 className="heading">Notifikasi</h2>{unread > 0 && <Button variant="plain" size="sm" onClick={markAllRead}>Tandai semua dibaca</Button>}</div>
          <div className="popover-scroll"><NotificationList limit={6} onNavigate={close} /></div>
          <Link className="popover-foot" to="/notifikasi" onClick={() => close()}>Lihat semua notifikasi</Link>
        </>
      )}
    </Disclosure>
  );
}

function UserMenu({ pathname, user, onLogout }) {
  return (
    <Disclosure pathname={pathname} buttonClass="user-btn" panelClass="popover-menu align-end"
      button={(open) => <><span className="sr-only">Menu akun </span><span className="avatar" aria-hidden="true">{initials(user.full_name)}</span><span className="user-name">{user.full_name}</span><Icon name="down" className={`sm chevron${open ? ' up' : ''}`} /></>}>
      {(close) => (
        <>
          <div className="menu-id"><b>{user.full_name}</b><span className="muted small">{user.email}</span></div>
          <Link className="menu-item" to="/profil" onClick={() => close()}><Icon name="user" />Profil</Link>
          <Link className="menu-item" to="/pesanan" onClick={() => close()}><Icon name="hist" />Riwayat pesanan</Link>
          <button type="button" className="menu-item danger" onClick={() => { close(); onLogout(); }}><Icon name="logout" />Keluar</button>
        </>
      )}
    </Disclosure>
  );
}

// Navbar atas untuk tablet dan desktop. Dipasang sekali di AppShell, di luar transisi halaman.
export function SiteHeader({ pathname }) {
  const { status, user } = useSession();
  const [confirming, setConfirming] = useState(false);
  const active = activeTab(pathname);
  return (
    <header className="site-header">
      <div className="site-header-in">
        <Link to="/cari" className="brand-link"><Brand /></Link>
        <nav aria-label="Navigasi utama">
          {NAV_ITEMS.slice(0, 3).map((item, i) => <Link key={item.to} to={item.to} className={i === active ? 'on' : ''} aria-current={i === active ? 'page' : undefined}>{item.label}</Link>)}
        </nav>
        <div className="site-header-end">
          {status === 'authenticated' && <><Bell pathname={pathname} /><UserMenu pathname={pathname} user={user} onLogout={() => setConfirming(true)} /></>}
          {status === 'anonymous' && <><Button to="/masuk" variant="plain" size="sm">Masuk</Button><Button to="/daftar" size="sm">Daftar</Button></>}
        </div>
      </div>
      <LogoutDialog open={confirming} onClose={() => setConfirming(false)} />
    </header>
  );
}
