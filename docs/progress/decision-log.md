# Decision Log

| ID | Tanggal | Keputusan | Status | Referensi |
|---|---|---|---|---|
| DEC-001 | 2026-12-16 | Inisialisasi struktur monorepo menggunakan npm workspaces (`apps/*`, `packages/*`) dengan Node.js >=18.8.0 dan module system CommonJS (`"type": "commonjs"`). | PROPOSED | `docs/prd/03-system-architecture.md` §13 |
| DEC-002 | 2026-12-16 | Target database engine diverifikasi pada MySQL 8.0.30 (Laragon, port 3306) dengan InnoDB, `utf8mb4_0900_ai_ci`, `CHECK` constraints aktif, dan 5 schema terisolasi sesuai PRD-04. | APPROVED_LOCAL | `docs/prd/04-database-architecture.md` |
| DEC-003 | 2026-12-17 | Pin baseline Phase 00 pada Node.js `v18.8.0` / npm `8.18.0` (CommonJS), `express@5.3.0`, `dotenv@16.4.7`, `eslint@8.57.1`, test runner built-in `node:test`, dan `packages/shared-utils` untuk infrastruktur generik. | PROPOSED | `docs/implemen/00-project-initialization.md` (INIT-D01–09) |
| DEC-004 | 2026-12-17 | Phase 01 DB Foundation: `mysql2@3.27.0` (5 persistence apps + shared-utils), `argon2@0.45.3` (`user-service`), 5 dev + 5 `_test` schemas (64 tabel), 20 akun terisolasi (`*_app` / `*_migrator` `@127.0.0.1`), `READ-COMMITTED` + `UTC +00:00` + `bigNumberStrings` + `dateStrings`, advisory lock `GET_LOCK`, dan `FOR UPDATE SKIP LOCKED` terverifikasi pada MySQL `8.0.30`. | VERIFIED_LOCAL | `docs/implemen/01-database-foundation.md` (FDB-D01–11, RD-D03) |
| DEC-005 | 2026-12-17 | Phase 02 API Gateway Foundation: `jsonwebtoken@9.0.3` (kompatibel Node `v18.8.0` CommonJS) untuk RS256 Access JWT (`at+jwt`, TTL 900s) & Service/Actor JWS (`svc+jwt`/`actor+jwt`, TTL ≤60s), security response headers bawaan tanpa `helmet@9` (yang butuh Node >=22), strict recursive JSON validator (anti duplicate-key & prototype pollution), bounded local rate limiter, dan `GATEWAY_ENABLED_OWNERS` default kosong. | VERIFIED_LOCAL | `docs/implemen/02-api-gateway-foundation.md` (GW-D01–10, RD-D07) |
| DEC-006 | 2026-12-18 | Phase 03 Auth & User Service: ekstraksi strict JSON validator/body guard ke `packages/shared-utils/src/http-json.js` (dipakai ulang Gateway, Auth, User), klien internal `auth-service -> user-service` berbasis `node:http`/`node:https` fixed-origin tanpa redirect/retry otomatis (menghindari warning experimental `fetch` pada Node `v18.8.0`), Argon2id baseline `m=19456,t=2,p=1,hashLength=32` terukur avg `28.5ms` dengan `ARGON2_MAX_CONCURRENCY=4`, conditional rehash, serta `scripts/generate-dev-keys.js` (output ke `keys/` yang di-gitignore). Tanpa dependency npm baru. | VERIFIED_LOCAL | `docs/implemen/03-auth-and-user-service.md` (AU-D01–12, RD-03) |
| DEC-007 | 2026-12-18 | Phase 04 Transport Service: parameter bisnis default (`BOOKING_MAX_SEATS=4`, `HOLD_TTL_SECONDS=900`, `BOOKING_CUTOFF_SECONDS=900`, `CHECKIN_WINDOW_SECONDS=3600`, `TRANSPORT_LIFECYCLE_SCAN_MS=30000`, `TRANSPORT_LIFECYCLE_BATCH_SIZE=100`, kapasitas operasional armada maks `100` kursi); RD-D09 diterapkan secara konservatif (fail-closed: `POST /admin/schedules/:id/cancel` mengizinkan pembatalan `DRAFT` aman dan menolak pembatalan `PUBLISHED` dengan `409 INVALID_STATE` hingga kontrak bukti lintas domain disetujui); deadlock retry terikat maks 2x hanya untuk transaksi rolled-back; tanpa dependency npm baru. | VERIFIED_LOCAL | `docs/implemen/04-transport-service.md` (TR-D01–11, RD-D04, RD-D09, RD-04) |
| DEC-008 | 2026-12-18 | Phase 05 Booking Service: parameter worker recovery default RD-D05 (`RECOVERY_DEADLINE_SCAN_MS=30000`, `RECOVERY_POLL_MS=2000`, `RECOVERY_BATCH_SIZE=10`, `RECOVERY_LEASE_SECONDS=60`, `RECOVERY_MAX_AUTO_ATTEMPTS=8`, `RECOVERY_BACKOFF_BASE_MS=1000`, `RECOVERY_BACKOFF_MAX_MS=60000`); `PAYMENT_ENABLED=false` dan `TICKET_ENABLED=false` secara default pada Phase 05 (fail-closed: job `CLOSE_BOOKING`/`ISSUE_TICKETS` ditunda secara durable tanpa membakar attempt atau melepas kursi secara tidak sah); klaim job menggunakan `FOR UPDATE SKIP LOCKED` + lease token fencing; tanpa dependency npm baru. | VERIFIED_LOCAL | `docs/implemen/05-booking-service.md` (BK-D01–10, RD-D05, RD-05) |
| DEC-009 | 2026-12-18 | Phase 06 Payment Service: Midtrans classic Snap Sandbox saja (`MIDTRANS_ENV=sandbox` wajib; production ditolak saat startup); `MIDTRANS_SERVER_KEY` dan `MIDTRANS_SIGNATURE_SECRET_KEY` dipisah tanpa fallback; `MIDTRANS_ENABLED_PAYMENTS` kosong secara default (deny-by-default sampai metode dikonfigurasi); enkripsi token & URL checkout menggunakan AES-256-GCM envelope v1 (`checkout-crypto.js`, kunci 32-byte di `keys/checkout-encryption-keys.json` yang di-gitignore); automated E2E diverifikasi penuh terhadap local Midtrans Sandbox HTTP stub, sementara uji transaksi ke API Midtrans Sandbox live menunggu pengisian kredensial pengguna di `apps/payment-service/.env`. Tanpa dependency npm baru. | VERIFIED_LOCAL | `docs/implemen/06-payment-service.md` (PAY-D01–10, RD-06) |
| DEC-010 | 2026-12-19 | Verifikasi lokal Payment/Ticket: simpan kredensial pengguna hanya dalam `.env` Payment yang di-ignore, sanitasi template; akses DB Ticket memakai API `withConnection` yang sudah tersedia. Lint, unit 50/50 dan database/integrasi 17/17 PASS. Tidak mengubah kontrak, schema, grants runtime, atau status menjadi APPROVED. | VERIFIED_LOCAL | `docs/progress/payment-ticket-verification-2026-12-19.md` |
| DEC-011 | 2026-12-19 | Capability probe BCA VA Sandbox berhasil membuat checkout, tetapi Core status/cancel berbasis order tidak membuktikan penutupan sesi sebelum pemilihan metode. Metode runtime tetap kosong; tindak lanjut: integrasi bukti penutupan Snap session sesuai kontrak dan webhook HTTPS nyata sebelum RD-06/RD-07 diluluskan. | PROPOSED | `docs/progress/payment-ticket-verification-2026-12-19.md` |
| DEC-012 | 2026-12-19 | Phase 08 memakai 8 GET dan 14 scope baca, tanpa DB/cache/provider. Budget total 5000 ms, per call maksimum 3000 ms/sisa budget, fan-out maksimum 4, tanpa retry, cancellation pada deadline/disconnect. Optional auth menolak JWT invalid; protected reads memeriksa identitas aktif sebelum data sensitif. | VERIFIED_LOCAL | `docs/progress/phase08-aggregation-report.md` |
| DEC-013 | 2026-12-19 | Koreksi proyeksi sesuai PRD-05: history memuat origin_city/destination_city/departure_at (nullable) dan customer_id admin; konfirmasi memakai confirmed_at, breakdown tetap created cohort; unknown paid_at dan open cases indikator as-of; INT-30 menerima CUSTOMER owner/ADMIN tanpa QR. Tanpa schema/migration baru. | VERIFIED_LOCAL | `docs/implemen/08-aggregation-service.md`, `docs/prd/05-api-contract.md` |
| DEC-014 | 2026-12-19 | Suite DB dijalankan serial untuk mengisolasi antrean recovery bersama; race dalam suite tetap paralel. Seed test menguji transaksi existing tidak berubah, tanpa reset DB. Pengguna memilih cukup test otomatis; hasil proses Sandbox tambahan yang sudah selesai juga diverifikasi PASS, tanpa klik Pay tambahan oleh agent. | VERIFIED_LOCAL | `docs/progress/phase08-aggregation-report.md` |
| DEC-015 | 2026-12-19 | Phase 09 ditandai READY_FOR_REVIEW dengan deviasi: pengguna memutuskan alur/proses bisnis sesuai PRD sudah cukup dan pengujian lanjutan (E2E-04/05 provider nyata, fault matrix lanjutan, ledger per ID, SEC-T, WIB) ditunda sampai frontend terpasang. Ini penundaan, bukan waiver invarian; bukti provider nyata untuk kasus tersebut belum ada. Status keputusan: APPROVED oleh pengguna pada 2026-12-19 ("Setujui Phase 09") untuk status fase dan penundaan; tiga keputusan perilaku di rincian belum disetujui terpisah. Rincian: `phase09-traceability.md`. |
| DEC-016 | 2026-12-19 | Cancel sebelum pembayaran tetap fail-closed: 202 `CLOSING` lebih dulu, kursi tidak dilepas sampai Payment menutup fence. Terbukti konvergen: pada run `tests/e2e/phase09-cancel.e2e.js` booking menjadi `CANCELLED` setelah ~4 dtk, kursi `AVAILABLE` dan dapat dibooking pelanggan lain. Status: APPROVED oleh pengguna (balasan "oke jalankan" atas usulan menerima ketiga keputusan perilaku bila tes lulus), 2026-12-19. |
| DEC-017 | 2026-12-19 | `INTERNAL_RATE_LIMIT=240/mnt` dipertahankan; dapat dinaikkan lewat environment untuk uji beban. 503 `UPSTREAM_UNAVAILABLE` pada penulisan admin yang terlalu cepat diterima sebagai sinyal coba-lagi; perbaikan pesan error opsional di Phase 10. Status: APPROVED (dasar sama dengan DEC-016). |
| DEC-018 | 2026-12-19 | Aggregation :3008 yang menjawab route baca publik langsung diterima karena terikat 127.0.0.1 dan tanpa data rahasia. Syarat deployment: port internal 3001–3008 ditutup firewall, hanya Gateway :3000 terbuka (dicatat di `docs/SETUP-NEW-DEVICE.md`). Tidak ada verifikasi header Gateway tambahan. Status: APPROVED (dasar sama dengan DEC-016). |
| DEC-019 | 2026-12-19 | Phase 10 ditutup sebagai READY_FOR_REVIEW: audit akhir tanpa temuan blocker baru; README disamakan dengan ledger; keterbatasan didokumentasikan. Persetujuan akhir menunggu pengguna. | APPROVED | `docs/progress/phase10-final-audit.md` |
| DEC-020 | 2026-12-19 | Probe Sandbox: setelah metode VA dipilih, penutupan Snap tidak mencegah pembayaran dan Core cancel ditolak (403). Usulan: pertahankan fail-closed (kursi dilepas hanya setelah VA terminal/expire terverifikasi); kaji agar RECONCILE_CLOSE tidak berhenti di NEEDS_REVIEW sebelum expiry VA. Tidak ada perubahan kode/aturan sebelum disetujui. | PROPOSED | `docs/progress/phase06-closure-probe-2026-12-19.md` |
| DEC-021 | 2026-12-25 | Scope frontend customer (mobile web) dibuka atas instruksi eksplisit pengguna; backend, aturan bisnis, dan kontrak API tidak berubah. Stack, penyimpanan token, dan UI admin/petugas masih usulan (D-F01–D-F06). | Scope: APPROVED (instruksi pengguna); stack/lainnya: PROPOSED | `docs/prd/09-frontend-customer.md` |
| DEC-022 | 2026-12-25 | F00 frontend: React 18.3.1 + Vite 5.4.21 + React Router **7.18.8** (v6 memiliki advisori open-redirect tanpa perbaikan di seri 6; v7 mensyaratkan Node >= 20 untuk workspace frontend saja), GSAP 3.15.1 + Lenis 1.3.32 (permintaan pengguna), Vitest 2.1.9 + Testing Library + jsdom 24. Test frontend memakai akhiran `.spec.js(x)` agar terpisah dari `npm test` backend. Advisori dev-only dicatat dan ditunda. | PROPOSED (menunggu persetujuan F00) | `apps/web-customer/`, `docs/prd/09-frontend-customer.md` |
| DEC-023 | 2026-12-25 | F01 frontend: token disimpan di `sessionStorage` (D-F03, usulan dijalankan); setelah register dilakukan login otomatis; akun non-CUSTOMER ditolak di aplikasi pelanggan; `Idempotency-Key` register stabil per isian; dependensi dev baru `@testing-library/user-event@14.6.1`. F00 dicatat APPROVED berdasarkan instruksi pengguna melanjutkan ke F01. | PROPOSED (menunggu persetujuan F01) | `apps/web-customer/src/`, `docs/progress/development-progress.md` |
| DEC-024 | 2026-12-25 | F02 frontend: (1) pilihan kursi dibatasi jumlah penumpang di UI (maks 4 mengikuti `BOOKING_MAX_SEATS` usulan; server tetap yang memutuskan); (2) tata letak peta kursi diturunkan dari `sort_order` (Bus 2-2, Travel 2-1) karena API tidak menyediakan baris/kolom; (3) label "Hampir penuh" = sisa ≤ 5 kursi atau ≤ 25% (visual saja); (4) pill "Termurah" mockup tidak diimplementasikan (pengurutan klien hanya pada halaman termuat akan menyesatkan; server mengurutkan departure_at); diganti pill "Semua" + filter `vehicle_type`; (5) rute butuh login memakai `RequireAuth` sejak F02 agar alur kursi → login → kembali berjalan; (6) tab Tiket/Profil mockup ditunda karena tak punya layar (D-F06). F01 dicatat APPROVED berdasarkan instruksi pengguna melanjutkan ke F02. | APPROVED (pengguna: "Setujui, lanjut F03") | `apps/web-customer/src/pages/{HomePage,ResultsPage,SeatsPage}.jsx`, `docs/progress/development-progress.md` |
| DEC-025 | 2026-12-25 | F03 frontend: (1) Idempotency-Key per niat disimpan di draf sessionStorage dan dibuang setelah penolakan definitif; (2) total ditampilkan sebagai "Perkiraan total" sebelum pesanan, total final hanya dari server (`total_amount`); (3) hitung mundur memakai selisih `meta.as_of` terhadap jam perangkat; (4) polling PUB-30 2 dtk hanya untuk CREATING/CLOSING; (5) "Kode booking" tampilan = `BKG-` + 8 karakter awal id (API tidak punya kode terpisah; id UUID tetap rujukan); (6) tombol bayar nonaktif sampai F04; (7) draf dihapus setelah pesanan dibuat. DEC-024 dan F02 dicatat APPROVED berdasarkan instruksi "Setujui, lanjut F03". | APPROVED (instruksi pengguna 2026-12-25 "Setujui, lanjut F04"; butir 6 digantikan DEC-026) | `apps/web-customer/src/pages/{PassengersPage,PayPage}.jsx`, `src/hooks/{useBookingStatus,useCountdown}.js`, `src/api/bookings.js` |
| DEC-026 | 2026-12-25 | F04 frontend: (1) redirect checkout hanya ke URL dari server yang lolos allowlist klien (HTTPS + host `VITE_CHECKOUT_HOSTS`, default `app.sandbox.midtrans.com`; HTTP loopback hanya mode dev); (2) halaman `/pembayaran/selesai` mengabaikan seluruh parameter query provider dan hanya memakai penanda sessionStorage (id booking) — kembali dari Snap bukan bukti bayar; (3) "Berhasil" hanya saat booking `CONFIRMED` dari server; `CONFIRMING`/`PENDING_PAYMENT`/`PAYMENT_EXCEPTION` tidak pernah ditampilkan sebagai sukses/gagal; (4) polling: tunggu checkout 2 dtk × 30; status pesanan 3 dtk maks 5 menit lalu manual; (5) 202 UNKNOWN dari backend ditampilkan sebagai "belum siap, coba lagi" tanpa order ganda (perilaku backend fail-closed, tidak diubah); (6) Finish/Unfinish/Error Redirect URL di dashboard Midtrans harus `<origin-frontend>/pembayaran/selesai`; (7) pengujian browser memakai Midtrans palsu lokal — tidak membuktikan perilaku Sandbox nyata. | APPROVED (instruksi pengguna 2026-12-25 "Setujui, lanjut F05") | `apps/web-customer/src/pages/{PayPage,OrderPage,PaymentReturnPage}.jsx`, `src/lib/checkoutUrl.js`, `src/api/payments.js`, `src/booking/paymentMarker.js`, `src/hooks/{useBookingStatus,usePaymentFact}.js` |
| DEC-027 | 2026-12-25 | F05 frontend: (1) dependensi baru `qrcode-generator@2.0.4` (MIT, tanpa dependensi turunan, ±10 kB gzip) untuk menggambar `qr_code` sebagai SVG inline — dipilih karena kecil, tanpa canvas/gambar sehingga tidak ada URL/cache; alternatif `qrcode` lebih besar; (2) QR tidak pernah dicatat, ditaruh di URL/storage/atribut DOM; tiket `USED` tidak menampilkan QR; (3) filter riwayat memetakan satu pil = satu `status` (PUB-43 hanya menerima satu status), tanpa filter tanggal di UI; (4) riwayat 10/halaman dengan "Muat lebih banyak"; (5) PUB-44 hanya pelengkap tampilan pada layar 07, tautan tiket lewat PUB-39 (service pemilik tiket); (6) tombol Bagikan/Simpan pada mockup layar 08 tidak dibuat; (7) kode kota tiket = 3 huruf pertama (tidak ada kode di API); (8) `PlaceholderPage` dihapus. | APPROVED | `apps/web-customer/src/pages/{TicketPage,HistoryPage,OrderPage}.jsx`, `src/components/QrCode.jsx`, `src/api/{tickets,bookings}.js`, `src/booking/statusLabels.js` |
| DEC-028 | 2026-12-25 | F06 frontend: (1) judul dokumen per rute dan fokus ke `<main>` saat navigasi, `ErrorBoundary` tanpa detail galat; (2) kondisi khusus FE-12 tetap inline (tanpa layar baru, D-F06); (3) polling `PayPage` berlanjut setelah hitung mundur 0 sampai server memutuskan (maks. 3 menit), karena backend memberi status `EXPIRED` ±30 dtk setelah `expires_at`; (4) palet digelapkan untuk kontras WCAG AA (perubahan visual kecil dari mockup, disengaja); (5) `npm audit` penuh: 8 temuan dev-only ditunda, tidak diperbarui otomatis; (6) GSAP 3.15.1 dipakai di bawah lisensi standar GSAP — syarat lisensi terkini belum diverifikasi dari sumber resmi di sesi ini, pemilik proyek perlu memeriksa sebelum publikasi. | APPROVED | `docs/prd/09-frontend-customer.md` (FE-04, FE-12, D-F06) |

### DEC-REGISTER-20261226 - runtime development lokal

Status: VERIFIED_LOCAL. Native Argon2 yang terpasang crash pada Node 20.20.0 di perangkat ini tetapi berhasil pada Node 24.12.0. Pin `.nvmrc` ke 24.12.0 dan lakukan native preflight sebelum stack diluncurkan. Tidak mengubah Node global atau dependency/hash policy. Bukti: register/login/profil melalui Vite 201/200/200 dan regresi frontend 28/28. Perbaikan dibatasi startup development; status fase dan approval bisnis tidak berubah.

Tindak lanjut: `start:all` pada Windows memilih executable `.nvmrc` dari `NVM_HOME` yang sudah terpasang dan lolos native preflight ketika runtime terminal gagal. Terverifikasi menggunakan perintah `npm.cmd run start:all` dari Node 20, readiness sembilan service 200, dan pengujian pemilihan runtime 3/3. Node global tetap tidak berubah.

### DEC-029 - penyempurnaan UI/UX web customer

Status: APPROVED (instruksi pengguna 2026-12-26 "Setujui UI dan DEC-029"). Dasar: permintaan pengguna untuk audit dan penyempurnaan UI/UX frontend. Backend, database, dan kontrak API tidak berubah; tidak ada dependensi baru.

1. Design system dan komponen bersama di `apps/web-customer/src/components/ui` (sejak A00: `packages/ui/src/components`, DEC-032); aturan di `docs/frontend/ui-audit-and-design-system.md`.
2. Rute baru `/tiket`, `/profil`, `/notifikasi`, `/pesanan/:bookingId/tiket`. Ini membuka tab mockup yang ditunda pada DEC-024 (6) dan memperluas D-F06.
3. Ubah nama dan telepon memakai PUB-04 yang sudah ada. Email dan kata sandi tidak dapat diubah (PRD-05).
4. Notifikasi diringkas dari status pesanan nyata (PUB-43) karena backend tidak memiliki API notifikasi; tanda dibaca hanya di perangkat. Permintaan paling sering sekali per 30 detik saat navigasi atau kembali ke tab.
5. Urutan "Harga terendah" di klien hanya ditawarkan bila seluruh hasil sudah termuat, sehingga alasan penolakan pada DEC-024 (4) tidak berlaku.
6. Tata letak tablet dan desktop ditambahkan (PRD-09 semula hanya mobile web).
7. Kebutuhan backend yang belum tersedia dicatat sebagai B-01 sampai B-07, tidak ditiru di frontend.

Revisi DEC-029 (2026-12-26, instruksi pengguna "Benar, kerjakan"): lengkungan dan navbar dikembalikan ke gaya mockup awal (tombol kapsul, isian 18 px, kartu 28 px, navbar 26 px dengan menu aktif 18 px selebar isinya). Radius kecil 6/10/16 px pada rancangan pertama dibatalkan. Tata letak, warna, tipografi, alur, dan logika tidak berubah.

### DEC-CHECKOUT-PREFLIGHT-20261226

Status: VERIFIED_LOCAL. Validasi konfigurasi checkout dipindahkan sebelum pembuatan attempt/dispatch, setelah ownership Booking diverifikasi. Kegagalan konfigurasi yang diketahui lokal harus mengembalikan galat eksplisit, bukan menciptakan UNKNOWN. MIDTRANS_ENABLED_PAYMENTS tetap kosong sesuai DEC-009/011/020; tidak mengasumsikan persetujuan aktivasi atau mereset transaksi ambigu. Tidak ada perubahan aturan bisnis maupun kontrak galat publik.

### DEC-BCA-SANDBOX-DEMO-20261226

Status: APPROVED (jawaban pengguna: "Aktifkan BCA VA Sandbox untuk pengujian"). Aktifkan bca_va hanya pada konfigurasi development lokal; pengguna telah diberi tahu konsekuensi pembatalan VA pending dapat menunggu expiry/rekonsiliasi manual sementara kursi tetap ditahan. Ini menggantikan blokir konfigurasi lokal sebelumnya untuk keperluan demo, tanpa mengubah proteksi pelepasan kursi atau menganggap gate DEC-020 lulus. Bukti checkout nyata 201 dan halaman Sandbox 200, booking uji dibatalkan sampai CANCELLED; tidak melakukan pembayaran. Transaksi lama UNKNOWN tidak direset atau diulang.

### DEC-SNAP-POPUP-STATUS-20261226

Status: VERIFIED_LOCAL; scope berdasarkan instruksi pengguna agar checkout tetap di aplikasi dan status setelah bayar/refresh benar. Snap JS Sandbox popup memakai public client key dan checkout.snap_token khusus owner eligible (kontrak PRD-05 diperbarui). Callback tidak menjadi bukti bayar. Worker status read-only ke provider, batch/cursor/interval terbatas, memakai pipeline verifikasi fakta/delivery existing agar development tidak bergantung pada webhook publik. Tidak mengubah deadline, release safety atau aturan finalisasi; tidak menyatakan gate DEC-020 lulus. Bukti: pembayaran pengguna settlement menjadi CONFIRMED/ISSUED, 43 frontend + 11 Payment test, lint dan build lulus. Visual popup asli masih menunggu uji pengguna.

### DEC-030 - rancangan frontend admin

Status: scope perancangan APPROVED (instruksi pengguna 2026-12-26 "kamu bisa rancang dulu untuk dari sisi admin"); isi desain, D-A01 sampai D-A04, dan pelaksanaan fase A00 APPROVED (instruksi pengguna 2026-12-26 "Setujui, mulai A00").

1. Mockup `docs/mockup/admin/` dan spesifikasi `docs/prd/10-frontend-admin.md`. Backend, database, dan kontrak API tidak berubah.
2. Gaya mengikuti DEC-029; navigasi memakai sidebar sesuai permintaan pengguna.
3. Jadwal disajikan sebagai papan armada dengan pratinjau bentrok. Peringatan lokasi armada hanya saran, bukan aturan bisnis baru.
4. Sepuluh celah backend dicatat sebagai G-01 sampai G-10 dan tidak ditiru. Temuan baru: tidak ada kode yang mengubah kasus pembayaran menjadi `RESOLVED`.

### DEC-031 - menu Laporan PDF pada rancangan admin

Status: penambahan menu dan mockup APPROVED (instruksi pengguna 2026-12-26 "Tambahkan satu lagi yaitu menu laporan ... bulanan, atau tahunan dalam pdf"); rincian desain dan D-A05 APPROVED (instruksi pengguna 2026-12-26 "Setujui, mulai A00"). Dibangun pada fase A04.

1. Laporan bulanan dan tahunan disusun dari PUB-46 dan PUB-18 yang sudah ada. Backend tidak berubah.
2. D-A05: PDF dibuat lewat cetak browser agar tanpa dependensi baru dan pratinjau sama dengan hasilnya.
3. Periode berjalan dibandingkan dengan jumlah hari yang sama; laporan yang datanya tidak lengkap tidak dapat dijadikan PDF; tanpa data pribadi pelanggan.
4. Celah baru G-11 (pembayaran per rute) dan pembaruan G-06 (deret waktu). Tahapan menjadi A00 sampai A05.

### DEC-032 - isi `packages/ui` dan perilaku A00

Status: APPROVED (instruksi pengguna 2026-12-26 "Setujui A00, mulai A01"). Pelaksanaan D-A01 sampai D-A03. Backend, database, dan kontrak API tidak berubah; tidak ada pustaka baru.

1. Selain token dan komponen dasar, `packages/ui` memuat klien API, siklus sesi (pulihkan, masuk, kedaluwarsa, keluar), dan format tanggal/uang. Alasannya, penanganan token tidak boleh ditulis dua kali dan berbeda. Rute, pesan galat khusus, kunci sesi, dan peran tetap ditentukan tiap aplikasi.
2. `packages/ui` tidak memakai GSAP atau Lenis. Aplikasi pelanggan memberikan pengendali gulirnya kepada dialog lewat `PageScrollContext`.
3. Layar yang tahapnya belum dikerjakan menampilkan "Layar ini belum tersedia", bukan contoh data.
4. Angka kasus terbuka pada menu Pembayaran ditunda ke A03, bersama layar yang dibukanya.

### DEC-033 - perilaku A01

Status: APPROVED (instruksi pengguna 2026-12-26 "lanjut mulai A02"). Backend, database, dan kontrak API tidak berubah; tidak ada pustaka baru.

1. Penyunting denah menyimpan nomor petak sebagai `sort_order`, sehingga kursi yang dihapus menyisakan celah. Halaman pilih kursi pelanggan membaca aturan yang sama (`packages/ui`, `placeSeats`). Sebelumnya kursi ditata berurutan, jadi satu kursi terhapus menggeser semua kursi setelahnya. Denah dengan urutan rapat tampil sama seperti sebelumnya. Denah berurutan renggang di bawah 100 (mis. 10, 20, 30) kini tampil bercelah.
2. Label kursi baru meneruskan pola armada (`A31` setelah `A30`); selain itu nomor baris dan huruf (`9A`).
3. Nama dan denah armada disimpan dengan satu tombol tetapi dua permintaan (PUB-11, PUB-12). Bila yang kedua gagal, nama tetap tersimpan dan hanya denah yang perlu disimpan lagi.
4. Tambah armada dan rute tidak punya Idempotency-Key. Bila jawaban server hilang, admin diminta memeriksa daftar; permintaan tidak diulang otomatis (PRD-05 §3.5).

### DEC-034 - perilaku A02

Status: APPROVED (instruksi pengguna 2026-12-26 "Lanjut mulai A03, kerjakan dengan baik dan sesuai.") Backend, database, dan kontrak API tidak berubah; tidak ada pustaka baru.

1. `meta.pagination.has_more` (Transport, User) dan `meta.has_more` (Aggregation, PRD-05 §3) sama-sama diterima klien admin. Tanpa ini daftar A01 berhenti di 20 baris pertama dan papan di 100 jadwal pertama. Menyeragamkan backend ke PRD-05 memerlukan persetujuan tersendiri karena uji Phase 03 memeriksa bentuk yang sekarang.
2. Bentrok dan kota terakhir armada dihitung dari jadwal armada itu 30 hari ke belakang. Armada yang menganggur lebih lama tidak diberi saran lokasi. Papan mengambil data 7 hari sebelum rentang yang tampil; perjalanan yang lebih lama dari 7 hari tidak akan terlihat di papan, tetapi tetap ada di daftar.
3. Daftar dimulai dari tanggal pilihan (bawaan hari ini), karena PUB-18 hanya mengurutkan dari yang terlama. Status "Dibatalkan" hanya dapat dipilih di daftar; papan tidak menampilkan jadwal batal.
4. Armada nonaktif tetap mendapat lajur selama masih punya perjalanan pada rentang yang tampil.
5. Waktu dipilih per 15 menit. Mengubah waktu berangkat ikut menggeser waktu tiba dengan lama perjalanan yang sama.
6. Simpan dan Terbitkan ditahan bila pemeriksaan di layar menemukan masalah yang pasti. Bila pemeriksaannya sendiri gagal dimuat, tombol tetap aktif dan server yang memutuskan.
7. Kode dan label status pesanan dipindah ke `packages/ui` supaya pelanggan dan admin melihat kode yang sama.
8. Tooltip baru dibuat saat disorot. Sebelumnya kotak tak terlihatnya dihitung sebagai isi dan memunculkan bilah gulir horizontal pada dialog di Windows.

### DEC-035 - perilaku A03

Status: APPROVED (instruksi pengguna 2026-12-26 "Setujui, perbaiki kasus"; butir 1 lebih dulu lewat jawaban "Perbaiki"). Tidak ada pustaka baru, dan kontrak API serta database tidak berubah.

1. Aggregation Service mengubah `from`/`to` (tanggal WIB) menjadi instan UTC sebelum memanggil INT-19. Sebelumnya setiap saringan tanggal pada PUB-43 dan PUB-45 dijawab 503.
2. Pesanan dan Transaksi dibuka dengan 7 hari terakhir (mockup Pesanan: hari ini). Kasus dibuka tanpa batas tanggal supaya kasus lama tidak luput.
3. Kolom "Referensi" pada mockup Transaksi dihapus karena nomor order Midtrans adalah `BKG-` diikuti ID pesanan. Nomor lengkapnya ada di rincian. Kolom "Dibuat" diganti "Batas bayar" (G-13), dan ada saringan status.
4. Rincian adalah panel di atas daftarnya dengan alamat sendiri (`/pesanan/:id`, `/pembayaran/transaksi/:id`, `/pembayaran/kasus/:id`). Saringan, halaman, dan posisi gulir daftar tetap saat panel ditutup.
5. Angka di menu Pembayaran menghitung kasus OPEN dan NEEDS_REVIEW, paling banyak "99+", dan diperbarui saat masuk atau keluar dari layar itu. Bila gagal dimuat, angkanya tidak ditampilkan.
6. Riwayat pesanan hanya memuat kejadian yang waktunya ada di API. Waktu penutupan memakai `updated_at` karena nilai itu hanya berubah bersama status pesanan.
7. Celah G-14 (pesanan bermasalah tidak menjadi kasus) diperbaiki lewat DEC-036. G-15 (batas baris) dicatat dan belum diperbaiki; perlu persetujuan perubahan backend.

### DEC-036 - pesanan bermasalah dilaporkan sebagai kasus (INT-33)

Status: APPROVED (instruksi pengguna 2026-12-26 "Setujui, perbaiki kasus", lalu "Setujui, mulai A04" untuk rinciannya). Kontrak API dan skema database tidak berubah; jenis pekerjaan `RECONCILE_BOOKING` sudah ada di skema tetapi belum dipakai.

1. Pemindaian berkala Booking Service (`RECOVERY_DEADLINE_SCAN_MS`, bawaan 30 detik) mencari pesanan `PAYMENT_EXCEPTION` tanpa `payment_case_id` dan membuat satu pekerjaan per pesanan. Satu jalur ini mencakup semua penyebab dan juga pesanan lama, jadi kasus muncul paling lambat sekitar 32 detik kemudian selama antrean tidak penuh.
2. Selama Payment Service tidak dapat dihubungi, pekerjaan terus diulang (jeda paling lama 60 detik) dan tidak berhenti pada batas percobaan otomatis, sesuai PRD-05 §14.4. Penolakan pasti berstatus `NEEDS_REVIEW` di `recovery_jobs`.
3. Kode penolakan Transport `RESERVATION_NOT_HELD` dan `RESERVATION_NOT_FOUND` dilaporkan sebagai `SEAT_OWNERSHIP_LOST` (PRD-02). Kode tanpa padanan, misalnya `PAYMENT_FACT_INVALID`, tidak ditebak dan masuk `NEEDS_REVIEW`.
4. Menautkan kasus tidak mengubah `updated_at` dan `state_version`, karena keduanya menandai perubahan status pesanan.

### DEC-037 - perilaku A04

Status: APPROVED (instruksi pengguna 2026-12-26 "Setujui, mulai A05"). Backend, database, dan kontrak API tidak berubah; tidak ada pustaka baru.

1. Laporan dua halaman untuk operasional biasa, misalnya 5 rute dan 5 armada. Bila rute atau armadanya banyak, tabel berlanjut ke halaman berikutnya tanpa memotong baris, dan baris Jumlah hanya di bagian terakhir. Tidak ada baris yang disembunyikan (AD-14 diperjelas).
2. Kode rute diambil dari PUB-14 karena PUB-18 tidak memuatnya. Kode membedakan dua rute dengan kota yang sama. Bila permintaan ini gagal, laporan dianggap belum lengkap (AD-15).
3. Laporan dibuka pada bulan terakhir yang sudah selesai. Periode tersimpan di alamat (`?bulan=2026-11`, `?tahun=2026`); tahun paling awal 2020.
4. Kasus terbuka dan pembayaran tanpa waktu pasti adalah keadaan saat laporan dibuat, jadi tidak dijumlahkan antarhari.
5. Laporan periode yang sudah berakhir disimpan bersama jam pembuatannya. Tombol muat ulang membuatnya lagi, karena check-in atau pembayaran dapat tercatat belakangan.
6. "Perlu ditangani" memuat draf yang berangkat dalam 36 jam dan tiga kasus terbaru, lalu tautan ke semua kasus. Kasus belum dapat ditutup (G-01), jadi tanpa batas ini daftarnya akan terus memanjang.
7. "Kursi terjual" diberi keterangan "Menurut waktu berangkat". Mockup menulis jumlah jadwal, tetapi angka itu di PUB-46 ikut menghitung draf dan jadwal batal.

### DEC-038 - perilaku A05

Status: APPROVED (instruksi pengguna 2026-12-26 "Setujui A05", jawaban atas "Setujui A05 dan DEC-038?"). Backend, database, dan kontrak API tidak berubah; tidak ada pustaka baru.

1. Dua menit sebelum sesi berakhir muncul pengingat di atas layar, juga saat formulir terbuka. Isian yang belum disimpan tetap hilang ketika sesi berakhir; menyimpannya di browser tidak dilakukan karena dapat memuat data pribadi.
2. Bila server tidak menjawab saat halaman dimuat ulang, layar Masuk menyebutkan alasannya. Sebelumnya layar itu muncul tanpa penjelasan. Perubahan ada di `packages/ui`, jadi berlaku juga di aplikasi pelanggan.
3. Tautan "Langsung ke isi" menjadi perhentian Tab pertama di konsol.
4. Pada mode kontras tinggi, keadaan yang hanya dibedakan warna (menu aktif, kursi terisi, garis jam sekarang, batang keterisian) memakai warna sistem. Kertas laporan mempertahankan warnanya supaya sama dengan PDF.
5. Nilai pada kotak pilihan membungkus ke baris berikutnya, tidak dipotong dengan titik-titik.
6. Sel kalender tetap 39 x 44 px pada lebar 320 px dengan bilah gulir klasik. Tujuh sel 44 px tidak muat di sana; ukuran ini masih di atas batas WCAG 2.2 AA (24 px).

### DEC-039 - kartu sejajar, garis rute, dan tukar arah

Status: APPROVED (pengguna 2026-12-26: "Setuju"); dasarnya permintaan pengguna 2026-12-26 (kartu berdampingan sama tinggi, garis penghubung asal dan tujuan, tukar kota setelah hasil tampil). Backend, database, dan kontrak API tidak berubah; tidak ada pustaka baru.

1. Kartu berdampingan di Ringkasan, detail jadwal, Armada, form jadwal, dan Laporan sama tinggi. Pesan kosong atau gagal ditata di dalam kartunya.
2. Susunan yang berubah supaya tingginya wajar: "Status pesanan dibuat" menjadi pita selebar halaman di Ringkasan, dan pesanan pada detail jadwal selebar halaman. Pada draf, Petugas berada di samping ringkasan dan syarat terbit di samping denah. Jadwal yang sudah berangkat, selesai, atau batal memakai keterangan singkat, bukan kartu Status.
3. Garis putus-putus menghubungkan titik asal dan tujuan pada pencarian pelanggan (isian bertumpuk) dan pada formulir rute admin.
4. Tombol tukar di layar hasil mengganti alamat, jadi tombol kembali tetap menuju layar cari. Arah yang baru ikut disimpan di pencarian terakhir.
5. Laporan yang sudah jadi tidak disamakan tingginya karena kertas A4 memiliki ukuran tetap.

### DEC-040 - sesi 8 jam, langsung ke Masuk saat habis, isian tidak terisi otomatis

Status: APPROVED (pengguna 2026-12-26: "Setuju"). Dasarnya permintaan pengguna 2026-12-26: masa aktif sesi lebih panjang, saat habis langsung ke halaman login, dan isian tidak otomatis terisi. Angka 8 jam dipilih saat pengerjaan (satu giliran kerja). Mengubah SEC-D01, AU-D04, dan GW-D02 yang semula 15 menit (900 detik). Tidak ada perubahan database, endpoint, atau pustaka.

1. Access JWT berlaku 8 jam (28800 detik), untuk semua peran. Pemeriksa token menolak masa berlaku di atas 8 jam; `ACCESS_JWT_TTL_SECONDS` boleh dipendekkan sampai 900. Tetap tanpa refresh token, dan token tetap hilang saat tab ditutup.
2. Risiko yang diterima: token yang dicuri dapat dipakai sampai 8 jam, bukan 15 menit. Akun yang dinonaktifkan tetap ditolak pada permintaan berikutnya karena status akun diperiksa setiap kali (SEC-D05).
3. Saat sesi habis, kedua aplikasi langsung membuka halaman Masuk, termasuk dari layar pelanggan yang boleh dibuka tamu dan setelah perangkat bangun dari tidur. Draf pesanan dihapus seperti saat keluar, karena memuat nama penumpang.
4. Email dan kata sandi di Masuk dan Daftar terkunci sampai disentuh. `autocomplete="off"` diuji dan tidak mencegah Chromium mengisinya. Pengelola kata sandi tidak dimatikan.
5. Peringatan dua menit sebelum sesi admin habis (AD-22) semula dipertahankan, lalu dihapus atas permintaan pengguna 2026-12-26 ("hapus saja"). Isian formulir yang belum disimpan hilang saat sesi habis.
6. Tulisan "Sesi Anda berakhir" di halaman Masuk dihapus dari ketiga aplikasi atas permintaan pengguna 2026-12-26, karena menetap sampai halaman dimuat ulang. Tulisan "Server belum dapat dihubungi" tetap ada.

### DEC-041 - Pesanan dan Transaksi langsung terlihat dan selalu terbaru

Status: PROPOSED. Dasarnya laporan pengguna 2026-12-26: sudah ada dua pesanan, tetapi menu Pesanan di admin tidak menampilkannya. Backend, database, dan kontrak API tidak berubah.

1. Penyebab yang dapat ditiru: layar yang sudah terbuka tidak pernah memuat pesanan baru, dan saringan bawaan "7 hari terakhir" menyembunyikan pesanan lama. API sendiri lengkap.
2. Pesanan dan Transaksi dibuka dengan "Semua tanggal", terbaru lebih dulu. Mengubah nilai bawaan dari A03.
3. Daftar diperbarui tiap 30 detik selama layar terlihat, saat admin kembali ke jendela, dan saat menu yang sama diklik lagi. Pembaruan yang gagal tidak menghapus daftar yang sedang tampil. Pesanan juga punya tombol "Muat ulang".

### DEC-042 - rancangan aplikasi petugas

Status: APPROVED (instruksi pengguna 2026-12-26 "Setujui, mulai O00").

1. Aplikasi terpisah `apps/web-operator`, port 5175, dirancang untuk ponsel dahulu (PRD-11).
2. Satu endpoint baca baru, PUB-48 `GET /operator/schedules`, di Transport Service. Tanpa perubahan database.
3. Memindai hanya memeriksa; penumpang tercatat naik setelah dikonfirmasi petugas.
4. Pembaca QR `jsqr` 1.4.0. Cadangannya foto QR, bukan nomor tiket, karena server hanya menerima isi QR.
5. Teks PRD-05 tentang hasil pindai tidak sah disesuaikan dengan kode (PRD-11 GO-03).

### DEC-043 - perilaku O00

Status: APPROVED (instruksi pengguna 2026-12-26 "Setujui, mulai O01").

1. PUB-48 memakai waktu lengkap pada `from`/`to` seperti PUB-18, bukan tanggal WIB seperti draf PRD-11. Aplikasi mengirim awal hari ini WIB.
2. Baris tugas belum dapat diklik dan tombol "Mulai pindai" serta jumlah penumpang naik belum tampil, karena layar tujuannya baru dibuat pada O01. Tidak ada tombol yang menuju layar kosong.
3. Penjaga peran Transport Service dijadikan satu fungsi untuk ADMIN dan OPERATOR; status akun tetap diperiksa ke User Service pada setiap permintaan.
4. `useForm`, `useNow`, `useLiveRefresh`, dan pengambilan daftar berhalaman dipindah dari `web-admin` ke `packages/ui` karena kini dipakai dua aplikasi. Tidak ada pustaka baru pada O00.

### DEC-044 - perilaku O01

Status: APPROVED (instruksi pengguna 2026-12-26 "Setujui, mulai O02").

1. `jsqr` 1.4.0 dipasang dengan versi tetap di `web-operator` dan baru diunduh browser saat memindai (47 kB gzip).
2. QR yang bukan 43 karakter e-ticket dijawab "Bukan e-ticket" tanpa permintaan ke server, supaya batas 60 pindai per menit tidak habis.
3. Bila konfirmasi ditolak server, tiket diperiksa ulang sekali supaya layar menampilkan keadaan terbaru, misalnya sudah dicatat petugas lain.
4. Hasil yang belum pasti tercatat tetap dapat dicoba lagi setelah jam check-in habis; server mengenali kuncinya.
5. Tugas dimuat di rangka aplikasi, sehingga penugasan yang dicabut menutup layar jadwal dan mematikan kamera paling lambat 30 detik kemudian.
