import { useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { PageTransition } from '../motion/PageTransition.jsx';
import { titleFor } from './routeMeta.js';

// Aplikasi satu halaman: setiap pindah layar memperbarui judul dokumen dan memindahkan fokus ke area utama
// agar pembaca layar/keyboard tidak tertinggal di tautan layar sebelumnya. Muat awal tidak merebut fokus.
export function AppShell() {
  const { pathname } = useLocation();
  const mainRef = useRef(null);
  const first = useRef(true);

  useEffect(() => {
    document.title = titleFor(pathname);
    if (first.current) {
      first.current = false;
      return;
    }
    mainRef.current?.focus({ preventScroll: true });
  }, [pathname]);

  return (
    <main className="app-shell" ref={mainRef} tabIndex={-1}>
      <PageTransition key={pathname}>
        <Outlet />
      </PageTransition>
    </main>
  );
}
