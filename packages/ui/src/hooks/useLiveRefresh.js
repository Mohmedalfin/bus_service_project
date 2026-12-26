import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

const EVERY_MS = 30000;

// Data yang bertambah dari luar aplikasi (pesanan, transaksi, penugasan): diperbarui tiap 30 detik selama layar terlihat, saat pengguna
// kembali ke jendela ini, dan saat menu yang sedang terbuka diklik lagi.
export function useLiveRefresh(refresh) {
  const { key, pathname, search } = useLocation();
  const address = `${pathname}${search}`;
  const last = useRef({ key, address });

  useEffect(() => {
    const again = last.current.key !== key && last.current.address === address;
    last.current = { key, address };
    if (again) {
      refresh();
    }
  }, [key, address, refresh]);

  useEffect(() => {
    const run = () => { if (document.visibilityState === 'visible') { refresh(); } };
    const timer = setInterval(run, EVERY_MS);
    window.addEventListener('focus', run);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', run);
    };
  }, [refresh]);
}
