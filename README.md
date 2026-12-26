# Travel & Bus Booking Microservices

Backend sistem pemesanan tiket travel dan bus terjadwal dengan Express.js, MySQL, REST API, dan Midtrans Sandbox. Dikembangkan sebagai studi kasus tugas kelompok arsitektur microservices kategori E-commerce.

**Status project:** implementasi backend hingga Aggregation Service tersedia. Status review, bukti test dan batasan integrasi ada di `docs/progress/development-progress.md`; Phase 09 belum dimulai.

## 1. Overview

Sistem melayani satu perusahaan travel dan bus (single operator) yang memiliki banyak armada, rute dan jadwal. Admin membuat data perjalanan dan menentukan harga. Pelanggan tidak meminta pembuatan rute baru: mereka mencari jadwal yang telah dipublikasikan, memilih kursi, memesan, melakukan pembayaran online, dan memperoleh e-ticket. Petugas memvalidasi tiket pada keberangkatan.

Contoh: admin membuat rute Surabaya–Jakarta, menetapkan armada, jadwal, harga Rp350.000 dan kapasitas 30 kursi. Pelanggan memilih jadwal yang tersedia. Data tersebut hanya ilustrasi, bukan layanan perjalanan nyata.

### Tujuan

- Mempermudah pemesanan perjalanan secara digital dengan inventaris kursi yang konsisten.
- Menerapkan Stateless, Persistence dan Aggregation Microservices dengan tanggung jawab dan keamanan yang jelas.
- Menunjukkan komunikasi REST antarlayanan, database ownership, serta integrasi public web service menggunakan Midtrans Sandbox.
- Menyediakan backend yang dapat diuji secara independen dan didemonstrasikan melalui Postman atau client API.

## 2. Scope fitur

| Aktor | Fitur yang direncanakan |
|---|---|
| Pelanggan | Registrasi/login, pencarian perjalanan, pemilihan kursi, booking, pembayaran, e-ticket, detail dan riwayat booking |
| Admin | Login, mengelola armada/rute/jadwal/harga, memantau booking, pembayaran, dan dashboard |
| Petugas | Login, validasi tiket dan pencatatan check-in sesuai kewenangan |
| Midtrans | Pembuatan transaksi sandbox dan notifikasi status pembayaran |

Tidak termasuk frontend, marketplace multioperator, permintaan rute pribadi, GPS tracking real-time, layanan antar-jemput alamat pribadi, tarif dinamis kompleks, dan transaksi pembayaran production. Detail role, status, expiry, kebijakan pembatalan/refund, dan acceptance criteria akan dikunci dalam PRD sebelum implementasi terkait.

## 3. Technology stack

| Komponen | Teknologi |
|---|---|
| Runtime | Node.js (versi ditetapkan pada Phase 00) |
| Backend | Express.js |
| Database | MySQL (InnoDB; versi ditetapkan pada Phase 00/01) |
| Driver | `mysql2/promise`, raw parameterized SQL |
| Architecture | Microservices, monorepo |
| API | REST HTTP/JSON, Express API Gateway |
| Security | JWT, RBAC, ownership checks, Argon2id, internal service authentication |
| Payment | Midtrans Sandbox |
| Testing | Automated tests dan Postman |
| Local runtime | Satu MySQL server, beberapa database logis, port service berbeda |

Baseline tidak membutuhkan ORM, Redis, message broker, Kubernetes atau frontend. Dependency dan versi aktual akan dicatat setelah ditetapkan dan diuji.

## 4. Architecture overview

```mermaid
flowchart TB
    CLIENT[Client / Postman] --> GW[API Gateway :3000]
    GW --> AUTH[Auth :3001]
    GW --> USER[User :3002]
    GW --> TR[Transport :3003]
    GW --> BOOK[Booking :3004]
    GW --> PAY[Payment :3005]
    GW --> TICKET[Ticket :3006]
    GW --> VALID[Ticket Validation :3007]
    GW --> AGG[Aggregation :3008]

    AUTH --> USER
    BOOK --> TR
    PAY --> BOOK
    BOOK --> TICKET
    VALID --> TICKET
    AGG --> USER
    AGG --> TR
    AGG --> BOOK
    AGG --> PAY
    AGG --> TICKET
    PAY --> MID[Midtrans Sandbox]
    MID -->|Webhook route| GW

    USER --> UDB[(user_db)]
    TR --> TDB[(transport_db)]
    BOOK --> BDB[(booking_db)]
    PAY --> PDB[(payment_db)]
    TICKET --> KDB[(ticket_db)]
```

Diagram adalah topologi konseptual, bukan sequence diagram lengkap. Arah komunikasi detail, rute publik/internal, kompensasi kegagalan, dan autentikasi antarlayanan akan ditentukan pada PRD arsitektur dan API contract. Panah gateway ke suatu service tidak berarti seluruh endpoint service tersebut bersifat publik.

### Service directory dan port allocation (rencana)

| Service | Port | Tipe utama | Database logis yang diusulkan |
|---|---:|---|---|
| API Gateway | 3000 | Infrastruktur / Stateless | — |
| Auth Service | 3001 | Stateless | — |
| User Service | 3002 | Persistence | `user_db` |
| Transport Service | 3003 | Persistence | `transport_db` |
| Booking Service | 3004 | Persistence | `booking_db` |
| Payment Service | 3005 | Persistence | `payment_db` |
| Ticket Service | 3006 | Persistence | `ticket_db` |
| Ticket Validation Service | 3007 | Stateless | — |
| Aggregation Service | 3008 | Aggregation | — |
| Midtrans Sandbox | External HTTPS | Public Web Service | Dikelola provider |

Terdapat 8 microservices internal, 1 API Gateway, 5 database logis yang terisolasi berdasarkan ownership, dan 1 layanan eksternal. Nama database dan port masih baseline, bukan bukti bahwa resource tersebut telah dibuat. API Gateway tidak dihitung sebagai business microservice.

Persistence service hanya mengakses database sendiri. Transport mengelola rute, armada, jadwal dan kursi dalam satu bounded domain agar tidak memecah CRUD menjadi service yang terlalu kecil. Auth dan Ticket Validation tidak mempunyai penyimpanan bisnis sendiri; Aggregation menggabungkan data melalui API tanpa mengambil alih transaksi.

## 5. Core business flow

```mermaid
flowchart TD
    A[Admin menetapkan rute, armada, jadwal, harga] --> B[Publikasikan jadwal dan inventaris kursi]
    B --> C[Pelanggan mencari perjalanan]
    C --> D[Pilih jadwal dan kursi]
    D --> E{Reservasi kursi berhasil?}
    E -->|Tidak| C
    E -->|Ya| F[Booking menunggu pembayaran]
    F --> G[Transaksi Midtrans Sandbox]
    G --> H{Pembayaran terverifikasi?}
    H -->|Belum / gagal| I[Tunggu sesuai aturan expiry / release]
    H -->|Ya| J{Hold dan booking dapat dikonfirmasi?}
    J -->|Tidak| K[Rekonsiliasi pengecualian; jangan terbitkan tiket]
    J -->|Ya| L[Konfirmasi booking dan kursi]
    L --> M[Terbitkan e-ticket]
    M --> N[Petugas validasi dan check-in]
```

Harga berasal dari jadwal di server. Reservasi kursi harus atomik per jadwal dan memiliki expiry. Pembayaran hanya dianggap berhasil setelah diverifikasi Payment Service. Tiket hanya diterbitkan ketika booking dan kursi telah dikonfirmasi. Mekanisme penanganan pembayaran terlambat dan refund akan dirinci pada aturan bisnis; diagram tidak menetapkan kebijakan refund secara sepihak.

## 6. Repository layout (target)

```text
travel-booking-microservices/
├── AGENTS.md
├── README.md
├── docs/
│   ├── prd/
│   │   ├── 00-project-overview.md
│   │   ├── 01-product-requirements.md
│   │   ├── 02-business-rules.md
│   │   ├── 03-system-architecture.md
│   │   ├── 04-database-architecture.md
│   │   ├── 05-api-contract.md
│   │   ├── 06-security-architecture.md
│   │   ├── 07-business-process-flow.md
│   │   └── 08-development-roadmap.md
│   ├── implementation/
│   │   ├── 00-project-initialization.md
│   │   ├── 01-database-foundation.md
│   │   ├── 02-api-gateway-foundation.md
│   │   ├── 03-auth-and-user-service.md
│   │   ├── 04-transport-service.md
│   │   ├── 05-booking-service.md
│   │   ├── 06-payment-service.md
│   │   ├── 07-ticket-service.md
│   │   ├── 08-aggregation-service.md
│   │   ├── 09-integration-and-testing.md
│   │   └── 10-final-audit.md
│   └── progress/
│       ├── development-progress.md
│       └── decision-log.md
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
├── packages/
├── tests/
└── postman/
```

Pada tahap ini hanya `AGENTS.md` dan `README.md` yang disiapkan. Struktur di atas adalah target pengembangan, bukan daftar file yang sudah dibuat.

## 7. Getting started — persiapan lokal

### Prasyarat aktual (Phase 00)

- Runtime lokal yang direkomendasikan: Node.js `24.12.0` sesuai `.nvmrc` (`nvm use 24.12.0`). Batas historis backend pada `engines.node` adalah `>=18.8.0`; frontend memerlukan minimal Node 20. Native Argon2 pada perangkat ini crash dengan Node 20.20.0 dan sudah diverifikasi berjalan dengan Node 24.12.0. Pada Windows, `npm run start:all` otomatis mencoba runtime `.nvmrc` yang sudah terpasang di `NVM_HOME` bila runtime terminal gagal memuat Argon2; tidak mengubah pilihan Node global.
- Express.js `5.3.0`, `dotenv@16.4.7`, ESLint `8.57.1` (terkunci di `package-lock.json`).
- MySQL Server `8.0.30` (Laragon, port `3306`, InnoDB) untuk Phase 01 ke atas.
- Git dan Postman.
- Akun Midtrans Sandbox pada Phase 06.

### Perintah yang sudah diverifikasi (Phase 00 & Phase 01)

```bash
npm ci
npm run lint
npm test
npm run test:smoke
npm run db:preflight -- --env=dev
npm run db:provision -- --env=dev        # dry-run plan (tambah --apply untuk eksekusi)
npm run db:migrate -- --env=dev
npm run db:verify -- --env=dev
npm run db:seed -- --env=dev
npm run test:db
npm run start --workspace apps/api-gateway
npm run start:all
```

Untuk menambahkan perjalanan demo pada tujuh hari berikutnya (kalender WIB), jalankan `node scripts/db/demo-trips.js` setelah foundation seed tersedia. Script khusus database development lokal ini memakai rute dan armada aktif `SBY-JKT`, `JKT-SBY`, `YOG-BDG`, `BUS-001`, dan `TRAVEL-001`; membuat inventaris melalui domain service lalu mempublikasikan jadwal. Jadwal yang sudah cocok dilewati saat dijalankan ulang pada hari yang sama. Data lama tidak dihapus atau digeser; konflik jadwal tetap ditolak.

- `GET /health/live` mengembalikan `200 { "status": "UP" }` pada semua 9 scaffold.
- `GET /health/ready` mengembalikan `200` bila konfigurasi dan dependensi (database, key) service tersedia, dan `503 { "status": "NOT_READY" }` bila belum (mis. smoke test tanpa `.env`).
- Rute `/api/v1/*` dan `/internal/v1/*` yang tidak terdaftar mengembalikan `404` dengan error envelope tersanitasi; rute `/internal/v1/*` tidak dapat dijangkau lewat Gateway.

Pemeriksaan awal yang bersifat read-only dan dapat dijalankan apabila tool sudah terpasang:

```bash
node --version
npm --version
mysql --version
git --version
```

Gunakan MySQL development/test yang benar, bukan database production atau database project lain. Jangan membuat database atau mengubah user MySQL sebelum Phase 01 disetujui. Jangan mengirim password database atau server key melalui chat/log.

### Setup workflow yang direncanakan

1. Selesaikan dokumen desain yang relevan dan dapatkan persetujuan.
2. Phase 00: inisialisasi package/workspaces, scripts, lint/test, struktur service dan `.env.example`.
3. Phase 01: buat database logis, user database, migration, seed, serta uji akses tiap service.
4. Phase 02 dan seterusnya: jalankan service yang telah diimplementasikan pada port yang dialokasikan; uji melalui API Gateway.
5. Phase 06: konfigurasi Midtrans Sandbox dan endpoint webhook; uji melalui mekanisme callback yang dapat dijangkau provider (misalnya HTTPS tunnel yang disetujui atau lingkungan pengujian). Localhost saja tidak dapat menerima notifikasi eksternal secara langsung.

Perintah `npm install`/`npm ci`, menjalankan semua service, migration, seed dan test akan dituliskan dengan nama script yang **benar-benar ada** setelah package dan scripts dibuat. Belum ada perintah start project yang dapat diklaim berfungsi pada tahap dokumentasi ini.

### Environment configuration (rencana)

Setiap service mempunyai environment yang relevan, dengan `.env.example` dan secret lokal yang tidak masuk Git. Nama variabel di bawah adalah rancangan awal, akan diselaraskan dengan implementasi pada Phase 00/01/06.

| Variabel | Contoh non-secret / keterangan |
|---|---|
| `NODE_ENV` | `development` |
| `PORT` | Port sesuai masing-masing service |
| `DB_HOST` | `127.0.0.1` |
| `DB_PORT` | `3306` (cek konfigurasi lokal aktual) |
| `DB_NAME` | Database pemilik service |
| `DB_USER` / `DB_PASSWORD` | Kredensial khusus service; bukan root untuk runtime |
| `*_SERVICE_URL` | URL service yang memang menjadi dependensi |
| JWT config | Signing/verification key, issuer, audience, expiry; nama dan strategi dikunci pada PRD keamanan |
| Internal auth config | Kredensial antarlayanan; hanya untuk service berwenang |
| `MIDTRANS_ENV` | `sandbox` |
| `MIDTRANS_SERVER_KEY` | Secret Payment Service; placeholder saja dalam example |
| `MIDTRANS_CLIENT_KEY` | Hanya bila diperlukan oleh integrasi client yang dipilih |
| `MIDTRANS_MERCHANT_ID` | Bila diperlukan oleh konfigurasi/kontrak provider yang dipilih |

Service tanpa persistence tidak memerlukan kredensial database. Gateway tidak memerlukan Midtrans server key. Jangan menambahkan seluruh secret ke semua service.

## 8. API dan testing strategy

API Gateway direncanakan sebagai satu entry point publik di `http://localhost:3000` untuk development. Endpoint, HTTP method, payload, status code, versi API dan role akan didefinisikan dalam `docs/prd/05-api-contract.md`. Endpoint health/readiness dan routing internal akan ditetapkan pada fase gateway; belum ada endpoint yang diklaim aktif.

Pengujian yang direncanakan mencakup autentikasi dan RBAC, pengelolaan jadwal, reservasi kursi simultan, expiry, pembayaran sandbox, webhook invalid/duplikat, penerbitan tiket, check-in sekali pakai, dan aggregation ketika upstream gagal. Gunakan database test terpisah, data fiktif, serta Postman collection tanpa secret. Automated test wajib untuk concurrency dan idempotency; demonstrasi Postman tidak membuktikan keduanya secara otomatis.

## 9. Security overview

JWT digunakan untuk identitas pengguna dan RBAC untuk pembatasan hak akses; ownership diperiksa pada resource pemilik. Password disimpan sebagai hash Argon2id. SQL menggunakan parameterized query, akun database dibatasi sesuai service, dan komunikasi internal membutuhkan identitas service yang sah. Integrasi Midtrans memverifikasi notifikasi dan nominal transaksi di server. Secret hanya tersedia pada service yang membutuhkannya. Akses publik selain localhost menggunakan HTTPS/TLS.

Spesifikasi detail, kontrol per service, dan diagram keamanan berada pada PRD keamanan yang akan disusun. Tidak ada klaim bahwa kontrol keamanan sudah diterapkan atau teruji saat ini.

## 10. Development roadmap

Status per fase mengikuti sumber kebenaran [docs/progress/development-progress.md](docs/progress/development-progress.md) (disalin di sini 2026-12-19; bila berbeda, ledger yang berlaku).

| Fase | Fokus | Status |
|---|---|---|
| 00 | Project initialization | READY_FOR_REVIEW |
| 01 | Database foundation | READY_FOR_REVIEW |
| 02 | API Gateway foundation | READY_FOR_REVIEW |
| 03 | Auth and User Service | APPROVED |
| 04 | Transport Service | APPROVED |
| 05 | Booking Service | APPROVED |
| 06 | Payment Service | BLOCKED (gate penutupan sesi setelah pemilihan metode belum tuntas) |
| 07 | Ticket dan Ticket Validation Service | BLOCKED (mengikuti gate Phase 06) |
| 08 | Aggregation Service | READY_FOR_REVIEW |
| 09 | Integration and testing | APPROVED dengan deviasi tercatat |
| 10 | Final audit and demo readiness | APPROVED |

Pengujian terintegrasi: `npm run test:e2e` (proses nyata + MySQL, tanpa provider), `npm run test:perf` (opt-in), `npm run postman:build` lalu import `postman/travel-booking.postman_collection.json` (lihat `postman/README.md`). Bukti provider Sandbox nyata dijalankan manual: `RUN_MIDTRANS_SANDBOX=1 node --test tests/database/phase07-ticket.test.js` (lihat `docs/SETUP-NEW-DEVICE.md`).

## 11. Panduan kontribusi dan AI Agent

Baca [AGENTS.md](AGENTS.md) sebelum mengubah kode. Agent mengaudit kondisi aktual, membaca PRD fase aktif, mengimplementasikan scope yang disetujui, menjalankan test, melaporkan bukti dan blocker, lalu berhenti pada approval checkpoint. Jangan melanjutkan fase secara otomatis atau membuat fitur di luar scope.

Ketika dokumen perancangan dan implementasi dibuat, simpan sesuai struktur `docs/` di atas. Catat keputusan dan hasil pengujian pada progress/decision log setelah tersedia. Jangan menyimpan credentials, token, data pelanggan nyata, atau output log sensitif dalam repository.

## 12. Next step

Setelah dokumentasi utama ini ditinjau, susun `docs/prd/00-project-overview.md`, kemudian kebutuhan produk, aturan bisnis, arsitektur, database, API contract, keamanan, process flow, dan roadmap. Implementasi kode baru dimulai setelah spesifikasi yang diperlukan disetujui.
# bus_service_project

## Aggregation Service (Phase 08)

Delapan endpoint GET melalui Gateway: `/api/v1/trips`, `/trips/:schedule_id`, `/trips/:schedule_id/seats`, `/bookings`, `/bookings/:booking_id`, `/admin/bookings`, `/admin/dashboard`, dan `/operator/schedules/:schedule_id/manifest` (semua memakai prefix `/api/v1`). Service tidak mempunyai database dan hanya membaca 14 kontrak internal resmi.

Jalankan `npm.cmd run keys:dev` untuk menambahkan kunci Aggregation dan scope baca pada registry tanpa meregenerasi kunci service yang lengkap. Pada `apps/aggregation-service/.env`, isi `ACCESS_JWT_PUBLIC_KEYS_FILE=../../keys/access-public-keys.json`, `SERVICE_SIGNING_KEY_FILE=../../keys/aggregation-service-private.pem`, dan `SERVICE_SIGNING_KID=agg-svc-dev-v1`. Aktifkan `aggregation-service` pada `GATEWAY_ENABLED_OWNERS`. Restart service pemilik dan Gateway agar registry/config terbaru dimuat. Tidak ada migration Phase 08.

Search menerima kota, tanggal WIB, pagination dan filter BUS/TRAVEL opsional. Detail booking memerlukan Payment dan Ticket; kegagalan live Transport ditandai sebagai sumber tidak tersedia dengan snapshot historis tetap utuh. Dashboard memakai periode WIB setengah terbuka `from`/`to`, maksimum 366 hari; sumber gagal menghasilkan metrik `null`, sedangkan nol hanya berasal dari pembacaan yang berhasil. Manifest memerlukan operator aktif yang ditugaskan dan mencakup tiket ISSUED/USED dengan metadata `ISSUED_TICKETS`.

Koleksi demonstrasi: `postman/aggregation-service.postman_collection.json`. Verifikasi terfokus: `npm.cmd --workspace @travel-booking/aggregation-service test` dan `node --test tests/database/phase08-aggregation.test.js`. Test database memakai schema test yang sudah diprovision; suite berjalan berurutan karena berbagi antrean recovery. Skenario race di dalam suite tetap paralel.
