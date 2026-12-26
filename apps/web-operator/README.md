# web-operator — Aplikasi petugas

Spesifikasi: [`docs/prd/11-frontend-operator.md`](../../docs/prd/11-frontend-operator.md). Acuan visual: `docs/mockup/petugas/`.
Status: O00, O01, dan O02 APPROVED.

```bash
npm install             # sekali setelah mengambil perubahan ini, dari root repo
npm run start:all       # terminal 1: backend, Gateway di :3000
npm run operator:dev    # terminal 2: http://127.0.0.1:5175
```

Uji: `npm run operator:test`. Build: `npm run operator:build`.

Kamera hanya dibuka browser di `localhost`/`127.0.0.1` atau lewat HTTPS. Di alamat lain, atau tanpa kamera, pakai **Pakai foto**.

Jadwal siap pindai untuk percobaan: `npm run demo:operator`.

Akun petugas dibuat di konsol admin (menu Petugas) lalu ditugaskan pada jadwal. Akun pelanggan dan admin ditolak.

- `src/lib/duty.js` — jendela check-in 60 menit dan pengelompokan per hari WIB. Hanya untuk tampilan; server yang memutuskan.
- `src/layout/OperatorShell.jsx` — penjaga sesi dan data tugas untuk semua layar.
- `src/hooks/useCamera.js` — kamera dan pembacaan QR; `useScan.js` — pemeriksaan, konfirmasi, dan kunci idempotensi.
- `src/lib/readQr.js` — `jsqr`; gambar tidak pernah dikirim.
- `src/session/` — sesi khusus OPERATOR dengan kunci `tb.operator-session.v1`.
- Komponen, klien API, dan token berasal dari [`packages/ui`](../../packages/ui/README.md).
