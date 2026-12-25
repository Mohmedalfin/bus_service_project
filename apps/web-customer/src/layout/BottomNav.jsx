import { Link } from 'react-router-dom';
import { activeTab, NAV_ITEMS } from '../config/nav.js';
import { Icon } from '../components/Icon.jsx';

// Navbar ponsel (mockup): kolom selebar sama dan satu indikator yang bergeser, sehingga posisi ikon tidak pernah berubah.
export function BottomNav({ pathname, unread }) {
  const active = activeTab(pathname);
  return (
    <nav className="bottom-nav" aria-label="Navigasi utama">
      <div className="bottom-nav-track">
        <span className="bottom-nav-pill" style={{ transform: `translateX(${active * 100}%)` }} aria-hidden="true" />
        {NAV_ITEMS.map((item, i) => (
          <Link key={item.to} to={item.to} className={i === active ? 'on' : ''} aria-current={i === active ? 'page' : undefined} aria-label={item.to === '/profil' && unread > 0 ? `${item.label}, ${unread} notifikasi belum dibaca` : item.label}>
            <Icon name={item.icon} />
            <span>{item.label}</span>
            {item.to === '/profil' && unread > 0 && i !== active && <i className="dot" aria-hidden="true" />}
          </Link>
        ))}
      </div>
    </nav>
  );
}
