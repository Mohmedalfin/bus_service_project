# web-operator — Aplikasi petugas

Spesifikasi: [`docs/prd/11-frontend-operator.md`](../../docs/prd/11-frontend-operator.md). Acuan visual: `docs/mockup/petugas/`.
Status: O00 READY_FOR_REVIEW (Masuk dan Tugas saya). Pindai dan Penumpang dikerjakan pada O01.

```bash
npm install             # sekali setelah mengambil perubahan ini, dari root repo
npm run start:all       # terminal 1: backend, Gateway di :3000
npm run operator:dev    # terminal 2: http://127.0.0.1:5175
```

Uji: `npm run operator:test`. Build: `npm run operator:build`.

Akun petugas dibuat di konsol admin (menu Petugas) lalu ditugaskan pada jadwal. Akun pelanggan dan admin ditolak.

- `src/lib/duty.js` — jendela check-in 60 menit dan pengelompokan per hari WIB. Hanya untuk tampilan; server yang memutuskan.
- `src/layout/OperatorShell.jsx` — penjaga sesi, kepala halaman, dan keluar.
- `src/session/` — sesi khusus OPERATOR dengan kunci `tb.operator-session.v1`.
- Komponen, klien API, dan token berasal dari [`packages/ui`](../../packages/ui/README.md).
