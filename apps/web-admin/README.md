# web-admin — Konsol admin

Spesifikasi: [`docs/prd/10-frontend-admin.md`](../../docs/prd/10-frontend-admin.md). Acuan visual: `docs/mockup/admin/`.
Status: A00 sampai A04 APPROVED, A05 READY_FOR_REVIEW.

## Menjalankan

```bash
npm install             # sekali setelah mengambil perubahan ini, dari root repo
npm run start:all       # terminal 1: backend, Gateway di :3000
npm run admin:dev       # terminal 2: http://127.0.0.1:5174
```

Uji: `npm run admin:test`. Build: `npm run admin:build` (hasil di `dist/`, di-ignore git). Aplikasi pelanggan tetap di port 5173, jadi keduanya dapat berjalan bersamaan.

Masuk memakai akun ADMIN dari `npm run db:seed`. Akun pelanggan dan petugas ditolak.

## Struktur

- `src/config/screens.js` — menu dan rute.
- `src/pages/` — satu berkas per layar. `src/components/` dan `src/hooks/` berisi daftar berhalaman, formulir, dan dialog yang dipakai bersama.
- `src/lib/seatLayout.js` — denah kursi: petak, label, dan jumlah baris.
- `src/lib/schedule.js` — hitungan papan, bentrok, kota terakhir armada, dan waktu WIB.
- `src/lib/report.js` dan `src/api/reports.js` — periode, jumlah, pembagian halaman, dan pengambilan data laporan. PDF dicetak dari elemen pratinjau yang sama (`components/ReportPaper.jsx`, `styles/report.css`).
- `src/layout/` — `AdminShell` (penjaga sesi dan rangka), `Sidebar`, pengingat sesi, konfirmasi keluar. Sidebar penuh mulai 1100 px, rel ikon 768–1099 px, laci di bawah 768 px.
- `src/session/` — sesi khusus ADMIN di `sessionStorage` dengan kunci `tb.admin-session.v1`, berlaku 15 menit tanpa refresh token.
- Komponen, klien API, dan token berasal dari [`packages/ui`](../../packages/ui/README.md).

Pemeriksaan peran di sini hanya untuk kenyamanan; otorisasi sebenarnya dilakukan setiap service.
