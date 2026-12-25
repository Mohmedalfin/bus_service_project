# web-customer — Frontend customer (mobile web)

Spesifikasi: [`docs/prd/09-frontend-customer.md`](../../docs/prd/09-frontend-customer.md). Acuan visual: `docs/mockup/customer/`.
Status: **F03** — Welcome, Masuk/Daftar, Beranda/Cari, Hasil, Pilih kursi, Data penumpang, dan Hold/hitung mundur/batalkan berfungsi; pembayaran, tiket, dan riwayat masih kerangka (lihat `src/config/screens.js`).

## Menjalankan
Prasyarat: Node.js >= 20 (React Router 7). Backend berjalan bila layar sudah memanggil API (`npm run start:all`, Gateway `:3000`).

```bash
npm install            # dari root repo
npm run web:dev        # http://127.0.0.1:5173 ; /api diteruskan ke Gateway :3000 (tanpa CORS)
npm run web:test       # Vitest (jsdom)
npm run web:build      # output dist/ (di-ignore git)
```

## Konfigurasi
`.env.example`: `VITE_API_BASE_URL` (default `/api/v1`) dan `VITE_CHECKOUT_HOSTS` (host yang boleh menerima redirect checkout; default `app.sandbox.midtrans.com`). Semua variabel `VITE_*` masuk bundle — **jangan** menaruh secret.
Untuk akses langsung tanpa proxy, tambahkan origin persis ke `ALLOWED_ORIGINS` Gateway (tanpa wildcard).

## Struktur
- `src/config/screens.js` — 10 layar mockup, rute, endpoint PRD-05, fase implementasi.
- `src/motion/` — `MotionProvider` (Lenis digerakkan ticker GSAP; mati bila `prefers-reduced-motion`), `PageTransition` (GSAP, hanya transform/opacity).
- `src/styles/` — `tokens.css` dan font Plus Jakarta Sans (SIL OFL 1.1) dari mockup; transisi CSS sederhana di `base.css`.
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

## Catatan
- Aset bus 3D mockup masih berwatermark (tampak samar di hero Beranda); ganti sebelum publikasi.
- Hanya memakai API Gateway; tidak ada akses ke service internal atau Midtrans server API.
