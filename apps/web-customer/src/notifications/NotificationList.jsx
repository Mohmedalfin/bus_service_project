import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Skeleton, StateMessage } from '../components/ui/Feedback.jsx';
import { relativeTime } from '../lib/format.js';
import { useNotifications } from './NotificationProvider.jsx';

// Isi daftar yang dipakai bersama oleh popover (layar lebar) dan halaman /notifikasi.
export function NotificationList({ limit = Infinity, onNavigate }) {
  const { status, items, markRead, refresh } = useNotifications();
  if (status === 'loading' || status === 'idle') {
    return <Skeleton rows={3} height={76} label="Memuat notifikasi" className="notif-skeleton" />;
  }
  if (status === 'error') {
    return <StateMessage title="Notifikasi belum dapat dimuat" role="alert" action={<Button size="sm" variant="secondary" onClick={refresh}>Coba lagi</Button>}>Periksa koneksi Anda, lalu coba lagi.</StateMessage>;
  }
  if (items.length === 0) {
    return <StateMessage icon="bell" title="Belum ada notifikasi">Kabar pembayaran dan e-ticket Anda akan muncul di sini.</StateMessage>;
  }
  return (
    <ul className="notif-list">
      {items.slice(0, limit).map((n) => (
        <li key={n.id}>
          <Link to={n.to} className={`notif${n.read ? '' : ' unread'}`} onClick={() => { markRead(n.id); onNavigate?.(); }}>
            <Icon name={n.icon} className={`tone-${n.tone}`} />
            <span className="notif-body">
              <span className="notif-title">{n.title}{!n.read && <span className="sr-only"> (belum dibaca)</span>}</span>
              <span className="notif-subject">{n.subject}</span>
              <span className="muted">{n.text}</span>
              <span className="muted small">{relativeTime(n.at)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
