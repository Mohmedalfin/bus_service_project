# Phase 09 — Ringkasan traceability alur bisnis (BP-01–20)

Tanggal: 2026-12-19. Status: **APPROVED dengan deviasi yang dicatat** (disetujui pengguna 2026-12-19). Ringkasan ini memetakan proses bisnis PRD-07 ke bukti yang benar-benar dijalankan; ini bukan ledger mesin per test-ID (INTG-AC09 ditunda, lihat bawah).

Sumber bukti: **E2E** = `npm run test:e2e` (29 tes, proses nyata + MySQL, sesi cloud); **PM** = `newman` atas `postman/travel-booking.postman_collection.json` (65 request/83 assertion/0 gagal); **LIVE** = `RUN_MIDTRANS_SANDBOX=1 … phase07-ticket.test.js` dijalankan pengguna di perangkat lokal (hasil dilaporkan pengguna, 1/1 PASS); **OWNER** = `tests/database/phase03–08` via `npm run test:db` (18/18, provider di-stub); **UNIT** = `npm test` (66/66).

| BP | Proses | Bukti | Status |
|---|---|---|---|
| 01 | Registrasi pelanggan | E2E, PM (PUB-01), OWNER | PASS |
| 02 | Login dan profil | E2E, PM (PUB-02/03/04) | PASS |
| 03 | Provisioning operator dan penugasan | PM (PUB-05/06/23/24/25), LIVE (operator ditugaskan lalu check-in) | PASS |
| 04 | Master armada, layout, rute | E2E, PM (PUB-08–16) | PASS |
| 05 | Pembuatan, publikasi, lifecycle jadwal | E2E, PM (PUB-17–21) | PASS |
| 06 | Pembatalan jadwal | PM (PUB-22 pada jadwal tanpa booking) | PARTIAL: pembatalan jadwal terpublikasi ber-booking (RD-D09, fail-closed) tidak diuji |
| 07 | Pencarian dan peta kursi | E2E (batas hari UTC half-open), PM | PASS |
| 08 | Booking dan hold kursi | E2E (race 3 pembeli ×3 ronde, all-or-nothing, idempotent replay, harga server, hold 900 dtk), PM | PASS |
| 09 | Inisiasi pembayaran / checkout | LIVE | PASS (user-run) |
| 10 | Webhook dan fakta pembayaran | LIVE (observasi terverifikasi), E2E/PM (signature palsu 401), OWNER (stub: duplikat/mismatch) | PASS; duplikat/out-of-order dengan provider nyata NOT RUN |
| 11 | Konfirmasi booking dan finalisasi kursi | LIVE (CONFIRMED), OWNER | PASS (user-run) |
| 12 | Penerbitan e-ticket | LIVE (2 tiket, replay) | PASS (user-run) |
| 13 | Expiry dan pembatalan sebelum bayar | E2E/PM (cancel → 202 CLOSING, kursi tidak dilepas tanpa fence), OWNER | PARTIAL: expiry berbasis waktu dengan provider nyata NOT RUN |
| 14 | Rekonsiliasi pembayaran terlambat | OWNER (stub) | NOT RUN dengan provider nyata (E2E-04) |
| 15 | Riwayat dan detail booking | E2E (isolasi kepemilikan), PM (PUB-43/44) | PASS |
| 16 | Validasi QR dan check-in | LIVE (check-in paralel, replay) | PASS (user-run) |
| 17 | Manifest | PM (PUB-47), OWNER/Phase 08 (manifest tiket terbit) | PASS (data terbit dibuktikan di bukti Phase 08) |
| 18 | Dashboard admin | PM (PUB-46, rentang half-open) | PASS dasar |
| 19 | Recovery setelah timeout/restart | E2E (restart Booking; mati Transport/User/Auth/Payment/Aggregation/Ticket; konvergensi replay) | PARTIAL: lost-response setelah commit di tiap batas dan restart saat worker memproses NOT RUN |
| 20 | Monitoring pembayaran dan kasus | PM (PUB-34–37, data kosong) | PASS dasar |

Invarian kritis yang terbukti: satu pemenang per kursi di bawah race; tidak ada hold parsial atau ganda; harga hanya dari server; kursi tidak dilepas tanpa bukti Payment; pembayaran sah hanya dari observasi webhook terverifikasi; tiket terbit hanya setelah CONFIRMED dan tidak ganda; check-in sekali; kepemilikan dan role ditegakkan di semua 47 route publik dan 33 route internal.

## Deviasi dan penundaan (keputusan pengguna 2026-12-19)

Pengguna memutuskan: yang penting alur dan proses bisnis sesuai PRD; pengujian lanjutan diselesaikan **setelah frontend terpasang**. Ini penundaan, bukan klaim PASS.

| Item ditunda | Rencana uji ulang |
|---|---|
| E2E-04, E2E-05 dengan provider nyata (expiry vs init, pembayaran terlambat, notifikasi duplikat/terbalik) | Jalankan di perangkat lokal dengan Sandbox + tunnel HTTPS setelah frontend ada |
| Fault matrix lanjutan (lost response setelah commit, restart saat worker) | Tambah suite `tests/e2e` |
| Ledger mesin per source ID (INTG-AC09), SEC-T penuh, batas WIB | Bangun ledger dan lengkapi |
| Keputusan perilaku: cancel `CLOSING`, `INTERNAL_RATE_LIMIT=240/mnt` dan 503 admin write cepat, Aggregation :3008 terjangkau langsung | Selesai: DEC-016/017/018 APPROVED; cancel terbukti konvergen ke `CANCELLED` ~4 dtk (`phase09-cancel.e2e.js`) |

Dukungan untuk invarian yang ditunda: logika terkait sudah diuji dengan provider di-stub (OWNER, phase06/07), tetapi **bukti provider nyata belum ada**.
