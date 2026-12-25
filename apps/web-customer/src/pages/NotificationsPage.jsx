import { Button } from '../components/ui/Button.jsx';
import { NotificationList } from '../notifications/NotificationList.jsx';
import { useNotifications } from '../notifications/NotificationProvider.jsx';

export function NotificationsPage() {
  const { unread, items, markAllRead } = useNotifications();
  return (
    <div className="page page-narrow">
      <div className="page-title title-row">
        <h1 className="title"><b>Notifikasi</b></h1>
        {unread > 0 && <Button variant="plain" size="sm" onClick={markAllRead}>Tandai semua dibaca</Button>}
      </div>
      <NotificationList />
      {items.length > 0 && <p className="muted small page-note">Diringkas dari status 20 pesanan terbaru Anda. Tanda dibaca hanya tersimpan di perangkat ini.</p>}
    </div>
  );
}
