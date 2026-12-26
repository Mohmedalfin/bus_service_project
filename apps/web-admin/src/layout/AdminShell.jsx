import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigationType } from 'react-router-dom';
import { Brand, BRAND, Dialog, Icon, initials, Skeleton, ToastProvider, useIsWide } from '@travel-booking/ui';
import { titleFor, viewOf } from '../config/screens.js';
import { useOpenCases } from '../hooks/useOpenCases.js';
import { useSession } from '../session/SessionProvider.jsx';
import { LogoutDialog } from './LogoutDialog.jsx';
import { SessionNote } from './SessionNote.jsx';
import { SidebarContent } from './Sidebar.jsx';

const CASE_VIEWS = ['/', '/pembayaran'];

function Shell() {
  const { user } = useSession();
  const { pathname } = useLocation();
  const view = viewOf(pathname);
  const cases = useOpenCases(CASE_VIEWS.includes(view) ? view : ''); // diperiksa lagi saat masuk dan keluar dari layar yang menampilkannya
  const navigationType = useNavigationType();
  const wide = useIsWide();
  const [menuOpen, setMenuOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const mainRef = useRef(null);
  const first = useRef(true);

  // Setiap pindah layar: judul baru, kembali ke atas, fokus ke isi. Muat awal tidak merebut fokus.
  useEffect(() => {
    document.title = titleFor(pathname);
    if (first.current) {
      first.current = false;
      return;
    }
    setMenuOpen(false);
    if (navigationType !== 'POP') { // tombol kembali browser memulihkan posisi gulirnya sendiri
      window.scrollTo(0, 0);
    }
    if (!document.querySelector('.scrim[data-state="open"]')) { // tautan langsung ke rincian: fokus sudah di panelnya
      mainRef.current?.focus({ preventScroll: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya perpindahan layar yang memicu
  }, [view]);

  useEffect(() => {
    if (wide) {
      setMenuOpen(false);
    }
  }, [wide]);

  function askLogout() {
    setMenuOpen(false);
    setLeaving(true);
  }

  return (
    <div className="shell">
      <a className="skip-link" href="#isi" onClick={(event) => { event.preventDefault(); mainRef.current.focus(); }}>Langsung ke isi</a>
      {wide ? (
        <aside className="side">
          <Link className="side-brand" to="/">
            <Brand /><b className="brand brand-short" aria-hidden="true">{BRAND.lead[0]}<span>{BRAND.accent[0]}</span></b>
          </Link>
          <SidebarContent pathname={pathname} openCases={cases.label} onLogout={askLogout} />
        </aside>
      ) : (
        <header className="topbar">
          <button type="button" className="icon-btn" aria-label="Buka menu" aria-haspopup="dialog" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Icon name="menu" /></button>
          <Brand />
          <span className="avatar" aria-hidden="true">{initials(user.full_name)}</span>
        </header>
      )}
      <main id="isi" className="app-main main" ref={mainRef} tabIndex={-1}><Outlet context={{ cases }} /></main>
      {!wide && (
        <Dialog open={menuOpen} onClose={() => setMenuOpen(false)} title={<><Brand /><span className="sr-only">, menu</span></>} className="dialog-menu">
          <SidebarContent pathname={pathname} openCases={cases.label} onNavigate={() => setMenuOpen(false)} onLogout={askLogout} />
        </Dialog>
      )}
      <SessionNote />
      <LogoutDialog open={leaving} onClose={() => setLeaving(false)} />
    </div>
  );
}

// Semua layar konsol berada di dalam rangka ini, jadi tidak ada rute yang dapat dibuka tanpa sesi admin.
export function AdminShell() {
  const { status } = useSession();
  const location = useLocation();
  if (status === 'loading') {
    return <main className="page-center"><Skeleton rows={1} label="Memuat sesi" /></main>;
  }
  if (status !== 'authenticated') {
    return <Navigate to="/masuk" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  return <ToastProvider><Shell /></ToastProvider>;
}
