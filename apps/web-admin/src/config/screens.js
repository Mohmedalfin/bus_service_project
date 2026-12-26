import { BRAND } from '@travel-booking/ui';

// Menu dan rute konsol (PRD-10 §3). `phase` = tahap PRD-10 §9 yang membangun layarnya; layar yang tahapnya belum
// dikerjakan menampilkan pemberitahuan, bukan data tiruan.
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
      { path: '/armada', label: 'Armada', icon: 'bus', phase: 'A01', about: 'Daftar kendaraan dan denah kursinya.' },
      { path: '/rute', label: 'Rute', icon: 'route', phase: 'A01', about: 'Kota asal dan tujuan beserta titik naik dan turun.' },
      { path: '/petugas', label: 'Petugas', icon: 'users', phase: 'A01', about: 'Akun petugas keberangkatan.' }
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
