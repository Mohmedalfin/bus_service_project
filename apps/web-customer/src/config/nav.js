// Tujuan utama aplikasi (urutan mockup).
export const NAV_ITEMS = Object.freeze([
  { to: '/cari', label: 'Beranda', icon: 'home' },
  { to: '/tiket', label: 'Tiket', icon: 'ticket' },
  { to: '/pesanan', label: 'Riwayat', icon: 'hist' },
  { to: '/profil', label: 'Profil', icon: 'user' }
]);

// Navbar bawah hanya di layar puncak; layar alur pemesanan memakai bilah aksi di posisi yang sama.
export const TAB_PATHS = Object.freeze([...NAV_ITEMS.map((i) => i.to), '/notifikasi']);

// Tab aktif untuk suatu path (juga untuk layar turunan pada navbar atas); -1 bila tidak ada.
export function activeTab(pathname) {
  if (['/cari', '/hasil', '/trip', '/pesan/'].some((p) => pathname.startsWith(p))) {
    return 0;
  }
  if (pathname === '/notifikasi') {
    return 3;
  }
  return NAV_ITEMS.findIndex((i) => pathname === i.to || pathname.startsWith(`${i.to}/`));
}
