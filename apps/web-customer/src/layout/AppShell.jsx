import { useEffect, useRef } from 'react';
import { Outlet, useLocation, useNavigationType } from 'react-router-dom';
import { TAB_PATHS } from '../config/nav.js';
import { useIsWide } from '../hooks/useMediaQuery.js';
import { PageTransition } from '../motion/PageTransition.jsx';
import { useMotion } from '../motion/MotionProvider.jsx';
import { NotificationProvider, useNotifications } from '../notifications/NotificationProvider.jsx';
import { ToastProvider } from '../components/ui/Toast.jsx';
import { BottomNav } from './BottomNav.jsx';
import { SiteHeader } from './SiteHeader.jsx';
import { titleFor } from './routeMeta.js';

function Shell() {
  const { pathname } = useLocation();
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
