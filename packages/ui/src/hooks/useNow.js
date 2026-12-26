import { useEffect, useState } from 'react';

// Waktu sekarang, diperbarui tiap menit dan saat halaman terlihat lagi (pengatur waktu berhenti selama ponsel terkunci).
export function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 60000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return now;
}
