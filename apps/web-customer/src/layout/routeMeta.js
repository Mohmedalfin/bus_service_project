import { matchPath } from 'react-router-dom';
import { SCREENS } from '../config/screens.js';

const APP_NAME = 'Travel & Bus Booking';
const EXTRA = [
  { path: '/daftar', title: 'Daftar' },
  { path: '/tiket', title: 'Tiket perjalanan' },
  { path: '/pesanan/:bookingId/tiket', title: 'E-ticket' },
  { path: '/profil', title: 'Profil' },
  { path: '/notifikasi', title: 'Notifikasi' },
  { path: '/pembayaran/selesai', title: 'Memeriksa pembayaran' }
];

// Judul dokumen per rute (WCAG 2.4.2). Rute tak dikenal memakai judul 404.
export function titleFor(pathname) {
  const hit = [...SCREENS, ...EXTRA].find((s) => matchPath({ path: s.path, end: true }, pathname));
  return `${hit ? hit.title : 'Halaman tidak ditemukan'} · ${APP_NAME}`;
}
