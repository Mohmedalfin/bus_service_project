import { useEffect, useState } from 'react';
import { formatTime, Icon } from '@travel-booking/ui';
import { useSession } from '../session/SessionProvider.jsx';

const WARN_MS = 2 * 60000;

// Sesi tidak dapat diperpanjang (PRD-10 AD-22), jadi admin diberi tahu lebih dulu supaya isian formulir sempat disimpan.
export function SessionNote() {
  const { expiresAt } = useSession();
  const [due, setDue] = useState(false);
  useEffect(() => {
    setDue(false);
    const timer = setTimeout(() => setDue(true), Math.max(0, expiresAt - WARN_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [expiresAt]);
  return (
    <div className="session-note" role="status">
      {due && <p><Icon name="clock" className="sm" />Sesi berakhir pukul {formatTime(expiresAt)} WIB. Simpan pekerjaan Anda, lalu masuk lagi.</p>}
    </div>
  );
}
