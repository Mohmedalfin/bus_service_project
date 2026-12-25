// Sumber tunggal 10 layar mockup customer (docs/mockup/customer) dan endpoint PRD-05 yang dipakainya.
// `phase` = fase frontend (PRD-09 §7) yang mengimplementasikan layar tersebut.
export const SCREENS = Object.freeze([
  { id: '01', key: 'welcome', path: '/', title: 'Selamat datang', phase: 'F01', endpoints: [] },
  { id: '02', key: 'search', path: '/cari', title: 'Cari perjalanan', phase: 'F02', endpoints: [] },
  { id: '03', key: 'results', path: '/hasil', title: 'Hasil pencarian', phase: 'F02', endpoints: ['PUB-26 GET /trips'] },
  { id: '04', key: 'seats', path: '/trip/:scheduleId/kursi', title: 'Pilih kursi', phase: 'F02', endpoints: ['PUB-27 GET /trips/:schedule_id', 'PUB-28 GET /trips/:schedule_id/seats'] },
  { id: '05', key: 'passengers', path: '/pesan/penumpang', title: 'Data penumpang', phase: 'F03', endpoints: [] },
  { id: '06', key: 'pay', path: '/pesanan/:bookingId/bayar', title: 'Pembayaran', phase: 'F03–F04', endpoints: ['PUB-29 POST /bookings', 'PUB-30 GET /bookings/:id/status', 'PUB-31 POST /bookings/:id/cancel', 'PUB-32 POST /bookings/:id/payment', 'PUB-33 GET /bookings/:id/payment'] },
  { id: '07', key: 'confirmed', path: '/pesanan/:bookingId', title: 'Pesanan dikonfirmasi', phase: 'F04', endpoints: ['PUB-30 GET /bookings/:id/status', 'PUB-33 GET /bookings/:id/payment', 'PUB-39 GET /bookings/:id/tickets'] },
  { id: '08', key: 'ticket', path: '/tiket/:ticketId', title: 'E-ticket', phase: 'F05', endpoints: ['PUB-39 GET /bookings/:id/tickets', 'PUB-40 GET /tickets/:id'] },
  { id: '09', key: 'history', path: '/pesanan', title: 'Riwayat pesanan', phase: 'F05', endpoints: ['PUB-43 GET /bookings', 'PUB-44 GET /bookings/:id'] },
  { id: '10', key: 'login', path: '/masuk', title: 'Masuk', phase: 'F01', endpoints: ['PUB-01 POST /auth/register', 'PUB-02 POST /auth/login', 'PUB-03 GET /users/me'] }
]);

export const REGISTER_PATH = '/daftar';
