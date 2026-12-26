import { useEffect, useRef } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Button, listAll, Skeleton, StateMessage, ToastProvider, useAsync, useLiveRefresh, useNow, wibDateKey } from '@travel-booking/ui';
import { describeError } from '../api/errors.js';
import { listOwnSchedules } from '../api/schedules.js';
import { useSession } from '../session/SessionProvider.jsx';
import { AccountBar } from './AccountBar.jsx';

// Tugas dimuat sekali di sini (PUB-48, mulai awal hari ini WIB) dan dipakai semua layar, jadi penugasan yang dicabut
// juga menutup layar jadwal yang sedang terbuka.
function Shell() {
  const { token } = useSession();
  const { pathname } = useLocation();
  const now = useNow();
  const today = wibDateKey(new Date(now));
  const duties = useAsync((signal) => listAll(listOwnSchedules, { token, signal, from: `${today}T00:00:00+07:00` }), [token, today]);
  useLiveRefresh(duties.refresh);

  // Pindah layar: kembali ke atas dan fokus ke isi. Muat awal dan berpindah bagian jadwal tidak merebut fokus.
  const screen = pathname.split('/').slice(0, 3).join('/');
  const previous = useRef(screen);
  useEffect(() => {
    if (previous.current !== screen) {
      previous.current = screen;
      window.scrollTo(0, 0);
      document.getElementById('isi')?.focus({ preventScroll: true });
    }
  }, [screen]);

  // Kepala halaman tetap terpasang saat tugas selesai dimuat, supaya dialog Keluar yang terbuka tidak hilang.
  return (
    <>
      {(!duties.data || pathname === '/') && <AccountBar />}
      {duties.data ? <Outlet context={{ duties, now }} /> : (
        <main className="duties" id="isi" tabIndex={-1}>
          {duties.status === 'error'
            ? <StateMessage icon="alert" role="alert" title="Tugas belum dapat dimuat" headingLevel="h1" action={<Button variant="secondary" icon="refresh" onClick={duties.reload}>Muat ulang</Button>}>{describeError(duties.error)}</StateMessage>
            : <Skeleton rows={2} label="Memuat tugas" />}
        </main>
      )}
    </>
  );
}

// Semua layar petugas berada di dalam rangka ini, jadi tidak ada rute yang dapat dibuka tanpa sesi petugas.
export function OperatorShell() {
  const { status } = useSession();
  if (status === 'loading') {
    return <main className="duties lone"><Skeleton label="Memuat sesi" /></main>;
  }
  return status === 'authenticated' ? <ToastProvider><Shell /></ToastProvider> : <Navigate to="/masuk" replace />;
}
