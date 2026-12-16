# AGENTS.md — Travel & Bus Booking Microservices

> Status: pedoman awal pengembangan. Berlaku untuk seluruh repository. Dokumen ini mengatur cara AI Agent bekerja, bukan menyatakan bahwa kode atau infrastruktur telah tersedia.

## 1. Project context

Bangun backend sistem pemesanan tiket travel dan bus terjadwal berbasis microservices untuk satu perusahaan transportasi (single operator). Admin menetapkan armada, rute, jadwal, titik keberangkatan/tujuan, kapasitas dan harga. Pelanggan mencari perjalanan yang sudah dipublikasikan, memilih kursi, membuat pemesanan, membayar, dan menerima e-ticket. Petugas memvalidasi tiket pada keberangkatan.

Project merupakan studi kasus akademik kategori E-commerce. Rancangan wajib memperlihatkan Stateless, Persistence, dan Aggregation Microservices beserta keamanan masing-masing, diagram komunikasi service pada setiap proses bisnis, serta satu public web service (Midtrans Sandbox).

**Target pengembangan saat ini: backend-only.** Client atau Postman mengakses REST API melalui API Gateway. Jangan membangun frontend, aplikasi mobile, atau fitur di luar scope tanpa persetujuan.

## 2. Source of truth dan urutan membaca

Sebelum melakukan perubahan, baca dokumen yang relevan dengan tugas dan periksa kondisi repository aktual. Jangan menganggap file, tabel, endpoint, atau konfigurasi sudah ada hanya karena disebut dalam PRD.

| Prioritas | Sumber | Kegunaan |
|---|---|---|
| 1 | Instruksi eksplisit pengguna dan keputusan yang disetujui | Scope, keputusan terbaru, persetujuan fase |
| 2 | `AGENTS.md` | Aturan kerja, kualitas, keamanan, batasan agent |
| 3 | `docs/prd/02-business-rules.md` dan PRD domain terkait | Aturan bisnis dan spesifikasi yang disetujui |
| 4 | `docs/implementation/<phase>.md` | Instruksi teknis fase aktif dan acceptance criteria |
| 5 | `docs/progress/decision-log.md`, `development-progress.md` | Keputusan, status dan bukti pekerjaan |
| 6 | Kode, migration, test, konfigurasi aktual | Kondisi implementasi yang harus diverifikasi |

PRD yang belum dibuat atau belum disetujui tidak boleh dianggap final. Bila terdapat konflik antara dokumen, keputusan terbaru yang disetujui berlaku; laporkan konflik dan jangan mengubah aturan bisnis sepihak. Bila spesifikasi wajib belum tersedia, selesaikan audit atau desain yang tidak berisiko lalu tandai bagian implementasi yang terblokir. Jangan menebak kontrak kritis (harga, status pembayaran, reservasi, hak akses).

## 3. Technology baseline

| Komponen | Baseline |
|---|---|
| Runtime | Node.js, versi LTS yang kompatibel; tetapkan versi pada Phase 00 |
| Framework | Express.js |
| Database | MySQL, InnoDB untuk transaksi; versi kompatibel dikunci pada Phase 00/01 |
| Database access | `mysql2/promise`, connection pool, raw SQL berparameter |
| Communication | REST HTTP/JSON |
| Authentication | JWT access token, tanpa session lokal |
| Authorization | Role-based access control (RBAC) dan resource ownership |
| Password | Argon2id; parameter ditetapkan pada PRD keamanan |
| Public Web Service | Midtrans Sandbox |
| Environment | `dotenv` / environment variables, `.env.example` tanpa secret |
| Testing | Automated tests dan Postman collection untuk demonstrasi |
| Repository | Monorepo, setiap service dapat dijalankan secara independen |
| Local development | Localhost, port berbeda, satu MySQL server dengan database logis terpisah |

Jangan mengganti Express atau MySQL, menambahkan ORM, message broker, Redis, Kubernetes, atau framework tambahan tanpa kebutuhan nyata dan persetujuan. Library kecil untuk validasi, logging, testing, HTTP client, JWT atau QR code boleh diusulkan dan dicatat dengan alasan. Gunakan lockfile dan versi dependency yang kompatibel; jangan memakai versi yang ditebak.

## 4. Batas arsitektur dan kepemilikan data

Topologi berikut merupakan baseline yang akan diperinci dalam PRD arsitektur. Port adalah alokasi yang diusulkan; audit konflik sebelum menetapkan konfigurasi aktual.

| Komponen | Port | Klasifikasi utama | Data yang dimiliki |
|---|---:|---|---|
| API Gateway | 3000 | Infrastruktur, stateless | Tidak ada database bisnis |
| Auth Service | 3001 | Stateless | Tidak ada database sendiri; autentikasi melalui User Service |
| User Service | 3002 | Persistence | Akun, kredensial hash, profil, role |
| Transport Service | 3003 | Persistence | Armada, rute, jadwal, kursi per jadwal, reservasi |
| Booking Service | 3004 | Persistence | Booking, penumpang, snapshot harga, lifecycle booking |
| Payment Service | 3005 | Persistence | Transaksi, referensi provider, status pembayaran, deduplikasi webhook |
| Ticket Service | 3006 | Persistence | E-ticket, status penerbitan dan penggunaan |
| Ticket Validation Service | 3007 | Stateless | Tidak ada database; koordinasi validasi/check-in melalui Ticket Service |
| Aggregation Service | 3008 | Aggregation | Tidak ada database bisnis; komposisi response dari service pemilik data |

- Klasifikasi mengikuti tanggung jawab utama. Persistence Service juga dapat mempunyai request handler stateless; persistence tidak berarti menyimpan session pengguna dalam memori.
- Setiap persistence service hanya membaca/menulis database miliknya. Tidak ada direct cross-database query, cross-service foreign key, atau shared business table. Gunakan ID referensi dan REST API internal.
- Auth Service tidak mempunyai database akun duplikat. Alur verifikasi kredensial harus melalui kontrak internal yang aman dengan User Service; hash password tidak boleh muncul dalam public response. Lokasi signing key dan kontrak validasi diputuskan pada PRD keamanan.
- Transport Service adalah pemilik tunggal status inventaris kursi, harga jadwal, dan reservasi. Booking Service adalah pemilik lifecycle booking. Payment Service adalah pemilik status transaksi pembayaran. Ticket Service adalah pemilik status tiket, termasuk penggunaan sekali.
- Aggregation Service hanya mengomposisi data untuk pencarian, detail/riwayat booking dan dashboard; jangan pindahkan aturan transaksi atau ownership data ke aggregator.
- Client hanya menggunakan public API Gateway. Service internal tidak boleh diekspos langsung ke client atau meneruskan internal endpoint melalui proxy wildcard. Webhook Midtrans masuk lewat rute publik khusus yang diarahkan ke Payment Service.
- Gunakan timeout, error handling, request/correlation ID, dan kontrak API untuk komunikasi antarlayanan. Jangan menganggap REST lintas service merupakan transaksi ACID tunggal.

## 5. Invarian bisnis yang wajib dijaga

Aturan detail (enum, TTL, refund, state transition, kontrak endpoint) akan difinalisasi pada PRD terkait. Pertahankan invarian berikut pada desain maupun implementasi:

1. Pelanggan tidak menciptakan rute, meminta penjemputan alamat pribadi, atau menetapkan harga. Admin mengelola data perjalanan; petugas hanya diberi kewenangan yang diperlukan.
2. Satu jadwal memakai satu rute dan satu armada; rute dapat digunakan pada banyak jadwal. Kursi tersedia per jadwal, bukan per rute. Cegah bentrok penggunaan armada pada jadwal yang tumpang tindih sesuai aturan jadwal yang nanti disetujui.
3. Harga booking dihitung dari data jadwal tepercaya di server dan disimpan sebagai snapshot; jangan mempercayai nominal dari client. Gunakan representasi uang yang tepat (IDR rupiah integer atau DECIMAL dengan aturan yang konsisten), bukan floating point untuk transaksi.
4. Reservasi kursi harus atomik dalam database Transport Service menggunakan transaksi, locking/conditional update dan constraint yang tepat. Pola baca-ketersediaan lalu update tanpa proteksi bukan implementasi yang sah.
5. Hold kursi mempunyai waktu kedaluwarsa dan identitas pemilik reservasi/booking. Release atau confirm hanya boleh berlaku terhadap hold yang sesuai; jangan melepas kursi yang sudah menjadi milik booking lain.
6. Pembayaran dikonfirmasi berdasarkan status provider yang diverifikasi server, bukan redirect browser atau callback client. Nominal, order ID, status dan keterkaitan dengan booking harus cocok.
7. Proses lintas database harus dapat dipulihkan: gunakan langkah idempotent, kompensasi yang disetujui, dan rekonsiliasi jika komunikasi gagal. Jangan melakukan blind retry terhadap operasi mutasi yang tidak idempotent.
8. Tangani perlombaan expiry vs pembayaran, webhook duplikat/out-of-order, serta pembayaran berhasil setelah hold hilang. Jangan menerbitkan tiket atau mengambil kursi booking lain pada kondisi ambigu. Kebijakan refund/penyelesaian manual dan status pengecualian harus disetujui sebelum fase terkait.
9. E-ticket hanya diterbitkan setelah pembayaran sah, booking terkonfirmasi dan kursi final. Penerbitan ulang untuk booking yang sama tidak boleh membuat tiket ganda. Check-in harus atomik dan mencegah pemakaian ulang tiket; QR tidak memuat data pribadi sensitif.
10. Pelanggan hanya boleh melihat resource miliknya. Admin dan petugas dibatasi sesuai role; petugas tidak otomatis memperoleh seluruh hak admin.

Di luar scope awal: marketplace multioperator, tarif dinamis kompleks, pemesanan perjalanan privat, GPS real-time, aplikasi pengemudi, integrasi pembayaran production, dan frontend. Jangan menambahkan fitur ini tanpa perubahan scope yang disetujui.

## 6. Struktur kode dan coding standards

Rancangan awal repository (bukan perintah untuk membuat semua direktori sekaligus):

```text
travel-booking-microservices/
├── AGENTS.md
├── README.md
├── docs/
│   ├── prd/
│   ├── implementation/
│   └── progress/
├── apps/
│   ├── api-gateway/
│   ├── auth-service/
│   ├── user-service/
│   ├── transport-service/
│   ├── booking-service/
│   ├── payment-service/
│   ├── ticket-service/
│   ├── ticket-validation-service/
│   └── aggregation-service/
├── packages/             # shared infrastructure utilities only
├── tests/                # cross-service and end-to-end tests
└── postman/              # collection and safe environment template
```

Untuk service, gunakan lapisan `routes`, `controllers`, `services`, `repositories` (hanya service yang membutuhkan persistence), `middlewares`, `validators`, `clients` (HTTP internal/external), `config`, dan `tests` sesuai kebutuhan. Migration dan seed berada di domain pemilik database. Jangan membuat folder kosong atau abstraction tanpa kegunaan.

### Aturan implementasi

- Pilih satu module system (ESM atau CommonJS) dan gaya penamaan pada Phase 00. Ikuti pola kode aktual yang sudah disetujui.
- Controller menangani HTTP; service menangani aturan bisnis; repository menangani SQL. Middleware menangani concerns lintas endpoint. Jangan menumpuk query, validasi bisnis dan response formatting dalam route handler.
- Gunakan nama yang menggambarkan tanggung jawab, fungsi terfokus, parameter eksplisit, dan error handling terpusat. Hindari hardcoded URL, port, secret, magic number dan status string tersebar.
- Reuse utilitas yang benar-benar umum (logger, response/error helpers, validasi token, HTTP client) bila diperlukan. Jangan berbagi business logic atau repository yang menghilangkan independensi service.
- Gunakan async/await secara konsisten dan pastikan error asynchronous diteruskan ke error handler sesuai versi Express yang dipilih.
- Gunakan `mysql2` parameterized query untuk semua nilai input. Identifier dinamis (mis. kolom sorting) harus melalui allowlist. Transaksi memakai satu koneksi yang di-acquire dari pool, dengan commit/rollback dan release dalam `finally`.
- Gunakan migration yang dapat dilacak, seed deterministik, index dan constraint berdasarkan query serta invarian bisnis. Jangan mengubah schema manual tanpa mencatat migration yang sesuai.
- Pisahkan konfigurasi development/test dari production. Jangan gunakan data pribadi nyata untuk seed atau test.
- Jangan menulis ulang kode yang masih layak atau melakukan refactor lintas domain di luar fase. Audit dan manfaatkan implementasi yang sudah ada sebelum menambahkan file baru.
- Dokumentasikan komentar hanya untuk keputusan non-obvious, kontrak penting, atau risiko konsistensi; jangan menjelaskan sintaks yang sudah jelas.

## 7. Standar keamanan minimum

| Area | Persyaratan |
|---|---|
| Password | Hash Argon2id, salt dari library, tidak disimpan/dicatat sebagai plaintext |
| JWT | Verifikasi signature, algorithm allowlist, expiry, issuer/audience sesuai desain; jangan sekadar decode; signing key hanya tersedia pada penerbit token |
| Authorization | Deny by default untuk rute protected, cek role dan ownership di service pemilik resource, bukan gateway saja |
| Internal service | Identitas service dan izin endpoint internal; jangan percaya header role/user buatan client; gateway harus membuang header internal yang datang dari luar |
| Transport security | HTTP hanya untuk localhost development; HTTPS/TLS untuk akses publik dan sesuai threat model antarlayanan di deployment |
| Database | Kredensial per service, least privilege, migration privilege terpisah jika memungkinkan; query parameterized |
| Input | Validasi body, query, path, batas ukuran request; rate limit login dan endpoint berisiko |
| Midtrans | Sandbox saja; server key pada Payment Service; verifikasi notifikasi dengan mekanisme resmi provider dan cek status/nominal/order ID; webhook idempotent |
| Secrets | `.env` di-ignore; `.env.example` placeholder; jangan tampilkan token, password, key, atau data pembayaran sensitif pada log/dokumen |
| Logging | Correlation ID, metadata operasional dan audit tindakan kritis; redaksi PII dan secret |
| Errors | Response publik tidak membocorkan stack trace, query, connection string atau detail internal |

Mekanisme final seperti format service credential, TTL JWT, refresh token, dan signature verification mengikuti PRD keamanan. Jangan mengimplementasikan mekanisme sementara yang melemahkan keamanan hanya agar demo berhasil. Jangan menonaktifkan authorization, signature verification, atau constraint untuk melewati test.

## 8. Workflow AI Agent dan phase gate

Kerjakan hanya fase yang diminta secara eksplisit. Pembuatan dokumentasi bukan izin untuk memulai implementasi.

| Tahap | Tindakan |
|---|---|
| 1 — Context discovery | Baca instruksi pengguna, AGENTS.md, dokumen fase, keputusan terakhir dan file kode terkait. |
| 2 — Pre-audit | Cek git status, struktur project, runtime/dependency, konfigurasi, port, migration dan test yang relevan; gunakan pemeriksaan read-only dahulu. |
| 3 — Plan | Tetapkan scope, file yang akan disentuh, risiko, test, dependensi dan blocker. Jika desain belum disetujui, jangan mengunci keputusan kritis sendiri. |
| 4 — Implementation | Kerjakan perubahan minimal sesuai acceptance criteria; tidak melanjutkan fase lain. |
| 5 — Verification | Jalankan test dan pemeriksaan yang relevan; periksa negative paths, boundary case, security dan konsistensi data. |
| 6 — Review | Audit clean code, duplikasi, ownership, error handling, perubahan schema/kontrak, dan kebocoran secret. |
| 7 — Documentation | Perbarui README/kontrak bila terdampak, progress dan decision log dengan hasil aktual. |
| 8 — Approval checkpoint | Laporkan bukti, keterbatasan, risiko dan pekerjaan tersisa; berhenti sampai pengguna menyetujui fase berikutnya. |

Jangan mengubah status fase menjadi `APPROVED` tanpa persetujuan pengguna. Fase yang telah diuji tetapi belum disetujui dapat berstatus `READY_FOR_REVIEW`. Gunakan status `NOT_STARTED`, `IN_PROGRESS`, `BLOCKED`, `READY_FOR_REVIEW`, `APPROVED` secara konsisten. Jangan menyatakan semua pengujian lulus bila belum dijalankan.

### Perubahan berisiko yang memerlukan persetujuan eksplisit

- Mengubah aturan bisnis, scope, service boundary, kontrak yang sudah disetujui atau struktur database yang mengandung data.
- Menjalankan DROP/TRUNCATE, reset database, migration destruktif atau menghapus data existing. Gunakan database development/test yang terverifikasi; rancang backup/rollback terlebih dahulu.
- Menghapus perubahan pengguna, menjalankan `git reset --hard`, force push, commit/push/merge tanpa diminta, atau mengganti konfigurasi di luar project.
- Mengakses production, membuat pembayaran nyata, mengirim data pribadi ke layanan eksternal, atau menambahkan dependency/infrastruktur besar.

Jika audit menemukan blocker, pertahankan kondisi yang aman. Laporkan perintah yang gagal (dengan secret disamarkan), dampak, dan cara resolusi; jangan memalsukan output atau melakukan perubahan di luar scope.

## 9. Roadmap dan dokumen fase

Dokumen desain pada `docs/prd/` diselesaikan dan disetujui sebelum implementasi yang bergantung padanya. Urutan implementasi:

| Fase | Dokumen | Target |
|---|---|---|
| 00 | `00-project-initialization.md` | Repository, toolchain, struktur dan konvensi |
| 01 | `01-database-foundation.md` | MySQL, database ownership, migration, seed |
| 02 | `02-api-gateway-foundation.md` | Gateway, routing, health, middleware |
| 03 | `03-auth-and-user-service.md` | Akun, login, JWT, RBAC |
| 04 | `04-transport-service.md` | Armada, rute, jadwal, inventaris, hold kursi |
| 05 | `05-booking-service.md` | Lifecycle booking, orkestrasi reservasi |
| 06 | `06-payment-service.md` | Midtrans Sandbox, webhook, rekonsiliasi |
| 07 | `07-ticket-service.md` | E-ticket, QR dan Ticket Validation Service |
| 08 | `08-aggregation-service.md` | Search, detail/riwayat, dashboard |
| 09 | `09-integration-and-testing.md` | Integration, E2E dan security tests |
| 10 | `10-final-audit.md` | Audit arsitektur, kualitas, keamanan, demo |

## 10. Testing dan Definition of Done

Setiap fase harus mempunyai acceptance criteria yang dapat dibuktikan. Gunakan unit test untuk logika, integration test dengan database test terpisah, contract test untuk komunikasi antarlayanan, dan E2E test untuk alur utama sesuai fase. Postman digunakan sebagai demonstrasi, bukan pengganti test otomatis untuk kondisi konkurensi atau retry.

Skenario wajib diuji pada fase yang relevan:

| Area | Skenario minimum |
|---|---|
| Auth | Login valid/tidak valid, token invalid/expired, role salah, akses resource pengguna lain |
| Transport | CRUD sesuai role, jadwal tidak valid, kapasitas dan inventaris per jadwal |
| Booking | Dua request paralel terhadap kursi sama (maksimal satu sukses), hold expiry, retry idempotent, kegagalan service |
| Payment | Nominal/order mismatch, signature invalid, webhook duplikat/out-of-order, timeout, pembayaran terlambat |
| Ticket | Tidak terbit sebelum booking terkonfirmasi, penerbitan idempotent, QR invalid, check-in paralel (maksimal satu penggunaan sukses) |
| Aggregation | Respons sesuai kontrak, ownership, timeout dan kegagalan upstream tanpa data palsu |
| Database | Constraint, rollback transaksi, migration dan pemisahan akses database |

Definition of Done untuk fase aktif:

- [ ] Semua acceptance criteria fase terpenuhi atau pengecualian disetujui secara eksplisit.
- [ ] Implementasi mengikuti service ownership, API contract, business rules, dan security requirements.
- [ ] Test relevan dijalankan; PASS/FAIL/NOT RUN dan alasannya dicatat secara faktual.
- [ ] Tidak ada secret ter-commit, query tidak aman, bypass keamanan, atau duplikasi yang tidak perlu.
- [ ] Migration/konfigurasi dan README diperbarui jika diperlukan; progress mencatat bukti hasil.
- [ ] Tidak ada blocker kritis atau pekerjaan wajib yang disembunyikan.
- [ ] Hasil dilaporkan dan fase menunggu persetujuan sebelum melanjutkan.

## 11. Format laporan setelah eksekusi fase

Gunakan format ringkas, faktual dan dapat diverifikasi:

```markdown
## Phase XX — <Nama>
Status: READY_FOR_REVIEW | BLOCKED | IN_PROGRESS

### Scope dan hasil
- <Acceptance criterion dan hasil aktual>

### Perubahan file
- <Path>: <tujuan perubahan>

### Validasi
| Pemeriksaan / perintah | Hasil | Bukti atau alasan |
|---|---|---|
| <test/command> | PASS / FAIL / NOT RUN | <output ringkas> |

### Keputusan, risiko dan blocker
- <Keputusan baru / deviasi / risiko; tulis Tidak ada jika memang tidak ada>

### Checkpoint
- <Yang perlu disetujui sebelum fase berikutnya>
```

Perbarui `docs/progress/development-progress.md` dan `docs/progress/decision-log.md` ketika file tersebut sudah tersedia sesuai tahap dokumentasi. Bedakan keputusan usulan dengan keputusan yang benar-benar disetujui. Jangan mengarang hasil test, status file, atau hasil integrasi eksternal.


Use available agent skills selectively based on the active task. Apply Karpathy Guidelines, DRY, KISS, YAGNI, SOLID, and Separation of Concerns proportionately. Always inspect existing implementations before introducing new code, utilities, dependencies, or business logic. Preserve microservice ownership and avoid unnecessary abstractions. Load only relevant PRD sections, source files, and skill references using progressive disclosure. Prefer targeted searches, minimal diffs, concise tool outputs, and single-agent execution unless delegation provides measurable benefits. Use Code Simplifier for focused post-implementation reviews, Systematic Debugging for failures, and Verification Before Completion before reporting success. Never sacrifice correctness, security, transaction integrity, or required testing to reduce token consumption.