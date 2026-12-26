import { BRAND } from '@travel-booking/ui';

// Menu dan rute konsol (PRD-10 §3). `phase` hanya ada pada layar yang belum dibuat (tahap PRD-10 §9);
// layar itu menampilkan pemberitahuan, bukan data tiruan. `drawer`: rincian dibuka sebagai panel di atas daftarnya.
export const MENU = Object.freeze([
  {
    group: 'Operasional',
    items: [
      { path: '/', label: 'Ringkasan', icon: 'home', phase: 'A04', about: 'Keberangkatan hari ini, penjualan per periode, dan hal yang perlu ditangani.' },
      { path: '/jadwal', label: 'Jadwal', icon: 'cal' },
      { path: '/laporan', label: 'Laporan', icon: 'report', phase: 'A04', about: 'Laporan bulanan dan tahunan yang dapat disimpan sebagai PDF.' }
    ]
  },
  {
    group: 'Transaksi',
    items: [
      { path: '/pesanan', label: 'Pesanan', icon: 'ticket', drawer: true },
      { path: '/pembayaran', label: 'Pembayaran', icon: 'wallet', drawer: true }
    ]
  },
  {
    group: 'Data dasar',
    items: [
      { path: '/armada', label: 'Armada', icon: 'bus' },
      { path: '/rute', label: 'Rute', icon: 'route' },
      { path: '/petugas', label: 'Petugas', icon: 'users' }
    ]
  }
]);

export const SCREENS = Object.freeze(MENU.flatMap((section) => section.items));

// Menu aktif juga untuk layar turunan (mis. /jadwal/:id). Ringkasan hanya cocok persis.
export function isActive(path, pathname) {
  return pathname === path || (path !== '/' && pathname.startsWith(`${path}/`));
}

// Alamat rincian pada layar `drawer` tetap layar yang sama: posisi gulir dan fokusnya diatur panel, bukan dianggap pindah layar.
export const viewOf = (pathname) => SCREENS.find((s) => s.drawer && isActive(s.path, pathname))?.path || pathname;

export function titleFor(pathname) {
  const label = pathname === '/masuk' ? 'Masuk' : SCREENS.find((s) => isActive(s.path, pathname))?.label;
  return `${label || 'Halaman tidak ditemukan'} · Admin ${BRAND.lead}${BRAND.accent}`;
}
