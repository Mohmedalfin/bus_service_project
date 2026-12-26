import { useEffect, useRef } from 'react';
import { Outlet, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { clearDraft } from '../booking/draft.js';
import { TAB_PATHS } from '../config/nav.js';
import { ToastProvider, useIsWide } from '@travel-booking/ui';
import { PageTransition } from '../motion/PageTransition.jsx';
import { useMotion } from '../motion/MotionProvider.jsx';
import { NotificationProvider, useNotifications } from '../notifications/NotificationProvider.jsx';
import { BottomNav } from './BottomNav.jsx';
import { useSession } from '../session/SessionProvider.jsx';
import { SiteHeader } from './SiteHeader.jsx';
import { titleFor } from './routeMeta.js';

function Shell() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { expired } = useSession();
  const navigationType = useNavigationType();
  const { lenis } = useMotion();
  const { unread } = useNotifications();
  const wide = useIsWide();
  const mainRef = useRef(null);
  const first = useRef(true);

  // Aplikasi satu halaman: setiap pindah layar memperbarui judul, kembali ke atas, dan memindahkan fokus ke area utama
  // agar pembaca layar/keyboard tidak tertinggal di tautan sebelumnya. Muat awal tidak merebut fokus.
  useEffect(() => {
    document.title = titleFor(pathname);
    if (first.current) {
      first.current = false;
      return;
    }
    if (navigationType !== 'POP') { // tombol kembali browser memulihkan posisi gulirnya sendiri
      if (lenis) {
        lenis.scrollTo(0, { immediate: true, force: true });
      } else {
        window.scrollTo(0, 0);
      }
    }
    mainRef.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya path yang memicu
  }, [pathname]);

  // Sesi habis: langsung ke halaman masuk, juga dari layar yang boleh dibuka tamu. Draf dihapus seperti saat keluar
  // karena memuat nama penumpang. Hanya sekali per kejadian, jadi setelah itu pengguna tetap boleh menjelajah sebagai tamu.
  useEffect(() => {
    if (expired) {
      clearDraft();
      navigate('/masuk', { replace: true, state: { from: `${pathname}${search}` } });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya kejadian habisnya sesi yang memicu
  }, [expired]);

  const tab = TAB_PATHS.includes(pathname);
  // Navigasi berada di luar PageTransition: tidak dibongkar-pasang dan tidak ikut bergerak saat halaman berganti.
  return (
    <div className="app">
      {wide && <SiteHeader pathname={pathname} />}
      <main className={`app-main${tab && !wide ? ' has-nav' : ''}`} ref={mainRef} tabIndex={-1}>
        <PageTransition key={pathname}>
          <Outlet />
        </PageTransition>
      </main>
      {tab && !wide && <BottomNav pathname={pathname} unread={unread} />}
    </div>
  );
}

export function AppShell() {
  return <ToastProvider><NotificationProvider><Shell /></NotificationProvider></ToastProvider>;
}
