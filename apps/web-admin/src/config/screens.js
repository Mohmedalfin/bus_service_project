import { BRAND } from '@travel-booking/ui';

// Menu dan rute konsol (PRD-10 §3). `phase` hanya ada pada layar yang belum dibuat (tahap PRD-10 §9);
// layar itu menampilkan pemberitahuan, bukan data tiruan.
export const MENU = Object.freeze([
  {
    group: 'Operasional',
    items: [
      { path: '/', label: 'Ringkasan', icon: 'home', phase: 'A04', about: 'Keberangkatan hari ini, penjualan per periode, dan hal yang perlu ditangani.' },
      { path: '/jadwal', label: 'Jadwal', icon: 'cal', phase: 'A02', about: 'Papan armada, pembuatan jadwal, penerbitan, dan penugasan petugas.' },
      { path: '/laporan', label: 'Laporan', icon: 'report', phase: 'A04', about: 'Laporan bulanan dan tahunan yang dapat disimpan sebagai PDF.' }
    ]
  },
  {
    group: 'Transaksi',
    items: [
      { path: '/pesanan', label: 'Pesanan', icon: 'ticket', phase: 'A03', about: 'Daftar dan rincian pesanan pelanggan.' },
      { path: '/pembayaran', label: 'Pembayaran', icon: 'wallet', phase: 'A03', about: 'Transaksi dan kasus pembayaran.' }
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

export function titleFor(pathname) {
  const label = pathname === '/masuk' ? 'Masuk' : SCREENS.find((s) => isActive(s.path, pathname))?.label;
  return `${label || 'Halaman tidak ditemukan'} · Admin ${BRAND.lead}${BRAND.accent}`;
}
