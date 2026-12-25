import { Link } from 'react-router-dom';
import { activeTab, NAV_ITEMS } from '../config/nav.js';
import { Icon } from '../components/Icon.jsx';

// Navbar ponsel (mockup): kolom selebar sama, sehingga posisi menu tidak berubah saat menu aktif berganti.
export function BottomNav({ pathname, unread }) {
  const active = activeTab(pathname);
  return (
    <nav className="bottom-nav" aria-label="Navigasi utama">
      {NAV_ITEMS.map((item, i) => (
        <Link key={item.to} to={item.to} className={i === active ? 'on' : ''} aria-current={i === active ? 'page' : undefined} aria-label={item.to === '/profil' && unread > 0 ? `${item.label}, ${unread} notifikasi belum dibaca` : item.label}>
          <Icon name={item.icon} />
          <span>{item.label}</span>
          {item.to === '/profil' && unread > 0 && i !== active && <i className="dot" aria-hidden="true" />}
        </Link>
      ))}
    </nav>
  );
}
