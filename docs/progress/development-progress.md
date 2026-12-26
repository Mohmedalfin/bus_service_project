# Development Progress

| Phase | Document | Status | Notes |
|---|---|---|---|
| 00 | `00-project-initialization.md` | READY_FOR_REVIEW | Monorepo npm workspaces, `express@5.3.0`, `dotenv@16.4.7`, `eslint@8.57.1`, `package-lock.json`, `.nvmrc` (`18.8.0`), `.eslintrc.cjs`, hardened `.gitignore`, per-app `.env.example` (PRD-06 §10), `@travel-booking/shared-utils`, 9 Express scaffolds, `README.md` runbook, secret scan CLEAN + `npm ci`, `lint`, `test` (11/11), `test:smoke` (9/9) PASS |
| 01 | `01-database-foundation.md` | READY_FOR_REVIEW | MySQL 8.0.30 Laragon terverifikasi (InnoDB, UTC `+00:00`, `READ-COMMITTED`, `CHECK` enforced, `SKIP LOCKED` aktif). 5 schema dev (32 tabel) + 5 schema test `*_db_test` (32 tabel) = 64 tabel terverifikasi; 20 akun terisolasi (`*_app`, `*_migrator`) dengan table-level grants; `db:verify` `allOk: true` (dev & test); synthetic seeds idempotent; `npm run test:db` 5/5 PASS; `lint` & `npm test` 12/12 PASS |
| 02 | `02-api-gateway-foundation.md` | READY_FOR_REVIEW | 47 explicit PUB routes (`public-registry.js`), `jsonwebtoken@9.0.3` RS256 Access JWT verifier + reusable Service/Actor JWS primitives (`packages/shared-utils/src/security/`), strict path/header/JSON/body/query guards, bounded rate limiter, exact CORS, safe fixed-origin proxy (timeouts/no-retry/no-redirect/Location/webhook raw bytes), Postman smoke templates, `lint` PASS, `npm test` 16/16 PASS, `test:smoke` 9/9 PASS |
| 03 | `03-auth-and-user-service.md` | APPROVED | `auth-service` stateless (`PUB-01`/`PUB-02`, RS256 `at+jwt` 900s, zero DB/mysql2, signed fixed-origin `user.client.js`, key rotation & restart terverifikasi) & `user-service` persistence (`PUB-03`–`PUB-07`, `INT-01`–`INT-03`, Argon2id `m=19456,t=2,p=1` avg `28.5ms` / RSS `31.1→31.7 MiB`, max concurrency `4`, per-account rate limit `5/min`, conditional rehash, atomic idempotency + audit + sorted UUID lock, least-privilege `user_test_app`). `npm run keys:dev`, `postman/auth-and-user.postman_collection.json`, `lint` PASS, `npm test` 18/18 PASS, `test:smoke` 9/9 PASS, `npm run test:db` 6/6 PASS (termasuk live Gateway+Auth+User+`user_db_test` E2E) |
| 04 | `04-transport-service.md` | APPROVED | `transport-service` (`:3003`, pemilik tunggal `transport_db`, tanpa dependency npm baru): 18 public admin routes (`PUB-08`–`PUB-25`) & 11 internal routes (`INT-04`–`INT-14`), verifikasi `INT-03` aktif ke `user-service`, lock order PRD-04 (`fleets → routes → schedules → reservations → schedule_seats`), pencegahan overlap armada `[departure, arrival)`, snapshot jadwal & layout imutabel pasca-publish, RD-D09 fail-closed untuk pembatalan `PUBLISHED`, lifecycle worker (`PUBLISHED→DEPARTED→COMPLETED` tanpa auto-release hold), proyeksi WIB-to-UTC & metrik, serta `HOLD`/`FINALIZE`/`RELEASE` atomik + receipt imutabel. `lint` PASS, `npm test` 19/19 PASS, `test:smoke` 9/9 PASS, live `phase04-transport.test.js` PASS (Gateway+Auth+User+Transport+`transport_db_test`) |
| 05 | `05-booking-service.md` | APPROVED | `booking-service` (`:3004`, pemilik tunggal `booking_db`, tanpa dependency npm baru): 3 public routes (`PUB-29`–`PUB-31`) & 6 internal routes (`INT-15`–`INT-20`), durable `CREATING` intent + `HOLD` atomik melalui `transport-service` nyata (`INT-07`/`08`/`09`/`10`/`11`) & `user-service` (`INT-03`), idempotency per customer dengan canonical fingerprint, state machine guard + `state_version`, fail-closed cancel/expiry (`202 CLOSING`, `PAYMENT_ENABLED=false`/`TICKET_ENABLED=false`), `INT-16` payment inbox deduplikasi, `recovery_jobs` worker dengan `FOR UPDATE SKIP LOCKED` & lease fencing. `lint` PASS, `npm test` 20/20 PASS, `test:smoke` 9/9 PASS, live `phase05-booking.test.js` PASS (Gateway+Auth+User+Transport+Booking+`*_db_test`) |
| 06 | `06-payment-service.md` | BLOCKED | Alur webhook Sandbox nyata sampai CONFIRMED/SOLD/ISSUED sudah PASS. Adapter penutupan sesi ditambahkan; pembatalan sebelum pemilihan metode PASS, gate sesudah pemilihan metode belum dituntaskan. Bukti historis terpisah dari approval. |
| 07 | `07-ticket-service.md` | BLOCKED | Implementasi dan E2E lokal/Sandbox nyata PASS: dua tiket, replay issuance/receipt, ownership, check-in paralel/replay dan proyeksi. Checkpoint penuh masih mengikuti gate Phase 06 dan review; belum APPROVED. |
| 08 | `08-aggregation-service.md` | READY_FOR_REVIEW | Delapan Gateway GET, 14 scope baca, tanpa DB/provider; strict DTO, ownership-first detail, dashboard partial/null, assigned manifest, budget 5s dan cancellation. Lint PASS, unit/contract 62/62, DB/integrasi 18/18, E2E Sandbox nyata dengan pembacaan Aggregation PASS. Laporan: `phase08-aggregation-report.md`. |
| 09 | `09-integration-and-testing.md` | APPROVED (dengan deviasi tercatat) | Disetujui eksplisit oleh pengguna pada 2026-12-19 ("Setujui Phase 09"), dengan deviasi dan penundaan di `phase09-traceability.md`: E2E-04/05 provider nyata, fault matrix lanjutan, ledger per ID, SEC-T penuh, batas WIB; diuji ulang setelah frontend terpasang. Tiga keputusan perilaku disetujui kemudian sebagai DEC-016/017/018 (cancel terbukti konvergen ke `CANCELLED` ~4 dtk). |
| 10 | `10-final-audit.md` | APPROVED | `docs/progress/phase10-final-audit.md` |

## Setup device lokal - 2026-12-19

MySQL 8.0.30: lima schema dev dan lima schema test dibuat dari kondisi belum ada; migration, grant runtime, dan seed dev dijalankan. `db:verify` dev/test: `allOk: true`, masing-masing 32 tabel. Node 24.12.0 / npm 11.6.2: `npm ci`, lint, unit test (50/50), dan smoke test (9/9) PASS. Test database: Phase 03-06 PASS, keseluruhan dihentikan karena tidak selesai; belum dapat dinyatakan lulus. Sembilan service start; payment readiness menunggu kredensial Midtrans Sandbox, aggregation masih scaffold. Status fase tidak berubah.

## Verifikasi Payment dan Ticket - 2026-12-19

Kredensial Sandbox dipindahkan dari template root ke `.env` lokal Payment; template dikosongkan. Tidak ada secret dimasukkan ke laporan. Payment dan Ticket readiness pada proses verifikasi terisolasi: 200. Runtime lama perlu restart. Lint PASS; unit test 50/50 PASS; database/integration test 17/17 PASS termasuk Phase 03-07. Pengujian terisolasi Phase 07 tambahan untuk issuance replay dan receipt juga PASS. Hasil ini menggantikan keterbatasan test database yang sebelumnya tidak selesai, tetapi tidak memenuhi seluruh gate provider nyata.

Probe merchant Sandbox: GET status order acak terautentikasi, checkout sintetis BCA VA berhasil dibuat. Sebelum pemilihan metode, GET status memberikan provider 404 dan cancel Core API tidak membuktikan terminal/nonpayable. Sesi probe berhasil dibatalkan menggunakan Snap session cancellation dengan Basic authentication (HTTP 200, `canceled_at`). Tidak ada pembayaran nyata atau simulasi settlement dilakukan. `MIDTRANS_ENABLED_PAYMENTS` tetap kosong sampai capability penutupan diselesaikan. Pengguna mengonfirmasi belum ada URL HTTPS webhook. Rincian: `docs/progress/payment-ticket-verification-2026-12-19.md`. Phase 08 tidak dimulai.

## Phase 08 - 2026-12-19

Implementasi sesuai instruksi eksplisit pengguna; status persetujuan fase sebelumnya tidak dinaikkan otomatis. Delapan endpoint tersedia dan diuji dengan Gateway/owner nyata, termasuk data dari webhook Midtrans Sandbox. Validasi final: lint PASS; unit/contract 62/62 PASS; database/integrasi 18/18 PASS; live Sandbox Aggregation PASS. Kunci dan `.env` lokal disiapkan, tanpa migration atau dependency baru. Restart seluruh service development untuk memuat registry/Gateway/kode baru. Tunnel dan proses verifikasi ditutup. Rincian serta batasan ada di `docs/progress/phase08-aggregation-report.md`. Phase 09 NOT_STARTED.

## Phase 09 - 2026-12-19 (IN_PROGRESS)

Dieksekusi dari sesi cloud tanpa MySQL dan tanpa kredensial Midtrans Sandbox (MySQL Laragon dan `.env` Payment hanya ada di perangkat lokal pengguna).

| Pemeriksaan | Hasil | Bukti |
|---|---|---|
| INTG-01 audit baseline: `npm ci`, lint | PASS | exit 0 |
| Unit test (`npm test`, tanpa DB) | PASS 62/62 | `scripts/run-tests.js` |
| INTG-04 paritas registry: 47 PUB (id/method/path) vs PRD-05 dan Gateway | PASS | `tests/contract/route-registry.test.js` |
| INTG-04 paritas registry: 33 INT (termasuk INT-33), tiap ID satu implementasi, jumlah per owner 3/11/6/6/7 | PASS | idem |
| Inkonsistensi nomor dokumen (`docs/implemen/10-integration-and-testing.md` vs ledger `09-...`) | Dicatat, tidak diubah | — |
| INTG-02 start 9 proses + 5 schema, INTG-05 E2E-01 Sandbox, INTG-06 race/recovery, INTG-07 security, INTG-08 restore/time-money, INTG-09 performa, INTG-10 Postman gabungan | NOT RUN | Butuh MySQL dan kredensial Sandbox; jalankan di perangkat lokal |

Catatan: tes registry hanya membuktikan paritas statis, bukan perilaku HTTP, otorisasi atau efek state. Phase 09 tidak boleh READY_FOR_REVIEW sebelum seluruh E2E wajib PASS.

### Phase 09 - lanjutan: MySQL lokal di sesi cloud (2026-12-19)

MySQL 8.0.46 (apt Ubuntu) dipasang di container sesi atas permintaan pengguna; instance baru dan kosong, hanya untuk pengujian. Konfigurasi: UTC `+00:00`, `READ-COMMITTED`, `default_authentication_plugin=mysql_native_password` (akun `*_app`/`*_migrator` dengan `caching_sha2_password` ditolak driver tanpa TLS: `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED`; tidak ada kode project diubah). Satu provisioning awal gagal karena plugin tersebut; schema/akun milik project pada instance sendiri itu di-drop dan dibuat ulang.

| Pemeriksaan | Hasil | Bukti |
|---|---|---|
| `db:preflight` | PASS | instance kosong, InnoDB, UTC, READ-COMMITTED |
| provision + migrate + grant-runtime dev/test | PASS | 5+5 schema, 64 tabel |
| `db:seed --env=dev`, `db:verify` dev/test | PASS | `allOk: true` keduanya |
| `npm run test:db` | PASS 18/18 | isolasi, migration, seed, transaksi, phase03-08 |
| `npm run test:smoke` | PASS 9/9 | live 200, ready 503, unknown 404 |
| E2E-01 Sandbox nyata | NOT RUN | tidak ada kredensial Midtrans di sesi cloud |
| E2E-02..10, race/recovery, security, restore, performa, Postman gabungan | NOT RUN | suite belum ditulis/dijalankan |

### Phase 09 - suite E2E (2026-12-19, IN_PROGRESS)

Perintah: `npm run test:e2e` (proses nyata 9 service via `tests/helpers/stack.js`, MySQL nyata, tanpa provider) dan `npm run test:perf` (opt-in). Catatan lingkungan: service hanya menerima schema kanonik `*_db`, sehingga E2E memakai schema dev pada instance MySQL sekali-pakai di sesi cloud; fixture memakai namespace unik per run (`*.<ns>@e2e.example.test`). Payment memakai placeholder non-fungsional (tanpa kredensial Midtrans).

| ID | Pemeriksaan | Hasil | Bukti |
|---|---|---|---|
| INTG-AC01 | 9 proses ready=200 pada port 3000-3008 | PASS | `phase09-core.e2e.js` |
| E2E-01 (sebagian) | admin buat+publish → search tamu → peta kursi; batas hari UTC half-open | PASS | idem |
| E2E-02 | 3 pembeli paralel, kursi sama, 3 ronde: tepat 1 sukses (201), 2 lainnya 409 `SEAT_UNAVAILABLE`; hold multi-kursi all-or-nothing | PASS | idem |
| E2E-03 / E2E-10 | replay idempotent (200, id & `expires_at` sama), key sama payload beda → 409, total IDR integer eksak, hold 900 dtk, harga klien basi → 409 `PRICE_CHANGED`, booking tercatat sekali | PASS | idem |
| E2E-07 (subset) | 401 tanpa token, 403 role salah, header palsu diabaikan, JWT `alg:none`/tamper ditolak, `/internal/v1` tidak terjangkau (404/400), booking milik lain 404, webhook signature palsu 401 | PASS | idem |
| Cancel tanpa fence Payment | 202 `CLOSING`, kursi TIDAK dilepas (fail-closed) | PASS (perilaku sesuai desain) | idem |
| E2E-08 (subset) | Transport mati → search 5xx envelope tanpa data palsu/detail internal; pulih setelah restart | PASS | idem |
| E2E-06 (subset) | restart Booking: status tetap `PENDING_PAYMENT`, replay idempotent sama | PASS | idem |
| E2E-09 | migration replay `--env=test` no-op (32 tabel); dump→restore 5 schema ke `restore_check_*` terisolasi: tabel & jumlah baris identik | PASS | `phase09-restore.e2e.js` |
| INTG-09 | 100 jadwal, 20 konkuren, batas Aggregation :3008; p95 search 51.3 ms, detail 41.3 ms, kursi 43.1 ms, error 0 (150 sampel/endpoint, 30 warm-up) | PASS terhadap target usulan 1000 ms, sampel kecil | `npm run test:perf` |
| Regresi | lint PASS; `npm test` 66/66; `test:db` 18/18 | PASS | — |

Temuan/observasi (bukan perubahan kode):
1. `INTERNAL_RATE_LIMIT=240/min` membatasi throughput baca Aggregation→owner; pada 400 sampel/endpoint terjadi 50% error. Ukuran sampel performa sengaja < 240/menit dan error_rate selalu dilaporkan. Penulisan admin yang terlalu cepat memunculkan 503 `UPSTREAM_UNAVAILABLE` dari Transport (limit lookup identitas User); perlu keputusan apakah limit/pemetaan error disetujui (terkait RD-D06/RD-D12).
2. Gateway: `search` 60/mnt/IP dan `login` 10/mnt/IP membatasi uji beban melalui Gateway; performa diukur di batas Aggregation.
3. Aggregation :3008 menjawab route baca publik langsung (terikat 127.0.0.1); perlu dikonfirmasi sebagai perilaku yang diterima.
4. Cancel tanpa fence Payment tetap `CLOSING` dan kursi tertahan sampai Payment menutup (terkait Phase 06 BLOCKED, RD-D09/RD-D10).

NOT RUN: E2E-01 sisi pembayaran/tiket/check-in dan E2E-04/05 (butuh kredensial Midtrans Sandbox + ingress HTTPS), webhook nyata, fault matrix penuh (lost response setelah commit di tiap batas owner), assertion HTTP positif/negatif per 80 route, batas WIB, Postman gabungan (INTG-10), evidence keamanan lengkap (SEC-T). Phase 09 belum boleh READY_FOR_REVIEW.

### Phase 09 - bukti Sandbox nyata (dijalankan pengguna di perangkat lokal, 2026-12-19)

Perintah: `RUN_MIDTRANS_SANDBOX=1 MIDTRANS_NOTIFICATION_URL=<tunnel HTTPS sementara>/api/v1/webhooks/midtrans node --test tests/database/phase07-ticket.test.js`. Hasil yang dilaporkan pengguna dari terminalnya: `tests 1, pass 1, fail 0` (durasi ~48 dtk), pembayaran diselesaikan lewat simulator bank resmi Midtrans Sandbox. Saya tidak menjalankan ini sendiri; hasil bersumber dari output yang ditempel pengguna dan pembacaan kode test.

| ID | Pemeriksaan (assertion di kode test) | Hasil |
|---|---|---|
| E2E-01 (pembayaran → tiket → check-in) | checkout Snap Sandbox nyata Rp300.000 (2 kursi), booking `CONFIRMED` + `ISSUED`, 2 tiket, check-in paralel/replay, proyeksi | PASS (dilaporkan pengguna) |
| Notifikasi provider nyata | test mensyaratkan `provider_observations` terverifikasi dari webhook > 0 sebelum lanjut | PASS (dilaporkan pengguna) |
| E2E-04 (race expiry vs init, pembayaran terlambat) | tidak dicakup test ini | NOT RUN |
| E2E-05 (webhook duplikat/out-of-order nyata) | test live tidak mengirim ulang/mengacak notifikasi nyata; signature palsu sudah PASS di E2E sesi cloud | NOT RUN (sebagian) |

Catatan: layar sukses Midtrans di browser bukan bukti pembayaran sah; yang dihitung hanya observasi webhook terverifikasi server. Metode pembayaran dan order ID tidak dicatat. Keterbatasan: output lengkap test tidak dilampirkan, hanya ringkasan.

### Phase 09 - suite route dan fault (2026-12-19, IN_PROGRESS)

`npm run test:e2e`: 29/29 PASS (core 10, restore 6, routes 7, faults 6), proses nyata + MySQL nyata, tanpa provider. Lint PASS.

| ID | Pemeriksaan | Hasil | Bukti |
|---|---|---|---|
| INTG-AC02 (publik) | registry-driven, 41 route terlindungi: tanpa token 401; setiap role tidak berhak 403; role berhak sampai ke owner tanpa 401/403/5xx; 3 route OPTIONAL menjawab tanpa token tanpa 5xx; DELETE salah method dan 8 varian path (`//`, `%00`, `%252e`, `/api/v2`, dst.) tidak 2xx/5xx; PUB-38 menolak body kosong/palsu/JSON rusak | PASS | `phase09-routes.e2e.js` |
| INTG-AC02 (internal) | 33 route INT langsung ke owner: tanpa assertion dan dengan assertion sampah → 401/403 (deny by default) | PASS | idem |
| E2E-06 / INTG-06 | Auth mati: token lama tetap valid, login gagal tertutup, pulih; User mati: route berbasis identitas gagal tertutup, tidak ada hold bocor; Transport mati saat create: tidak melapor 201, replay key sama konvergen ke tepat 1 booking dan tepat 2 kursi tertahan; Payment mati: booking tetap `PENDING_PAYMENT`, hold tidak dilepas; Aggregation/Ticket/Validation mati tidak mengganggu endpoint milik Booking maupun pembuatan booking; invarian akhir jumlah kursi tertahan = jumlah kursi booking aktif | PASS | `phase09-faults.e2e.js` |

Batas yang jujur: pemeriksaan route positif hanya membuktikan routing dan tidak adanya 5xx untuk input kosong/ID acak, bukan efek bisnis tiap route (efek bisnis ada di suite core dan test owner `tests/database/phase03-08`). Success-path penuh untuk seluruh 80 route per ID belum dipetakan satu per satu ke ledger traceability.

NOT RUN: E2E-04 dan E2E-05 dengan provider nyata, kegagalan di tengah commit (lost response setelah commit di batas Payment/Ticket) dan restart saat recovery worker memproses job, batas waktu WIB, Postman gabungan (INTG-10), ledger traceability per source ID (INTG-AC09), evidence keamanan SEC-T penuh. Phase 09 belum boleh READY_FOR_REVIEW.

### Phase 09 - Postman gabungan (INTG-10, 2026-12-19)

Berkas: `postman/travel-booking.postman_collection.json` (v2.1, dihasilkan dari registry Gateway oleh `scripts/testing/build-postman.js`, gagal bila ada route tanpa request), `postman/local.postman_environment.example.json` (secret kosong), `postman/README.md`. Folder 00–09 mengikuti §6.10; pembayaran adalah langkah manual Sandbox dan tidak ada notifikasi provider palsu (satu-satunya webhook adalah yang dipalsukan dan harus 401).

| Pemeriksaan | Hasil | Bukti |
|---|---|---|
| Cakupan: 47/47 route publik punya request | PASS | generator |
| `newman run` terhadap 9 proses nyata + MySQL, tanpa provider | PASS: 65 request, 83 assertion, 0 gagal | newman (dipasang di luar repo, tidak jadi dependency) |
| Scan ekspor: tidak ada JWT, Bearer panjang, atau kunci Sandbox | PASS | grep |
| Langkah tiket (validate/check-in/QR) | SKIP otomatis sampai booking CONFIRMED | butuh pembayaran Sandbox manual |

Sebelum newman lulus ditemukan tiga cacat pada koleksi saya sendiri (variabel `:id` tidak terisi, rentang dashboard harus half-open `to` eksklusif, ID kosong untuk detail payment/case) dan sudah diperbaiki; bukan cacat kode service.

NOT RUN: jalannya folder 05–06 end-to-end lewat Postman dengan Sandbox nyata (E2E nyata sudah dibuktikan oleh test Phase 07 live), ledger traceability per source ID (INTG-AC09), E2E-04/05 nyata, batas WIB, evidence SEC-T penuh. Phase 09 belum READY_FOR_REVIEW.

## Frontend customer (PRD-09)

| Fase | Status | Bukti |
|---|---|---|
| F00 Scaffold | APPROVED (dasar: instruksi pengguna 2026-12-25 "next kita mulai dari F01"; pengguna dapat membatalkan) | `apps/web-customer/` — bagian F00 di bawah |
| F01 Klien API, Masuk/Daftar, sesi | APPROVED (dasar: instruksi pengguna 2026-12-25 "next kita mulai dari F02"; pengguna dapat membatalkan) | bagian F01 di bawah |
| F02 Beranda, Hasil, Pilih kursi (guest) | APPROVED (instruksi pengguna 2026-12-25 "Setujui, lanjut F03") | bagian F02 di bawah |
| F03 Penumpang, buat booking, hold + hitung mundur, batalkan | APPROVED (instruksi pengguna 2026-12-25 "Setujui, lanjut F04") | bagian F03 di bawah |
| F04 Bayar (Midtrans Sandbox), polling status, halaman terkonfirmasi | APPROVED (instruksi pengguna 2026-12-25 "Setujui, lanjut F05") | bagian F04 di bawah |
| F05 E-ticket + QR, riwayat, detail | APPROVED (instruksi pengguna 2026-12-25 "Setujui, lanjut F06") | bagian F05 di bawah |
| F06 Kondisi khusus, aksesibilitas, E2E, README/demo, audit akhir | APPROVED (instruksi pengguna 2026-12-25 "Setujui F06") | bagian F06 di bawah |

### F00 — hasil (2026-12-25)
- Workspace `apps/web-customer` (React 18.3.1, Vite 5.4.21, React Router 7.18.8, GSAP 3.15.1, Lenis 1.3.32, Vitest 2.1.9). Kerangka 10 layar mockup + rute daftar + 404, tema dari `tokens.css`, font Plus Jakarta Sans, `MotionProvider` (Lenis via ticker GSAP, mati saat reduced-motion), `PageTransition` GSAP, proxy dev `/api` → Gateway `:3000`. Layar masih placeholder; tidak ada panggilan API.
- Validasi: `npm run lint` PASS (16 file frontend, 0 error); `npm run web:test` PASS 17/17; `npm run web:build` PASS; `npm test` backend PASS 66/66; browser (Playwright, 390×844): render, navigasi klien, deep link, Lenis aktif / tidak aktif pada reduced-motion, proxy `/api/v1/trips` mencapai Gateway (503 envelope karena service lain sengaja tidak dijalankan); pindai `dist/` tanpa secret.
- `npm audit --omit=dev`: 0 kerentanan. Dependensi dev (vitest/vite 5/esbuild, jsdom/parse5, tinypool) memiliki advisori yang hanya memengaruhi server dev/test lokal; ditunda ke pembaruan toolchain (butuh Vite/Vitest mayor baru).
- Lisensi: Lenis MIT; GSAP "Standard 'no charge' license" (gsap.com/standard-license), perlu dibaca pengguna sebelum publikasi komersial.

### F01 — hasil (2026-12-25)
- **Klien API** (`src/api/client.js`): satu pintu fetch ke Gateway, envelope sukses `{data,meta}` dan galat `{error,meta}`, `ApiError` (status, code, details, request/correlation id, Retry-After), `X-Correlation-Id` per request, timeout 15 detik, `credentials: omit`, tanpa log token/body. Handler 401 hanya untuk token yang dikirim dengan kode `AUTH_REQUIRED`/`INVALID_TOKEN` (bukan `INVALID_CREDENTIALS`).
- **Sesi**: token + waktu kedaluwarsa di `sessionStorage` (D-F03), profil dimuat dari PUB-03 saat muat ulang, timer kedaluwarsa otomatis (15 menit), logout lokal, `RequireAuth` untuk fase berikutnya, tujuan kembali divalidasi (`safeReturnPath`, anti open-redirect). Akun non-pelanggan ditolak tanpa menyimpan token.
- **Layar**: 01 Welcome dan 10 Masuk/Daftar sesuai mockup. Daftar memakai `Idempotency-Key` (kunci sama untuk retry isian yang sama, kunci baru bila isian berubah) lalu masuk otomatis (register tidak mengembalikan token). Pesan galat dipetakan dari `error.code`; kesalahan validasi server ditempel ke field.
- Validasi: `npm run lint` PASS; `npm run web:test` PASS 68/68; `npm test` backend PASS 66/66; `npm run web:build` PASS; `npm audit --omit=dev` 0 kerentanan; pindai bundle tanpa secret. Browser (Playwright, backend nyata + MySQL, 390×844): 14/14 PASS — login salah (pesan generik), akun admin ditolak, validasi password pendek, daftar + masuk otomatis, token hanya di sessionStorage (tanpa password), muat ulang memulihkan sesi, pengguna masuk dialihkan dari /masuk, logout, token tidak valid dibersihkan, semua panggilan same-origin `/api/v1`.
- Belum: pengujian pada perangkat nyata; aset bus berwatermark masih dipakai di layar 01/10 (lihat D-F05).

### F02 — hasil (2026-12-25)
- Layar 02 Beranda (`/cari`), 03 Hasil (`/hasil`), 04 Pilih kursi (`/trip/:scheduleId/kursi`) untuk tamu, data nyata dari PUB-26/27/28 melalui Gateway. Pencarian terakhir disimpan lokal (kota + jumlah penumpang saja). Hasil: strip tanggal 5 hari, filter Semua/Bus/Travel (dikirim sebagai `vehicle_type`), paginasi `has_more`, jadwal sold-out tetap tampil dengan `bookable=false` (tombol nonaktif), kegagalan upstream ditampilkan sebagai error + "Coba lagi" (bukan hasil kosong). Kursi: tata letak 2-2 (Bus) / 2-1 (Travel) dari `sort_order`, kursi `UNAVAILABLE` nonaktif, batas pilihan = jumlah penumpang (maks 4), total hanya perkiraan tampilan, muat ulang melepas kursi yang sudah diambil orang lain. "Lanjut" menyimpan draf (id/label kursi + harga satuan, tanpa total) di sessionStorage lalu menuju `/pesan/penumpang`, yang dilindungi `RequireAuth` (tamu dialihkan ke `/masuk`). GSAP stagger pada kartu hasil (mati saat reduced-motion).
- Tidak ada dependensi baru. Tidak ada perubahan backend.
- Validasi: `npm run lint` PASS; `npm run web:test` PASS 95/95 (3 kali berturut-turut); `npm test` backend PASS 66/66; `npm run web:build` PASS; pindai `dist/` tanpa secret; `npm audit --omit=dev` 0; browser Playwright 390×844 terhadap backend + MySQL nyata 20/20 PASS (3 jadwal terpublikasi terurut & jam WIB, harga, sisa kursi 28/32 setelah 4 kursi di-hold lewat API, sold-out tampil tak dapat dipilih, filter Travel, peta 32 kursi/4 terisi, batas 2 kursi & total Rp700.000, lanjut sebagai tamu → `/masuk`, draf tanpa total/token, Aggregation dimatikan → error bukan "Belum ada jadwal" lalu pulih saat Coba lagi, jadwal tak dikenal → tidak ditemukan, semua panggilan same-origin `/api/v1`, tanpa header Authorization untuk tamu). Screenshot dicocokkan dengan mockup; dua cacat visual (bus tertutup kartu, kolom Penumpang meluber) ditemukan lalu diperbaiki.
- Belum diuji: perangkat nyata/browser selain Chromium; tampilan input tanggal native mengikuti locale perangkat; "Termurah" dari mockup tidak diimplementasikan (urutan server departure_at ASC; pengurutan klien hanya akan berlaku pada halaman termuat — usulan D-F06).

### F03 — hasil (2026-12-25)
- Layar 05 Data penumpang (`/pesan/penumpang`, login wajib; tamu kembali ke halaman ini setelah masuk) dan layar 06 Hold & hitung mundur (`/pesanan/:bookingId/bayar`). PUB-29: satu nama per kursi, kontak dari akun (bisa diubah), validasi klien sama dengan server; body tanpa total (server menghitung; UI menyebut "Perkiraan total"). `Idempotency-Key` per niat pesan disimpan di draf sessionStorage: dipakai ulang untuk retry payload identik (termasuk setelah respons hilang/muat ulang), diganti bila payload berubah atau server menolak definitif (PRICE_CHANGED, SEAT_UNAVAILABLE, SCHEDULE_NOT_BOOKABLE, BOOKING_CUTOFF_PASSED, IDEMPOTENCY_CONFLICT). 201/200/202 semuanya menuju halaman hold; draf dihapus setelah pesanan dibuat. PUB-30: status dimuat dari server, polling 2 dtk selama CREATING/CLOSING (galat jaringan sementara tidak menghapus status terakhir), hitung mundur dari `expires_at` memakai jam server (`meta.as_of`), saat habis status dimuat ulang (tidak mengasumsikan kursi masih milik pengguna). PUB-31: batalkan dengan konfirmasi; 200 → CANCELLED, 202 → CLOSING lalu polling, 409 INVALID_STATE → status dimuat ulang. Status EXPIRED/CANCELLED/FAILED/CONFIRMING/CONFIRMED/PAYMENT_EXCEPTION dipetakan ke pesan aman, tanpa klaim sukses pada kondisi ambigu. Tombol "Bayar Sekarang" ada tetapi nonaktif (PUB-32 = F04).
- Bug nyata yang ditemukan test dan diperbaiki: retry setelah gangguan jaringan sempat memakai Idempotency-Key baru (draf di memori basi) → kini dibaca segar dari penyimpanan. Cacat UX yang ditemukan di browser dan diperbaiki: galat + tautan "Pilih kursi lagi" tertutup bilah bawah `fixed` → galat dipindah ke dalam bilah.
- Tidak ada dependensi baru. Tidak ada perubahan backend.
- Validasi: `npm run lint` PASS; `npm run web:test` PASS 116/116 (3 kali berturut-turut); `npm test` backend PASS 66/66; `npm run web:build` PASS; pindai `dist/` tanpa secret; `npm audit --omit=dev` 0; Playwright 390×844 ke backend + MySQL nyata: F03 17/17 PASS, F02 ulang 20/20 PASS. Cakupan browser F03: login lalu kembali ke penumpang dengan draf utuh; validasi klien; respons POST hilang (server memproses, klien putus) → pesan aman-ulang, kursi 1A/1B memang tertahan, retry memakai kunci SAMA dan berhasil tanpa pesanan ganda; total Rp700.000 dan hitung mundur ~15:00 dari server; pemuatan ulang memulihkan hold dari server; pelanggan lain mendapat "tidak ditemukan" (kepemilikan); kursi direbut pelanggan lain → SEAT_UNAVAILABLE + peta kursi menandainya terisi; batal meminta konfirmasi dulu, lalu CANCELLED dan kursi terlepas di server.
- NOT RUN: kedaluwarsa hold sungguhan di browser (TTL 900 dtk; logika hitung mundur→muat ulang→EXPIRED diuji unit dengan jam palsu); 202 CREATING dari backend nyata (hanya diuji dengan mock); PRICE_CHANGED terhadap backend nyata (diuji dengan mock); perangkat nyata.


### F04 — hasil (2026-12-25)
- Layar 06 tombol **Bayar Sekarang** → PUB-32 (body `{}`; nominal/metode/order ditentukan server). 201/200 dengan `checkout.redirect_url` → penanda `tb.pay.v1` (hanya id booking) lalu redirect. 202 / `INITIATING|UNKNOWN` / checkout belum ada → "Menyiapkan pembayaran…" dengan polling PUB-33 (2 dtk, maks 30×); bila tak kunjung siap: pesan aman diulang, tombol aktif lagi (tidak membuat tagihan ganda). URL checkout hanya dibuka bila HTTPS dan host ada di allowlist klien (`VITE_CHECKOUT_HOSTS`, default `app.sandbox.midtrans.com`; HTTP loopback hanya pada mode dev) — pertahanan berlapis di atas validasi backend.
- Layar 07 Status pesanan (`/pesanan/:bookingId`) + halaman kembali `/pembayaran/selesai`. "Pembayaran Berhasil!" hanya bila booking `CONFIRMED` menurut server (PUB-30). Kembali dari Snap **bukan bukti bayar**: parameter query provider diabaikan; halaman hanya memakai penanda id booking lalu memantau status server (polling 3 dtk, maks 5 menit, lalu tombol "Perbarui status"). `CONFIRMING` → "Memverifikasi Pembayaran"; `PENDING_PAYMENT` → "Menunggu Konfirmasi" + tautan kembali bayar; `PAYMENT_EXCEPTION` → hubungi petugas, jangan bayar ulang; status tiket `NOT_REQUESTED/PENDING` "Sedang diterbitkan", `ISSUED` "Diterbitkan", `RETRY_REQUIRED` "Penerbitan tertunda" (tidak pernah meminta bayar ulang). `EXPIRED/CANCELLED/FAILED/CREATING/CLOSING` dialihkan ke layar hold. "Lihat E-ticket" nonaktif sampai F05.
- **Syarat konfigurasi Midtrans (di luar kode)**: Finish/Unfinish/Error Redirect URL di dashboard Midtrans Sandbox (Settings → Snap Preferences) harus `<origin-frontend>/pembayaran/selesai`; backend tidak mengirim `callbacks.finish`.
- Bug nyata yang ditemukan test/browser dan diperbaiki: (1) judul hero terpecah dua `<h1>` per halaman dan teks judul tanpa spasi (pembaca layar) → `<h2>` + spasi; (2) halaman kembali menghapus penanda di dalam `useMemo`, yang dipanggil dua kali oleh StrictMode sehingga penanda hilang (hanya terlihat di browser mode dev) → baca tanpa efek samping, hapus di effect + test dengan StrictMode.
- Dependensi baru: tidak ada. Perubahan backend: tidak ada. `useBookingStatus` diperluas (opsi `pollMs/shouldPoll/maxPollMs`).
- Validasi: `npm run lint` PASS; `npm run web:test` PASS 158/158 (3 kali); `npm test` backend PASS 66/66; `npm run web:build` PASS (JS 115,09 kB gzip); pindai `dist/` tanpa secret/kunci; `npm audit --omit=dev` 0. Playwright 390×844 ke backend + MySQL nyata dengan **Midtrans palsu lokal** (skrip uji di luar repo): F04 17/17 PASS (redirect ke checkout; kembali dengan query "settlement" palsu tanpa bayar → tetap "Menunggu"; bayar ulang memakai checkout yang sama, 1 order; settlement + webhook bertanda tangan → "Berhasil" dari status server, booking CONFIRMED/ISSUED Rp700.000; `/bayar` booking terbayar dialihkan; provider gagal saat membuat checkout → backend 202 UNKNOWN, UI aman, tak ada order; batal setelah checkout → CANCELLED & kursi lepas; tanpa galat halaman; tak ada token/URL checkout di storage). F02 ulang 20/20 PASS; F03 ulang 16/17 (satu asersi usang "tombol bayar nonaktif" memang berubah di F04).
- NOT RUN: Midtrans Sandbox sungguhan (host/kredensial tidak tersedia di lingkungan ini; perilaku Snap nyata, VA, dan redirect dashboard tidak terverifikasi); gerbang DEC-020 (penutupan sesi setelah metode dipilih) tetap BLOCKED di backend; perangkat nyata; kedaluwarsa hold sungguhan di browser.

### F05 — hasil (2026-12-25)
- Layar 08 **E-ticket** (`/tiket/:ticketId`): PUB-40 (detail + `qr_code`), tab per penumpang dari PUB-39 (satu tiket per penumpang). QR digambar sebagai SVG inline dari `qr_code` (library `qrcode-generator`, DEC-027); nilainya tidak muncul sebagai teks/atribut DOM, tidak di URL, storage, atau konsol. Tiket `USED` tidak menampilkan QR, hanya "Sudah digunakan" + waktu check-in (WIB). Tiket orang lain/tidak ada → "Tiket tidak ditemukan" (404 server, tanpa detail).
- Layar 09 **Riwayat** (`/pesanan`): PUB-43, 10 per halaman dengan "Muat lebih banyak" (`has_more`), filter satu-status-per-pil (Semua, Menunggu bayar, Terkonfirmasi, Dibatalkan, Kedaluwarsa — API hanya menerima satu `status`), status selalu bertulisan, aksi per status (Lanjut bayar / Lihat tiket / Detail).
- Layar 07 diperluas: tombol "Lihat E-ticket" aktif hanya bila `issuance_status=ISSUED` dan PUB-39 mengembalikan tiket; ringkasan perjalanan + penumpang dari PUB-44 sebagai pelengkap (kegagalan PUB-44 tidak merusak halaman).
- Deviasi mockup (disengaja): tombol Bagikan dan Simpan pada layar 08 tidak dibuat (QR sensitif; tidak ada kebutuhan fungsional di PRD) — diganti "Detail Pesanan" dan "Riwayat"; pita tiket berisi "Tiket Perjalanan" (API tiket tidak membawa nama armada); kode kota = 3 huruf pertama kota (API tidak punya kode bandara/terminal). `PlaceholderPage` dihapus (seluruh 10 layar kini terimplementasi).
- Bug nyata yang ditemukan di browser dan diperbaiki: `padding-bottom` halaman (`.order-page`, `.seats-page`, `.passengers-page`, `.pay-page`, dst.) selalu kalah oleh `.page` karena `components.css` di-`@import` di atas `base.css` → ruang kosong di bawah bilah `fixed` tak pernah berlaku (konten/tautan terakhir bisa tertutup; sudah ada sejak F02/F03). Diperbaiki dengan selektor `.page.<nama>` dan diukur di browser.
- Dependensi baru: `qrcode-generator@2.0.4` (MIT, tanpa dependensi turunan; ±10 kB gzip). Tidak ada perubahan backend.
- Validasi: `npm run lint` PASS; `npm test` backend PASS 66/66; `npm run web:test` PASS 180/180 (3 kali); `npm run web:build` PASS (JS 126 kB gzip); pindai `dist/` tanpa secret/kunci; `npm audit --omit=dev` 0. Playwright 390×844 ke backend + MySQL nyata (Midtrans palsu lokal untuk membayar fixture): F05 26/26 PASS (riwayat 10/halaman + halaman 2, filter, tiket + QR, tab penumpang, deep link, tiket USED via check-in operator, pemilik lain → tidak ditemukan, tanpa galat/log konsol; QR di halaman didekode jsQR identik dengan `qr_code` API dan berbeda per tiket; QR tidak ada di URL/storage/request/DOM). Regresi setelah perbaikan CSS: F02 20/20, F03 17/17, F04 17/17.
- NOT RUN: Midtrans Sandbox sungguhan; pemindaian QR oleh Ticket Validation di perangkat nyata (hanya check-in via API sebagai fixture `USED`); layar sempit < 360 px; perangkat nyata.

### F06 — hasil (2026-12-25)
- Kondisi khusus FE-12 ditangani inline (D-F06: tanpa layar tambahan di luar kebutuhan): 409 kursi diambil, jadwal tidak dapat dipesan, 401 → `/masuk` + kembali, 429 dengan `Retry-After`, 503/504/jaringan dengan "Coba lagi", hold kedaluwarsa.
- Aksesibilitas: judul dokumen per rute + fokus ke `<main>` saat navigasi (`layout/routeMeta.js`, `AppShell.jsx`), `ErrorBoundary` (tanpa detail galat), `aria-pressed` pada tautan filter diganti `aria-current`, nama aksesibel chip tanggal memuat teks yang terlihat, kontras dinaikkan (token `--ink-500`, `--blue-700`, warna status, gradien hero/kartu/penghitung), target sentuh ≥ 44 px (tombol kecil, pil, tab, tautan hero).
- **Bug nyata ditemukan lewat uji kedaluwarsa nyata (TTL hold 90 dtk) dan diperbaiki:** setelah hitung mundur mencapai 0, `PayPage` memuat ulang status sekali; backend baru menandai `EXPIRED` ±30 dtk kemudian (pemindaian deadline), sehingga halaman macet di "Pembayaran 00:00". Kini polling berlanjut (maks. 3 menit) sampai server memutuskan. Tes regresi ditambahkan dan terbukti gagal tanpa perbaikan.
- Temuan perilaku backend (bukan bug UI): Payment menolak memulai checkout bila sisa hold < 5 menit (`checkout.service.js`), status `CANCELLED` tanpa checkout; UI menampilkan "Pembayaran tidak dapat dilanjutkan untuk pesanan ini." dan hold berakhir sendiri.
- Dependensi baru: tidak ada. Perubahan backend: tidak ada.
- Validasi: lihat matriks di laporan fase (lint, backend 66/66, web 194/194 ×3, build JS 127 kB gzip, bundle tanpa secret, `npm audit --omit=dev` 0, axe 15 tampilan 0 pelanggaran, E2E F02 20/20, F03 17/17, F04 17/17, F05 26/26, F06 journey+race 13/13, F06 kedaluwarsa nyata 5/5, kondisi khusus/reduced-motion/keyboard 14/14).
- Risiko tercatat: `npm audit` penuh melaporkan 8 temuan pada dependensi **dev** (vite, vitest, jsdom, esbuild, tinypool, parse5; tidak masuk bundle produksi; perbaikan memerlukan pembaruan mayor dan tidak dilakukan tanpa persetujuan). Midtrans Sandbox sungguhan, perangkat nyata, layar < 360 px, pembaca layar nyata: NOT RUN.


### Perbaikan register lokal - 2026-12-26

- Penyebab ECONNREFUSED: hanya Vite 5173 berjalan, Gateway 3000 belum berjalan. Setelah backend dinyalakan, User Service gagal start karena native argon2 menghentikan Node 20.20.0 (exit Windows -1073741819) tanpa exception JavaScript.
- Modul yang sama berhasil dimuat dengan Node 24.12.0 yang sudah terpasang. `.nvmrc` diselaraskan ke runtime tersebut; tidak mengubah Node global, versi dependency, algoritme hash, atau konfigurasi keamanan. `start:all` memeriksa native Argon2 dalam proses terisolasi, memberi instruksi runtime/dependency bila gagal, dan menghentikan seluruh stack bila satu proses berhenti tidak terduga.
- Verifikasi nyata melalui Vite 5173 dengan Origin browser: register 201 -> login 200 -> users/me 200. Akun sintetis dihapus menggunakan ID dan email fixture sendiri; akun pengguna tidak diubah. Gateway/Auth/User readiness 200. Backend dijalankan menggunakan executable Node 24 agar frontend pengguna dapat dipakai kembali; backend aktif pada 3000-3008 di akhir pekerjaan.
- Regresi frontend terfokus: AuthPage, SessionProvider, API client 28/28 PASS. ESLint script startup PASS. Uji backend menyeluruh: 64 test PASS, satu file security-jws.test.js tidak dapat dibuka Windows (UNKNOWN/open), termasuk saat diulang sendiri; bukan klaim seluruh suite PASS. Pada pemeriksaan akhir file tersebut terdeteksi hilang (`git status`: D); tidak ada operasi penghapusan file itu dalam perbaikan ini dan tidak dipulihkan agar tidak menimpa perubahan di luar scope. Tidak melakukan commit/push.
- Cara menjalankan ulang: gunakan `nvm use 24.12.0`, MySQL aktif, terminal 1 `npm run start:all`, terminal 2 `npm run web:dev`. Tidak perlu memulai backend kedua saat 3000-3008 masih dipakai.

### Tindak lanjut launcher Node 20 - 2026-12-26

- Launcher kini otomatis memakai Node `.nvmrc` yang sudah terpasang di `NVM_HOME` pada Windows jika native preflight runtime terminal gagal. Runtime alternatif juga diverifikasi sebelum dipakai; bila keduanya gagal startup tetap dihentikan dengan petunjuk perbaikan. Tidak mengganti Node global atau menonaktifkan Argon2.
- PASS: `node --test tests/backend-runtime.test.js` (3/3: runtime aktif sehat, fallback terpasang sehat, dan kegagalan/missing runtime). ESLint ketiga file launcher/test PASS.
- PASS: perintah persis `npm.cmd run start:all` dari Node 20.20.0 memilih Node 24.12.0 dan seluruh readiness 3000-3008 mengembalikan HTTP 200. `node -v` tetap v20.20.0. Backend uji dihentikan setelah verifikasi agar pengguna dapat menjalankan stack sendiri; bukti register/login/profil sebelumnya tetap berlaku. Batasan suite penuh dan file test yang hilang tetap tercatat di atas.

### Penyempurnaan UI/UX web customer - 2026-12-26

Status: APPROVED (instruksi pengguna 2026-12-26 "Setujui UI dan DEC-029"), DEC-029. Rincian temuan dan hasil: `docs/frontend/ui-audit-and-design-system.md`.

- Tahap 1 audit dan design system; Tahap 2 navbar dan tata letak; Tahap 3 komponen inti; Tahap 4 masuk/daftar; Tahap 5 profil, notifikasi, konfirmasi keluar; Tahap 6 pengujian. Tidak ada perubahan backend, database, atau dependensi.
- Validasi: lint PASS; `npm run web:test` PASS 232/232 (29 file); `npm test` backend PASS 67/67; `npm run web:build` PASS (JS 136 kB gzip, bundle tanpa secret); E2E browser ke backend + MySQL nyata dengan provider palsu lokal 22/22 PASS (daftar sampai e-ticket, profil, notifikasi, batal, keluar, balapan kursi) dan kedaluwarsa hold nyata 5/5 PASS; keadaan interaksi dan keyboard 48/48 PASS; axe WCAG 2.1 A/AA pada 98 tampilan (320–1280 px) 0 pelanggaran; satu tautan di dalam kalimat setinggi 39 px (dikecualikan WCAG 2.5.8)
- NOT RUN: Midtrans Sandbox sungguhan (E2E memakai provider palsu lokal), perangkat nyata, browser selain Chromium, pembaca layar nyata.
- Aset bus masih berwatermark (D-F05) dan harus diganti sebelum publikasi.

Penyesuaian lengkungan dan navbar ke gaya mockup awal (2026-12-26, atas instruksi pengguna; APPROVED): hanya CSS dan markup `BottomNav`. Lint PASS; web test 232/232 PASS; build PASS; interaksi 48/48 PASS; axe 98 tampilan 0 pelanggaran; kerangka navbar tetap di satu posisi dan CLS 0 pada 320, 390, dan 1280 px. E2E ke backend nyata NOT RUN ulang (logika tidak berubah; hasil sebelumnya 22/22 dan 5/5).

### Perbaikan inisiasi checkout lokal - 2026-12-26

- Laporan: tombol Bayar Sekarang terus menyiapkan pembayaran tanpa membuka Sandbox. Audit konfigurasi aktual: kredensial Sandbox terisi tetapi MIDTRANS_ENABLED_PAYMENTS kosong; DEC-009/011/020 memang mempertahankan deny-by-default sampai gate penutupan VA selesai.
- Akar bug: validasi konfigurasi adapter baru terjadi setelah attempt dibuat dan dispatch_state ditandai MAY_HAVE_SENT. Penolakan lokal PAYMENT_METHOD_UNSUPPORTED kemudian dianggap hasil UNKNOWN. Ditemukan satu attempt aktual UNKNOWN dengan job selesai ALREADY_CLAIMED; tidak direset atau dikirim ulang karena bukti ambigu harus dipertahankan.
- Perbaikan: ekstrak assertCheckoutConfigured di adapter dan jalankan setelah verifikasi ownership Booking, sebelum transaksi persistence/dispatch. Konfigurasi kosong sekarang langsung mengembalikan 503 PAYMENT_METHOD_UNSUPPORTED; UI yang sudah ada menampilkan pesan metode belum tersedia. Tidak mengaktifkan metode, memperpanjang hold, atau melewati gate DEC-020.
- PASS: 9 test Payment terfokus (termasuk tiga regresi preflight: metode kosong, key kosong, konfigurasi valid); ESLint file perubahan. GET status diagnostik Sandbox terautentikasi memberi provider 404 yang diharapkan. POST diagnostik sintetis tanpa PII memberi 201/checkout siap; tidak menekan Pay atau membuat settlement. Adapter dengan konfigurasi runtime aktual mereproduksi PAYMENT_METHOD_UNSUPPORTED. Tidak mencetak key, token atau URL checkout. Checkout diagnostik diberi expiry lima menit.
- Batasan: metode runtime tetap nonaktif; perjalanan pelanggan belum dapat membuka checkout sampai metode yang disetujui diaktifkan setelah gate penutupan selesai. Proses backend pengguna tidak direstart; patch dimuat setelah restart. Tidak melakukan commit/push.
- Regresi frontend PASS: PayPage 19/19 dan API client 8/8 (27 total). Review terfokus: guard konfigurasi tetap dipakai adapter langsung, ownership diperiksa sebelum guard pada inisiasi publik; tidak ada perubahan signature verification, expiry, fencing atau dispatch transaksi existing.

### Aktivasi BCA VA Sandbox atas persetujuan pengguna - 2026-12-26

- Pengguna menyetujui opsi "Aktifkan BCA VA Sandbox untuk pengujian", dengan penjelasan VA pending dapat menunggu expiry/rekonsiliasi manual dan kursi tetap ditahan sampai aman dilepas. Aktivasi terbatas development Sandbox, bukan persetujuan lulus seluruh gate Phase 06.
- Konfigurasi lokal di-ignore `apps/payment-service/.env`: MIDTRANS_ENABLED_PAYMENTS=bca_va. Default example tetap deny-by-default. Tidak mengubah harga, deadline, fencing, signature, algoritme, atau memaksakan status transaksi lama UNKNOWN menjadi sukses/gagal.
- Backend launcher proyek diverifikasi lalu direstart; backend aktif di background agar frontend pengguna langsung dapat mengaksesnya. Log lokal di-ignore: logs/backend-local.stdout.log dan logs/backend-local.stderr.log. Readiness kesembilan service 3000-3008 HTTP 200.
- Verifikasi nyata akun sintetis melalui Vite 5173 -> Gateway -> Payment -> Midtrans: booking satu kursi, POST payment HTTP 201/PENDING dengan checkout URL host Sandbox benar; GET halaman checkout Sandbox HTTP 200. Booking uji 4b81c139-bfca-476a-a932-482c518f36f3 dibatalkan melalui API, CLOSING lalu CANCELLED terverifikasi. Tidak memilih metode di UI provider, tidak menekan Pay, tidak settlement. Akun/booking sintetis dipertahankan sebagai audit uji, tanpa password/token/URL dicetak.
- Booking pengguna d58085ff-85a2-4aa9-84b3-f85f56e844f2 mempunyai attempt lama UNKNOWN/MAY_HAVE_SENT tanpa URL; tidak direset dan tidak dikirim ulang. Untuk demo checkout gunakan booking baru; record lama tetap memerlukan rekonsiliasi. Gate penutupan setelah VA dipilih dan webhook publik tetap tidak dinyatakan lulus.

### Popup Snap dan rekonsiliasi status tanpa webhook lokal - 2026-12-26
Status: READY_FOR_REVIEW.

- Instruksi pengguna: pembayaran tetap di aplikasi agar metode/VA dapat disalin; setelah pembayaran Sandbox, refresh/back belum menunjukkan lunas. Akar sinkronisasi: webhook belum memiliki ingress publik dan worker sebelumnya hanya membuat checkout/menutup/mengirim fakta, tanpa memeriksa transaksi pending yang masih terbuka.
- Frontend: Snap JS Sandbox popup resmi dengan public VITE_MIDTRANS_CLIENT_KEY di .env.local yang di-ignore. Server/signature key tidak disalin. PUB-32/33 menambahkan checkout.snap_token hanya melalui aturan ownership/eligibility existing; token dalam memori, tidak dicatat/disimpan di storage. Redirect HTTPS tepercaya tetap fallback tanpa konfigurasi popup. Callback popup hanya reload, tidak menetapkan sukses. Setelah checkout dimulai, PayPage memantau status server maksimal 20 menit; popup ditutup saat halaman dibongkar.
- Backend: worker status terpisah, interval default 10 detik, batch 10, keyset cursor bergilir, tidak overlap dalam satu proses; kandidat unresolved yang masih open atau menunggu rekonsiliasi penutupan. Setiap hasil provider memakai ingestAuthoritativeProviderStatus STATUS_QUERY existing, termasuk validasi order/nominal/currency, deduplikasi dan durable delivery ke Booking. Provider 404/error tidak dianggap non-payable atau paid. GET pelanggan tetap read-only; tidak ada schema/dependency baru. Webhook tetap tersedia dan tetap diperlukan untuk deployment publik.
- Pembayaran pengguna booking d87dc45e-157e-49ab-854f-32b3d6d36aae diverifikasi server ke Midtrans: settlement -> Payment SUCCESS -> Booking CONFIRMED -> issuance ISSUED. Tidak membuat pembayaran baru, tidak mengubah status SQL manual. Uji ulang browser tidak diperlukan untuk menetapkan fakta pembayaran.
- PASS: 11 test Payment terfokus; 43 test frontend (PayPage 20, OrderPage 22, Snap adapter 1), termasuk callback settlement palsu tidak membuat booking sukses; ESLint perubahan; build Vite 130 modul, JS 136.07 kB gzip; query kandidat memakai database Transport-independent Payment berhasil. Konfigurasi public client key dimuat Vite 200; readiness Gateway/Booking/Payment/Ticket 200. Uji expiry awal gagal akibat polling lebih awal pada semua PENDING_PAYMENT; dibatasi ke pembayaran yang sudah dimulai/expiry dan pengujian ulang lulus.
- NOT RUN: pemeriksaan visual popup asli di browser dan pembayaran Sandbox baru via popup. Pembayaran yang sudah dilakukan pengguna diverifikasi nyata seperti di atas; tidak mengklaim gate penutupan VA atau webhook publik lulus. Akun/booking lama UNKNOWN tetap rekonsiliasi fail-closed. Backend di-reload untuk menjalankan worker otomatis; frontend Vite tetap aktif. Tidak commit/push.

### Penggabungan perbaikan payment dengan A00 - 2026-12-26

- Commit `075c813` (popup Snap, worker status, preflight checkout) digabung dengan `bffe728` (A00, `packages/ui`). Konflik hanya di `config/env.js` dan dua catatan progres; isi kedua sisi dipertahankan. `API_BASE_URL` tetap di `packages/ui`, `SNAP_CLIENT_KEY` di aplikasi pelanggan.
- PASS setelah penggabungan: ESLint; backend 72/72; database 18/18; E2E backend 30/30; pelanggan 182/182; `packages/ui` 55/55; admin 32/32; kedua build; alur pelanggan di browser ke backend nyata dengan penyedia tiruan lokal 22/22 (jalur redirect).
- Diperbaiki atas instruksi pengguna "Perbaiki popup": bila `snap.js` gagal dimuat (diblokir atau jaringan), PayPage beralih ke redirect dengan transaksi yang sama, bukan galat umum. Popup tidak lagi terbuka setelah halaman ditinggalkan, dan menutup popup yang tidak terbuka tidak menimbulkan galat. Uji pelanggan 185/185 PASS; di Chromium dengan `snap.js` diblokir, halaman beralih ke URL redirect PASS (API tiruan).
- NOT RUN: popup Snap asli, karena host Midtrans tidak dapat dijangkau dari lingkungan ini.

## Frontend admin (PRD-10)

### Rancangan - 2026-12-26

Status: APPROVED (instruksi pengguna 2026-12-26 "Setujui, mulai A00"; DEC-030, DEC-031).

- Hasil: mockup interaktif 9 layar (termasuk Laporan, DEC-031) di `docs/mockup/admin/` dan PRD-10.
- Validasi mockup: axe WCAG 2.1 A/AA dan luapan horizontal pada 126 tampilan (320, 390, 768, 1024, 1280, 1440 px) 0 temuan; 19 pemeriksaan interaksi PASS (bentrok, terbit, penugasan, denah, filter, panel, laporan).
- Laporan contoh: 12 bulan dan 1 tahun, jumlah rincian, rute, dan armada cocok dengan total serta muat di kertas; PDF November dan tahun 2026 masing-masing tepat 2 halaman A4 (Chromium).
- NOT RUN: integrasi API (belum ada implementasi), browser selain Chromium, perangkat nyata.

### A00 Kerangka, `packages/ui`, masuk, sidebar - 2026-12-26

Status: APPROVED (DEC-032; instruksi pengguna 2026-12-26 "Setujui A00, mulai A01").

- Hasil: `packages/ui` (dipindah dari aplikasi pelanggan), `apps/web-admin` di port 5174 dengan layar Masuk, sidebar tiga bentuk (penuh, rel ikon, laci), konfirmasi keluar, 404, dan delapan menu yang masih berisi pemberitahuan "belum tersedia".
- Uji pelanggan: 232 uji sebelum pemindahan tetap lulus, sekarang 180 di `apps/web-customer` dan 52 di `packages/ui`. Yang disesuaikan hanya alamat impor, pembungkus `MotionProvider` pada uji komponen, dan argumen cadangan `safeReturnPath`.
- Tampilan pelanggan: 32 tangkapan (16 layar, 390 dan 1280 px) dibandingkan per piksel; 28 identik, 4 lainnya hanya berbeda pada hitung mundur atau waktu relatif.
- Uji baru: 32 di `apps/web-admin`, 3 di `packages/ui`. ESLint PASS, uji backend 67/67 PASS, kedua build PASS dan tanpa secret.
- Backend nyata + MySQL: 12/12 PASS. ADMIN masuk; OPERATOR dan CUSTOMER ditolak tanpa token tersimpan; kata sandi salah ditolak; sesi pulih setelah muat ulang; token rusak dibuang; keluar menutup konsol.
- axe WCAG 2.1 A/AA + praktik baik, luapan horizontal, dan target sentuh 44 px: 84 tampilan (320 sampai 1440 px) 0 temuan.
- Alur pelanggan penuh ke backend nyata + MySQL dengan penyedia pembayaran tiruan lokal setelah pemindahan: 22/22 PASS.
- Mockup admin diperiksa ulang setelah alamat CSS-nya berubah: 145/145 PASS.
- NOT RUN: Midtrans Sandbox sungguhan, browser selain Chromium, perangkat nyata, pembaca layar.

### A01 Armada, rute, petugas - 2026-12-26

Status: APPROVED (DEC-033; instruksi pengguna 2026-12-26 "lanjut mulai A02").

- Hasil: `/armada` (daftar, rincian, penyunting denah, tambah, aktif/nonaktif), `/rute` (tambah, ubah, aktif/nonaktif), `/petugas` (tambah, aktif/nonaktif), dengan halaman Sebelumnya/Berikutnya.
- Dibagi ke `packages/ui`: `useAsync` (dari aplikasi pelanggan) dan `placeSeats`. Halaman Masuk admin memakai `useForm` yang sama dengan dialog baru.
- Backend nyata + MySQL lewat browser: 16/16 PASS. Mencakup kode kembar ditolak, jawaban hilang lalu dicoba lagi tetap satu akun petugas, petugas nonaktif tidak dapat masuk, dan denah bercelah tampil benar di halaman kursi pelanggan.
- Uji: admin 54/54, `packages/ui` 58/58, pelanggan 185/185, backend 72/72 PASS. ESLint dan kedua build PASS.
- Catatan uji: 2 uji polling `OrderPage` gagal sekali saat lint, tiga suite, dan dua build dijalankan bersamaan; dijalankan sendiri lulus 3 dari 3. Diduga karena beban mesin.
- axe WCAG 2.1 A/AA + praktik baik, luapan horizontal, dan target sentuh 44 px: 96 tampilan (320 sampai 1440 px) 0 temuan.
- Batasan: perubahan denah yang belum disimpan hilang tanpa peringatan bila admin pindah layar.
- NOT RUN: browser selain Chromium, perangkat nyata, pembaca layar.
- Koreksi 2026-12-26: tombol Sebelumnya/Berikutnya tidak pernah muncul dengan backend nyata karena letak `has_more` berbeda dari kontrak, dan uji tiruan memakai bentuk kontrak sehingga tidak menangkapnya. Diperbaiki pada A02 (DEC-034 butir 1); halaman 2 ketiga daftar kini diuji ke backend nyata. Bilah gulir horizontal pada dialog juga diperbaiki.

### A02 Jadwal - 2026-12-26

Status: APPROVED (DEC-034; instruksi pengguna 2026-12-26 "Lanjut mulai A03, kerjakan dengan baik dan sesuai.")

- Hasil: `/jadwal` (papan 3/7 hari, daftar, buat dan ubah draf dengan pratinjau bentrok) dan `/jadwal/:id` (ringkasan, denah, pesanan, syarat terbit, terbitkan, batalkan draf, petugas bertugas).
- Backend nyata + MySQL lewat browser: PASS. Bentrok terlihat di form dan ditolak server, berangkat tepat saat tiba diterima, draf tidak terlihat pelanggan, setelah terbit pelanggan menemukan jadwal dan denahnya, perubahan setelah terbit ditolak (`SCHEDULE_IMMUTABLE`), kursi yang ditahan pelanggan tampil terisi, tugaskan/lepas petugas, batalkan draf.
- Uji: admin 83/83, `packages/ui` 58/58, pelanggan 185/185, backend 72/72 PASS. ESLint dan kedua build PASS.
- axe WCAG 2.1 A/AA + praktik baik, luapan halaman, dan bilah gulir horizontal di setiap kotak: 114 tampilan (320 sampai 1440 px) 0 temuan. Target sentuh 44 px: 2 temuan, sel kalender 39 x 44 px pada lebar 320 px dengan bilah gulir klasik (komponen bersama, tidak diubah). Batang perjalanan di papan dikecualikan karena lebarnya mengikuti lama perjalanan; jadwal yang sama dapat dibuka dari daftar.
- Batasan: papan memuat 100 baris per permintaan. Dengan ratusan armada dan jadwal dalam satu rentang, muat ulang berkali-kali dalam satu menit dapat terkena batas 120 permintaan/menit di Gateway; layar menampilkan pesan tunggu.
- NOT RUN: browser selain Chromium, perangkat nyata, pembaca layar.

### A03 Pesanan dan pembayaran - 2026-12-26

Status: APPROVED (DEC-035; instruksi pengguna 2026-12-26 "Setujui, perbaiki kasus"). A04 dan A05 NOT_STARTED.

- Hasil: `/pesanan` (status, tanggal dibuat, rincian: perjalanan, penumpang, tiket, pembayaran, riwayat), `/pembayaran` (Transaksi dan Kasus dengan status, tanggal, dan rincian), jumlah kasus di menu, dan pesanan pada detail jadwal kini dapat dibuka. Semuanya hanya baca.
- Perbaikan backend dengan persetujuan: saringan tanggal pesanan di Aggregation Service, dengan uji baru. Fokus tombol "Buat Jadwal" setelah form ditutup juga diperbaiki karena kadang hilang.
- Backend nyata + MySQL lewat browser, penyedia pembayaran tiruan lokal: 15/15 PASS. Mencakup pesanan lunas sampai tiket terbit, nominal tidak cocok menjadi kasus, bayar setelah dibatalkan menjadi pesanan bermasalah, dan pelanggan ditolak server.
- Uji: admin 96/96, `packages/ui` 58/58, pelanggan 185/185, backend 73/73, database fase 08 PASS. ESLint dan kedua build PASS.
- axe WCAG 2.1 A/AA + praktik baik dan luapan horizontal: 128 tampilan (320 sampai 1440 px) 0 temuan. Target sentuh 44 px: 1 temuan, sel kalender 39 x 44 px pada 320 px seperti pada A02.
- NOT RUN: Midtrans Sandbox sungguhan untuk layar ini, tiket yang sudah dipindai pada alur nyata (hanya uji komponen), browser selain Chromium, perangkat nyata, pembaca layar.

### Kasus pembayaran dari pesanan bermasalah (INT-33) - 2026-12-26

Status: APPROVED (DEC-036; instruksi pengguna 2026-12-26 "Setujui, mulai A04").

- Booking Service kini melaporkan setiap pesanan `PAYMENT_EXCEPTION` ke Payment Service. Keterangan sementara di tab Kasus dihapus.
- Uji integrasi fase 06 diperluas dengan MySQL nyata: bayar setelah dibatalkan, dua pemindai bersamaan (satu pekerjaan), Payment mati selama 10 percobaan, lalu pulih; pekerjaan yang diulang menghasilkan kasus yang sama. PASS.
- Uji unit baru: pemetaan alasan, bukti tidak lengkap, dan penolakan pasti. Backend 75/75, database 18/18, admin 96/96, ESLint dan build admin PASS.
- Browser dengan backend nyata dan penyedia pembayaran tiruan lokal: 15/15 PASS. Tiga pesanan bermasalah lama di database lokal ikut mendapat kasus.
- NOT RUN: Midtrans Sandbox sungguhan. Suite pelanggan dan `packages/ui` tidak diulang karena kodenya tidak berubah.

### A04 Ringkasan dan Laporan PDF - 2026-12-26

Status: APPROVED (DEC-037; instruksi pengguna 2026-12-26 "Setujui, mulai A05").

- Hasil: `/` (angka hari ini, 7, atau 30 hari; keberangkatan hari ini; hal yang perlu ditangani; status pesanan) dan `/laporan` (bulanan atau tahunan, pratinjau A4, simpan PDF lewat dialog cetak browser). Layar "belum tersedia" dihapus karena semua menu sudah dibuat.
- Backend nyata + MySQL lewat browser: 17/17 PASS. Angka Ringkasan, jumlah dan setiap minggu pada laporan, laporan tahunan, serta kinerja rute dan armada dibandingkan dengan hitungan SQL terpisah. Saat Payment Service dimatikan, Ringkasan menulis "Tidak tersedia" dan laporan tidak ditampilkan.
- PDF dari Chromium: A4, jumlah halaman sama dengan pratinjau, teks dapat dipilih, tanpa email atau nomor telepon. Contoh 5 rute dan 5 armada: 2 halaman. Database lokal dengan ratusan rute dan armada uji: 17 halaman, semua baris tercetak.
- Uji: admin 139/139, `packages/ui` 58/58, pelanggan 185/185, backend 75/75. ESLint dan kedua build PASS.
- axe WCAG 2.1 A/AA + praktik baik, luapan, bilah gulir horizontal, target sentuh 44 px, dan isi kertas yang terpotong: 64 tampilan (320 sampai 1440 px) 0 temuan.
- Batasan: laporan bulanan butuh sekitar 33 permintaan. Membuka tiga atau empat bulan berbeda dalam satu menit dapat terkena batas 120 permintaan/menit di Gateway; layar menampilkan pesan tunggu.
- NOT RUN: dialog cetak sungguhan (nama file diuji lewat judul dokumen), browser selain Chromium, perangkat nyata, pembaca layar. Suite database tidak diulang karena backend tidak berubah.

### A05 Keadaan khusus, aksesibilitas, E2E - 2026-12-26

Status: APPROVED (DEC-038; instruksi pengguna 2026-12-26 "Setujui A05"). Fase terakhir konsol admin.

- Hasil: pengingat sebelum sesi berakhir, penjelasan saat server mati ketika halaman dimuat ulang, tautan "Langsung ke isi", dukungan mode kontras tinggi, dan nilai pilihan yang tidak lagi terpotong. Panduan perangkat baru kini memuat cara menjalankan kedua aplikasi web.
- Alur utama lewat browser ke backend nyata + MySQL, penyedia pembayaran tiruan lokal: 14/14 PASS. Admin membuat armada, rute, petugas, dan jadwal lalu menerbitkannya; pelanggan mendaftar, memesan dua kursi, dan membayar; petugas check-in satu tiket (pemakaian ulang ditolak); Ringkasan dan Laporan bertambah tepat Rp250.000, 1 pesanan, 1 terkonfirmasi, 2 kursi, 2 tiket, dan 1 check-in; petugas dan pelanggan ditolak server di data admin. Check-in dikirim lewat API karena aplikasi petugas di luar lingkup.
- Keadaan khusus (API tiruan): 20/20 PASS. Mencakup 403, 429, 503, dan server mati di setiap menu, rincian tidak dikenal, token ditolak lalu kembali ke saringan yang sama, data rusak, pemakaian dengan papan ketik di 15 alamat, gerak dikurangi, dan jarak teks WCAG 1.4.12.
- axe WCAG 2.1 A/AA + praktik baik dan luapan halaman: 534 tampilan (320 sampai 1440 px) 0 pelanggaran. Target sentuh 44 px: hanya sel kalender pada 320 px (DEC-038 butir 6).
- Uji: admin 142/142, `packages/ui` 58/58, pelanggan 186/186, backend 75/75. ESLint, kedua build, dan `npm audit --omit=dev` PASS. Alur A00 sampai A03 diulang PASS.
- Batasan: batas 120 permintaan/menit di Gateway berlaku per akun. Memuat ulang halaman Laporan mengambil semua harinya lagi, jadi dua kali dalam satu menit bersama layar lain dapat mencapai batas itu; laporan yang tertahan menampilkan waktu tunggu dan pulih lewat "Muat Ulang" (terjadi saat E2E).
- NOT RUN: Midtrans Sandbox sungguhan, dialog cetak sungguhan, pembaca layar, browser selain Chromium, perangkat nyata. Suite database tidak diulang karena backend tidak berubah.

### Penyempurnaan tampilan: kartu sejajar, garis rute, tukar arah - 2026-12-26

Status: APPROVED 2026-12-26 (DEC-039).

- Tinggi kartu berdampingan diukur di browser pada 1440 dan 1100 px, dengan data, kosong, dan gagal: sama semua.
- Cacat lama ikut diperbaiki: kata terpotong per suku kata di "Keberangkatan hari ini" pada lebar 1100 sampai 1239 px, dan nama kota di daftar jadwal sekitar 800 px. Audit sebelumnya hanya memakai enam lebar layar. Pemeriksaan baru pada 12 lebar (360 sampai 1920 px), 180 tampilan: 0 kata terpotong, 0 luapan.
- Uji: admin 143/143, pelanggan 187/187, backend 75/75; ESLint dan kedua build PASS. axe pada layar yang berubah: 84 tampilan 0 pelanggaran. Audit A01, A02, A03, dan A04 diulang: hanya sel kalender 320 px yang sudah dicatat (DEC-038 butir 6).
- Alur A01, A02, dan A05 ke backend nyata diulang sebelum perbaikan lebar layar terakhir (hanya CSS): 48/48 PASS.
- NOT RUN: browser selain Chromium, perangkat nyata.

### Sesi 8 jam dan halaman Masuk - 2026-12-26

Status: APPROVED 2026-12-26 (DEC-040).

- Uji: backend 76/76, database 18/18, admin 145/145, pelanggan 188/188, `packages/ui` 58/58; ESLint dan kedua build PASS.
- Backend nyata, jam browser dimajukan: 7 jam 57 menit masih masuk; lewat 8 jam langsung ke Masuk dengan isian kosong (admin dan pelanggan). Alur lengkap 14/14 PASS, alur pelanggan 22/22 PASS (Midtrans tiruan).
- Isian otomatis diuji di Chromium dengan kata sandi tersimpan: formulir pembanding terisi, Masuk admin, Masuk pelanggan, dan Daftar tetap kosong.
- axe pada Masuk dan Daftar: 12 tampilan 0 pelanggaran.
- Satu contoh token kedaluwarsa di uji Aggregation disesuaikan karena umurnya (2000 detik) masih berlaku dengan masa 8 jam.
- NOT RUN: browser selain Chromium, perangkat nyata, menunggu 8 jam sebenarnya.

### Menu Pesanan admin tidak menampilkan pesanan baru - 2026-12-26

Status: READY_FOR_REVIEW (DEC-041).

- Ditiru pada backend nyata: dua pesanan dibuat saat layar Pesanan terbuka. Sebelum perbaikan tidak muncul walau menu diklik lagi. Sesudahnya muncul sendiri dalam 30 detik, saat menu diklik, dan saat kembali ke jendela.
- Seluruh isi database uji terbaca lewat API: 381 dari 381 pesanan. Pesanan berumur 9 hari ikut tampil.
- Uji: admin 146/146, pelanggan 188/188, `packages/ui` 58/58; ESLint dan kedua build PASS.
- NOT RUN: browser selain Chromium, database di komputer pengguna.

### PRD dan mockup aplikasi petugas - 2026-12-26

Status: APPROVED 2026-12-26 (DEC-042).

- PRD-11 dan mockup `docs/mockup/petugas/`: Masuk, Tugas saya, Pindai, Penumpang, serta lima contoh hasil pindai.
- Mockup dibuka di Chromium pada 320, 360, 390, dan 1440 px: tidak ada luapan ke samping dan tidak ada galat skrip.
- NOT RUN: axe, kamera sungguhan, perangkat nyata, browser selain Chromium.

### Phase O00 - Masuk dan Tugas saya petugas - 2026-12-26

Status: APPROVED 2026-12-26 (DEC-043).

- PUB-48 `GET /operator/schedules` di Transport Service dan Gateway, `apps/web-operator` (port 5175) dengan layar Masuk dan Tugas saya. Database tidak berubah.
- Uji: backend unit dan kontrak 76/76, database 18/18 (termasuk PUB-48: hanya milik sendiri, tanpa harga, rentang waktu, 400, 401, 403, dan setelah dicabut), rute lewat Gateway 7/7, petugas 11/11, admin 145/145, pelanggan 188/188, `packages/ui` 58/58; ESLint dan ketiga build PASS.
- Backend nyata lewat browser 8/8 PASS: admin ditolak, draf dan jadwal petugas lain tidak tampil, penugasan baru muncul dalam 30 detik, penugasan dicabut hilang, akun dinonaktifkan ditolak, keluar.
- axe, luapan, teks terpotong, dan target 44 px pada 6 lebar (320 sampai 1440 px), 36 tampilan: 0 masalah.
- NOT RUN: browser selain Chromium, perangkat nyata, pembaca layar.

### Phase O01 - Pindai, konfirmasi naik, dan penumpang - 2026-12-26

Status: APPROVED 2026-12-26 (DEC-044).

- Layar Pindai (kamera atau foto), konfirmasi naik, seluruh hasil pindai, dan daftar penumpang. Backend dan database tidak berubah.
- Uji: petugas 39/39, admin 145/145, pelanggan 188/188, `packages/ui` 58/58, backend unit dan kontrak 76/76; ESLint dan ketiga build PASS.
- Browser ke backend nyata 12/12 PASS, dengan kamera tiruan Chromium yang memutar gambar halaman e-ticket pelanggan dan Midtrans tiruan: kamera, batal, konfirmasi, pemakaian ulang, jadwal lain, jawaban hilang lalu dicoba lagi dengan kunci sama, didahului petugas lain, penugasan dicabut, isi QR tidak ada di URL.
- axe, luapan, dan target 44 px: 13 keadaan pada 5 ukuran (320x568 sampai 1280x800), 0 masalah.
- Cacat yang ditemukan dan diperbaiki: dialog Keluar hilang saat tugas selesai dimuat (O00); jumlah naik terlambat 30 detik setelah didahului petugas lain; kontras petak kursi hijau.
- NOT RUN: kamera ponsel sungguhan, browser selain Chromium, pembaca layar, Midtrans asli.

### Phase O02 - Keadaan khusus, aksesibilitas, dan alur penuh petugas - 2026-12-26

Status: APPROVED 2026-12-26 (instruksi pengguna "Setujui O02"). Backend dan database tidak berubah, tidak ada keputusan baru.

- Diperbaiki: pembaca QR yang gagal diunduh kini ditulis dan dapat dicoba lagi (sebelumnya kamera tampak normal tetapi tidak membaca); penanda saat foto dibaca; fokus kembali ke panel setelah hasil ditutup dan tombol di balik hasil tidak dapat difokus; jam diperbarui saat ponsel dibuka lagi (`useNow`, berlaku juga di admin); tata letak ponsel mendatar.
- Alur nyata 10/10 PASS lewat tiga antarmuka: pelanggan memesan dan membayar (Midtrans tiruan), petugas memindai dan mencatat naik, pelanggan dan admin melihat hasilnya. Termasuk papan ketik saja, dua petugas mengonfirmasi bersamaan (satu 200, satu 409, satu tercatat), jam ponsel salah, dan internet putus lalu pulih.
- axe, luapan, teks terpotong, dan target 44 px: 14 keadaan pada 7 ukuran (termasuk mendatar 844x390 dan 640x360), 98 tampilan, 0 masalah.
- Uji: petugas 44/44, admin 145/145, pelanggan 188/188, `packages/ui` 58/58, backend unit dan kontrak 76/76, database 18/18; ESLint dan ketiga build PASS.
- NOT RUN: kamera ponsel sungguhan, browser selain Chromium, pembaca layar, Midtrans asli.

### Menu akun petugas dan jadwal percobaan - 2026-12-26

Status: READY_FOR_REVIEW. Dasarnya permintaan pengguna 2026-12-26: Keluar dipindah ke dalam menu profil, detail kecil dirapikan, dan ada tugas yang langsung dapat dicoba.

- Keluar kini di dalam menu akun (nama, email, peran), sama gayanya dengan pelanggan. Komponennya, `Disclosure`, dipindah ke `packages/ui`.
- Detail: "Belum ada penumpang" menggantikan "0 dari 0 naik", sorotan baris tugas, tombol selebar kartu pada 320 px, bidik kamera ponsel mendatar tidak lagi tertutup teks.
- `npm run demo:operator` membuat jadwal lewat domain service dan menugaskan semua petugas aktif. Hanya `transport_db` lokal; tidak membuat pesanan atau tiket tiruan.
- Uji: petugas 45/45, pelanggan 188/188, admin 145/145, `packages/ui` 58/58, backend 76/76; 98 tampilan petugas 0 masalah; perintah demo, pemesanan jadwalnya, dan menu akun 7/7 ke backend nyata.
