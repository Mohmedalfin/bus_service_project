# web-customer — Frontend customer (mobile web)

Spesifikasi: [`docs/prd/09-frontend-customer.md`](../../docs/prd/09-frontend-customer.md). Acuan visual: `docs/mockup/customer/`.
Status: F00–F06 APPROVED; penyempurnaan UI/UX (DEC-029) APPROVED — seluruh 10 layar mockup berfungsi terhadap API Gateway: Welcome, Masuk/Daftar, Cari, Hasil, Kursi, Penumpang, Bayar (Midtrans Sandbox), Status pesanan, E-ticket + QR, Riwayat; plus kondisi khusus, aksesibilitas, dan uji E2E (lihat bagian F06 di bawah).

## Menjalankan
Prasyarat: gunakan Node.js `24.12.0` sesuai `.nvmrc`. Node 20.20.0 pada perangkat ini membuat native Argon2 crash saat User Service dimuat; Node 24.12.0 sudah diverifikasi untuk register dan login. Frontend dan backend dijalankan dalam dua terminal; `web:dev` hanya menjalankan Vite.

```bash
nvm use 24.12.0         # lakukan sebelum menjalankan proyek
npm ci                 # instalasi awal dari root repo
# Terminal 1: MySQL Laragon aktif, lalu biarkan backend berjalan
npm run start:all       # Gateway :3000, Auth :3001, User :3002 dan service lainnya
# Terminal 2, dari root repo:
npm run web:dev        # http://127.0.0.1:5173 ; /api diteruskan ke Gateway :3000 (tanpa CORS)
npm run web:test       # Vitest (jsdom)
npm run web:build      # output dist/ (di-ignore git)
```

Jika Vite menampilkan `ECONNREFUSED 127.0.0.1:3000`, Gateway belum mendengarkan. Pastikan terminal backend tetap berjalan. Gateway `/health/ready` harus 200; register juga memerlukan Auth `/health/ready` pada 3001 dan User pada 3002 yang mengembalikan 200. Script `start:all` memeriksa native Argon2 sebelum memulai service dan menghentikan stack bila satu proses gagal. Pada Windows, jika runtime terminal gagal memuat Argon2, launcher otomatis mencoba Node sesuai `.nvmrc` yang sudah terpasang di `NVM_HOME`; pilihan Node global tidak berubah. Dengan Node 24.12.0 yang sudah terpasang di perangkat ini, `npm run start:all` dapat langsung dijalankan dari terminal Node 20.

## Konfigurasi
Popup pembayaran memakai Snap JS resmi Sandbox dan `VITE_MIDTRANS_CLIENT_KEY` (public client key) pada `.env.local`; jangan menyalin server key/signature secret. Backend mengembalikan `checkout.snap_token` hanya untuk pelanggan pemilik yang masih eligible. Tanpa konfigurasi popup, redirect tepercaya tetap tersedia sebagai fallback. Callback popup memuat ulang status server dan tidak mengonfirmasi pembayaran sendiri. Payment Service memeriksa transaksi unresolved ke Midtrans secara berkala (default 10 detik, batch 10, cursor bergilir), lalu memakai pipeline verifikasi fakta dan pengiriman ke Booking yang sama dengan webhook. Webhook tetap diperlukan untuk deployment publik; polling membantu development tanpa tunnel.
`.env.example`: `VITE_API_BASE_URL` (default `/api/v1`) dan `VITE_CHECKOUT_HOSTS` (host yang boleh menerima redirect checkout; default `app.sandbox.midtrans.com`). Semua variabel `VITE_*` masuk bundle — **jangan** menaruh secret.
Untuk akses langsung tanpa proxy, tambahkan origin persis ke `ALLOWED_ORIGINS` Gateway (tanpa wildcard).

## Struktur
- `src/config/screens.js` — 10 layar mockup, rute, endpoint PRD-05, fase implementasi.
- `src/components/ui/` — komponen design system (tombol, isian, dropdown, tanggal, dialog, toast, alert, badge). Pakai ini sebelum membuat komponen baru; aturannya di [`docs/frontend/ui-audit-and-design-system.md`](../../docs/frontend/ui-audit-and-design-system.md).
- `src/layout/` — navbar (bawah di ponsel, atas mulai 768 px), kepala halaman, kerangka. Navbar dipasang sekali di `AppShell`, di luar transisi halaman.
- `src/notifications/` — notifikasi yang diringkas dari status pesanan (PUB-43); backend tidak memiliki API notifikasi.
- `src/motion/` — `MotionProvider` (Lenis digerakkan ticker GSAP; mati bila `prefers-reduced-motion`), `PageTransition` (GSAP, hanya opacity: `transform` pada pembungkus halaman merusak `position: fixed/sticky`).
- `src/styles/` — `tokens.css` (warna, huruf, jarak, radius, gerak), `base.css`, `ui.css` (komponen), `layout.css`, `pages.css`; font Plus Jakarta Sans (SIL OFL 1.1).
- Test frontend memakai akhiran `.spec.js(x)` agar tidak terambil `npm test` backend (`*.test.js`).

## Alur masuk (F01)
Prasyarat backend: `npm run start:all` (Gateway, Auth, User + database). Daftar → masuk otomatis → `/cari`. Token tinggal di `sessionStorage` (hilang saat tab ditutup, bertahan saat ke halaman pembayaran dan kembali); tidak ada refresh token (login ulang setelah 15 menit). Hanya akun pelanggan yang dapat masuk. Batas laju Gateway: login 10/menit, daftar 5/menit per IP.

## Cari jadwal dan pilih kursi (F02)
Tamu dapat mencari tanpa login (PUB-26/27/28). Jadwal hanya muncul bila admin sudah mem-publish-nya (seed awal berisi jadwal DRAFT, jadi pencarian kosong sampai ada jadwal terpublikasi). Waktu ditampilkan dalam WIB. Ketersediaan kursi bersifat indikatif; kursi baru ditahan server saat pesanan dibuat (F03). Draf pilihan kursi disimpan di `sessionStorage` (`tb.draft.v1`), pencarian terakhir di `localStorage` (`tb.recent-searches.v1`, hanya kota dan jumlah penumpang).

## Pesan dan hold kursi (F03)
Buat pesanan memerlukan login pelanggan. Kursi ditahan server selama 15 menit (hitung mundur dari `expires_at` server). `Idempotency-Key` per niat pesan disimpan di draf `sessionStorage` sehingga mencoba ulang setelah koneksi putus tidak menggandakan pesanan. Pembatalan dan kedaluwarsa dikonfirmasi dari status server, bukan dari jam perangkat. Tombol bayar baru aktif di F04.

## Pembayaran dan status pesanan (F04)
Tombol **Bayar Sekarang** memanggil PUB-32 lalu mengalihkan ke `checkout.redirect_url` bila host-nya ada di `VITE_CHECKOUT_HOSTS` (HTTPS). Setelah membayar, Midtrans mengembalikan pengguna ke `/pembayaran/selesai`; halaman itu **mengabaikan** parameter query dan hanya membuka `/pesanan/:bookingId`, yang memantau status dari server. Status "berhasil" hanya muncul bila booking `CONFIRMED`.

**Wajib dikonfigurasi di dashboard Midtrans Sandbox** (Settings → Snap Preferences): Finish, Unfinish, dan Error Redirect URL = `<origin-frontend>/pembayaran/selesai` (backend tidak mengirim `callbacks.finish`). Untuk uji lokal tanpa Midtrans, jalankan Payment Service dengan `NODE_ENV=test` + provider palsu loopback dan jalankan Vite dengan `VITE_CHECKOUT_HOSTS=app.sandbox.midtrans.com,127.0.0.1`.

## E-ticket dan riwayat (F05)
`/tiket/:ticketId` menampilkan tiket dan QR (PUB-39/40); QR hanya di memori dan digambar sebagai SVG, tidak disimpan atau dicatat. Tiket yang sudah dipakai tidak menampilkan QR. `/pesanan` menampilkan riwayat (PUB-43) dengan filter status dan "Muat lebih banyak". Seluruh akses dibatasi server per pemilik (tiket/pesanan orang lain → "tidak ditemukan").

## Aksesibilitas dan kondisi khusus (F06)
- Judul dokumen per rute, fokus dipindah ke konten utama saat berpindah layar (pembaca layar), `ErrorBoundary` untuk kesalahan render tak terduga (tanpa detail teknis), pesan galat selalu bertulisan dan `role="alert"`.
- `prefers-reduced-motion`: Lenis tidak dibuat, durasi GSAP 0, transisi CSS 0 s; konten tidak pernah bergantung pada animasi.
- Kontras teks ≥ 4,5:1 (3:1 untuk teks besar) dan target sentuh ≥ 44 px pada semua layar (diperiksa dengan axe-core WCAG 2.1 A/AA + pengukuran piksel latar gradien).
- Kondisi khusus (FE-12) ditangani di tempat, bukan halaman terpisah: kursi baru diambil (409) → pesan di form penumpang; jadwal tidak dapat dipesan; sesi berakhir (401) → `/masuk` dengan pemberitahuan lalu kembali ke halaman asal; batas laju (429) menampilkan waktu tunggu dari `Retry-After`; layanan tidak tersedia/timeout/jaringan putus → pesan aman + "Coba lagi"; hold kedaluwarsa → "Waktu pembayaran habis" tanpa memuat ulang.

## Demo end-to-end (lokal)
1. Siapkan backend (MySQL, kunci dev, migrasi, seed) mengikuti `README.md` root, lalu `npm run start:all` (Gateway `:3000`).
2. Admin membuat armada, rute, dan jadwal, lalu mempublikasikannya (Postman folder admin Transport — `postman/transport-admin.postman_collection.json`). Jadwal harus `PUBLISHED`, lebih dari 15 menit sebelum berangkat, dan berstatus bookable.
3. `npm install` (dari root) lalu `npm run web:dev` → `http://127.0.0.1:5173`.
4. Daftar akun pelanggan di aplikasi → Cari (kota asal/tujuan persis seperti rute, tanggal berangkat) → pilih kursi → isi penumpang → Bayar Sekarang.
5. Pembayaran: Midtrans Sandbox sungguhan memerlukan `MIDTRANS_SERVER_KEY` sandbox di `apps/payment-service/.env` (tidak pernah di frontend) dan tunnel HTTPS untuk webhook; atur **Finish/Unfinish/Error URL** di dashboard Midtrans ke `<origin-frontend>/pembayaran/selesai`. Kembali dari Snap **bukan** bukti bayar; halaman menunggu status server.
6. Tanpa akun Midtrans: pengujian otomatis memakai penyedia palsu lokal (lihat `tests/helpers/stack.js` dan skrip E2E di catatan fase) — hanya untuk verifikasi, bukan pengganti Sandbox.
7. Petugas memvalidasi tiket lewat API operator (`POST /operator/tickets/check-in`), tidak ada UI petugas pada scope ini.

## Catatan
- Aset bus 3D mockup masih berwatermark (tampak samar di hero Beranda); ganti sebelum publikasi.
- Hanya memakai API Gateway; tidak ada akses ke service internal atau Midtrans server API.
