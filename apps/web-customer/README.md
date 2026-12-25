# web-customer — Frontend customer (mobile web)

Spesifikasi: [`docs/prd/09-frontend-customer.md`](../../docs/prd/09-frontend-customer.md). Acuan visual: `docs/mockup/customer/`.
Status: **F01** — klien API, sesi (sessionStorage), layar Welcome dan Masuk/Daftar berfungsi; layar lain masih kerangka (lihat `src/config/screens.js`).

## Menjalankan
Prasyarat: Node.js >= 20 (React Router 7). Backend berjalan bila layar sudah memanggil API (`npm run start:all`, Gateway `:3000`).

```bash
npm install            # dari root repo
npm run web:dev        # http://127.0.0.1:5173 ; /api diteruskan ke Gateway :3000 (tanpa CORS)
npm run web:test       # Vitest (jsdom)
npm run web:build      # output dist/ (di-ignore git)
```

## Konfigurasi
`.env.example`: hanya `VITE_API_BASE_URL` (default `/api/v1`). Semua variabel `VITE_*` masuk bundle — **jangan** menaruh secret.
Untuk akses langsung tanpa proxy, tambahkan origin persis ke `ALLOWED_ORIGINS` Gateway (tanpa wildcard).

## Struktur
- `src/config/screens.js` — 10 layar mockup, rute, endpoint PRD-05, fase implementasi.
- `src/motion/` — `MotionProvider` (Lenis digerakkan ticker GSAP; mati bila `prefers-reduced-motion`), `PageTransition` (GSAP, hanya transform/opacity).
- `src/styles/` — `tokens.css` dan font Plus Jakarta Sans (SIL OFL 1.1) dari mockup; transisi CSS sederhana di `base.css`.
- Test frontend memakai akhiran `.spec.js(x)` agar tidak terambil `npm test` backend (`*.test.js`).

## Alur masuk (F01)
Prasyarat backend: `npm run start:all` (Gateway, Auth, User + database). Daftar → masuk otomatis → `/cari`. Token tinggal di `sessionStorage` (hilang saat tab ditutup, bertahan saat ke halaman pembayaran dan kembali); tidak ada refresh token (login ulang setelah 15 menit). Hanya akun pelanggan yang dapat masuk. Batas laju Gateway: login 10/menit, daftar 5/menit per IP.

## Catatan
- Aset bus 3D mockup masih berwatermark dan belum dipakai; ganti sebelum publikasi.
- Hanya memakai API Gateway; tidak ada akses ke service internal atau Midtrans server API.
