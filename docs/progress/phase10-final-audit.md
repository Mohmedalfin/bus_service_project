# Phase 10 — Final Audit dan Academic Handoff (RD-10)

Status: **READY_FOR_REVIEW** (bukan APPROVED; persetujuan akhir dari pengguna secara terpisah).
Tanggal audit: 2026-12-19. Cakupan: repository pada branch `claude/upbeat-bohr-pdz0lk`.

## 1. Hasil audit

| Area | Pemeriksaan | Hasil |
|---|---|---|
| Secret | Hanya `.env.example` yang ter-track; `.env`, `keys/`, `secrets/`, `postman/*.postman_environment.json` di-ignore; hanya placeholder (`SB-Mid-server-XXXX…`, `SB-Mid-server-PLACEHOLDER`) | PASS |
| Kepemilikan data | `mysql2`/`withConnection` hanya dipakai user, transport, booking, payment, ticket; gateway, auth, validation, aggregation tanpa akses DB; tidak ada referensi lintas schema `*_db` | PASS |
| SQL | Semua `execute/query` berparameter; interpolasi hanya daftar kolom konstan dan fragmen WHERE tetap; tanpa identifier/ORDER BY dinamis dari input | PASS |
| Header internal | Gateway membangun header keluar dari nol (`buildOutboundHeaders`); header servis/aktor dari klien tidak diteruskan; logger meredaksi `[REDACTED]` | PASS |
| Kebocoran error | `err.sqlMessage` hanya dibaca internal (`issuance.service.js:140`), tidak dikirim ke respons | PASS |
| Dependensi | `npm audit --omit=dev`: 0 kerentanan | PASS |
| Dependensi tak terpakai | 5 app (booking/payment/ticket/transport/user) mendeklarasikan `mysql2` tetapi memakainya lewat `packages/shared-utils` | Catatan kecil (nit), tidak diubah |
| Rute | 47 publik + 33 internal sesuai PRD-05; diuji `tests/contract/route-registry.test.js` dan `phase09-routes.e2e.js` | PASS |
| Diagram | 73 blok Mermaid dirender dengan mermaid-cli, 0 error | PASS |
| README | Tabel roadmap, teks health, dan perintah pengujian disamakan dengan ledger dan skrip `package.json` | Diperbarui |

## 2. Demonstrasi tipe microservice

| Tipe | Service | Fungsi | Keamanan | Diagram |
|---|---|---|---|---|
| Stateless | Gateway :3000, Auth :3001, Ticket Validation :3007 | Routing, JWT RS256, validasi tiket; tanpa DB bisnis | Verifikasi signature/alg/exp/iss/aud, rate limit, header internal dibuang, deny-by-default | PRD-02/03 |
| Persistence | User :3002, Transport :3003, Booking :3004, Payment :3005, Ticket :3006 | Data dan transaksi milik masing-masing (5 DB, 32 tabel) | Akun DB per service, query berparameter, transaksi/lock, ownership dan RBAC di service pemilik | PRD-04/06/07 |
| Aggregation | Aggregation :3008 | Search, detail/riwayat, dashboard tanpa DB; timeout dan tanpa data palsu | Ownership diteruskan ke service pemilik, budget 5000 ms | PRD-07/08 |
| Public web service | Midtrans Sandbox | Snap checkout + webhook | Sandbox saja, signature + verifikasi status/nominal/order ID, webhook idempotent | PRD-06 |

## 3. Ledger pengujian (hasil yang benar-benar dijalankan)

| Perintah | Hasil |
|---|---|
| `npm ci` / `npm run lint` | PASS |
| `npm test` | PASS 66/66 |
| `npm run test:db` | PASS 18/18 |
| `npm run test:smoke` | PASS 9/9 |
| `npm run test:e2e` | PASS 30/30 (core 10, restore 6, routes 7, faults 6, cancel 1) |
| Newman (`postman:build`) | 65 request, 83 assertion, 0 gagal |
| `npm run test:perf` | p95 search 51,3 ms; detail 41,3 ms; seats 43,1 ms; 0 error (target 1000 ms bersifat usulan) |
| Midtrans Sandbox nyata (dijalankan pengguna) | PASS 1/1, Rp300.000, tiket terbit, check-in paralel |
| Rerun akhir Phase 10 (`npm run lint`, `npm test`) | PASS, 66/66 |

## 4. Instruksi demo singkat

1. `docs/SETUP-NEW-DEVICE.md`: `npm ci`, `npm run keys:dev`, siapkan `.env`, `db:provision/migrate/seed`.
2. `npm run start:all`, lalu cek `GET :3000/health/ready`.
3. `npm run postman:build`, import koleksi dan environment contoh (isi secret lokal), jalankan folder 00–09.
4. Pembayaran: buka Snap Sandbox secara manual; webhook publik via tunnel HTTPS.

## 5. Keterbatasan yang tersisa

- Sandbox saja; tanpa produksi dan tanpa refund otomatis; single operator; tanpa frontend.
- Ditunda atas keputusan pengguna (DEC-015): E2E-04/05 provider nyata, fault matrix lanjutan, SEC-T penuh, batas WIB, ledger mesin per-ID — diuji ulang setelah frontend.
- Phase 06/07 pada ledger masih BLOCKED (gate penutupan sesi setelah pemilihan metode, RD-D09/RD-D10) walaupun alur Sandbox terbukti jalan.
- Aggregation :3008 dapat dijangkau di loopback (DEC-018); firewall port 3001–3008 saat deployment.
- `INTERNAL_RATE_LIMIT=240/mnt`; penulisan admin sangat cepat dapat 503 (DEC-017).
- Performa diukur pada batas Aggregation dengan sampel kecil.
- Versi Node baseline (.nvmrc 18.8.0) berbeda dari container (v22); semua pengujian di atas dijalankan pada v22.

## 6. Checkpoint

Pengguna perlu menyetujui Phase 10 secara terpisah. Status tidak diubah menjadi APPROVED oleh agent.
