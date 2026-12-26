# Phase 00 — Project Initialization

**Project:** Travel & Bus Booking Microservices  
**Document:** IMP-00 · v1.0 (proposed)  
**Document status:** READY_FOR_REVIEW (design only)  
**Implementation status:** NOT_STARTED  
**Target:** AI Agent / backend developer  
**Location:** `docs/implementation/00-project-initialization.md`  
**Delivery gate:** RD-00, PRD-08 §4  
**Next phase:** IMP-01 — Database Foundation, only after explicit approval.

> Instruksi eksekusi untuk AI Agent. Pembuatan dokumen ini bukan izin mengubah repository, menginstal dependency, menjalankan service, membuat database, atau menggunakan layanan pembayaran. Setelah pengguna memberikan instruksi implementasi Phase 00 dan menyetujui baseline yang relevan, jalankan langkah di bawah berdasarkan kondisi repository aktual. Pertahankan kode yang telah memenuhi spesifikasi; jangan membangun ulang dari nol tanpa alasan.

## 1. Objective

Menyiapkan fondasi monorepo backend yang konsisten, modular, reproducible, dan aman untuk pengembangan delapan microservices dan satu API Gateway menggunakan Express.js. Fase ini menghasilkan struktur aplikasi, konfigurasi, lifecycle server, tooling, test dasar, serta dokumentasi yang dapat digunakan fase berikutnya tanpa refactor besar.

Fase ini hanya membuktikan kesiapan fondasi teknis. Sistem belum mampu memproses registrasi, perjalanan, reservasi, pembayaran, penerbitan tiket atau check-in. Tidak ada klaim business readiness atau production readiness.

| ID | Target | Evidence |
|---|---|---|
| INIT-O01 | Audit repository dan environment aktual | Inventory, versi, status Git, konflik dan keputusan |
| INIT-O02 | Toolchain Node/Express/npm yang reproducible | Version baseline, lockfile, instalasi bersih |
| INIT-O03 | Sembilan aplikasi independen | Struktur, scripts, port registry dan smoke test |
| INIT-O04 | Konfigurasi terisolasi dan secret-safe | `.env.example`, validasi, ignore checks |
| INIT-O05 | Standar kode dan error/logging dasar | Source paths, lint, unit/HTTP tests |
| INIT-O06 | Handoff fase 01 yang dapat diverifikasi | README aktual, progress dan decision record |

## 2. Prerequisites and approved decisions

### 2.1 Approval before implementation

- Pengguna telah menginstruksikan eksekusi Phase 00 secara eksplisit dan menyetujui baseline perancangan yang relevan (RD-D01). Permintaan menyusun PRD berikutnya tidak dihitung sebagai approval implementasi.
- `AGENTS.md`, `README.md`, dan PRD-00–08 tersedia dalam repository atau referensi yang dapat diakses agent.
- Repository target, working directory, environment development/test dan izin perubahan lokal jelas. Tidak boleh menginisialisasi repo baru di lokasi lain tanpa persetujuan.
- Node.js, package manager, dan Git dapat diperiksa; akses registry dependency diperlukan apabila instalasi belum tersedia. Jika akses terbatas, gunakan package/lockfile yang sudah ada sejauh aman dan laporkan tes yang terblokir.
- MySQL client/server hanya diinventarisasi; tidak perlu akun root, password, database siap, atau koneksi Midtrans untuk menyiapkan fondasi Phase 00. Ketidaktersediaannya dicatat sebagai prerequisite Phase 01/06, bukan bukti bahwa keduanya telah siap.

### 2.2 Decision register for this phase

| ID | Decision | Initial proposal | Verification / approval |
|---|---|---|---|
| INIT-D01 | Runtime | Node.js LTS yang masih didukung, kompatibel dengan OS aktual | Periksa versi lokal dan status dukungan; pin exact version; RD-D02 |
| INIT-D02 | Framework | Express 5.x bila kompatibel; pertahankan versi supported yang sudah dipakai bila sesuai | Cek engine, API dan dependency compatibility; pin versi aktual |
| INIT-D03 | Package manager | npm workspaces, satu root lockfile | Audit package manager/lockfile existing; jangan melakukan migrasi tanpa persetujuan |
| INIT-D04 | Module system | JavaScript ESM (`type: module`) untuk repo baru | Pertahankan CommonJS yang sudah konsisten dan layak bila disetujui; jangan campur tanpa alasan |
| INIT-D05 | Tests/tooling | `node:test`, `node:assert/strict`, ESLint; formatter opsional sesuai repo | Audit tooling existing; pilih versi kompatibel dan tes nyata |
| INIT-D06 | Local bind | `127.0.0.1`, port 3000–3008, MySQL default 3306 | Audit konflik; perubahan port harus sinkron dengan seluruh kontrak |
| INIT-D07 | Env strategy | `dotenv` atau loader environment yang kompatibel dengan baseline; per-app config | Satu mekanisme loading yang konsisten, tidak ada root secret bersama |
| INIT-D08 | Shared utilities | Satu workspace package kecil untuk config, HTTP error, correlation ID, logging bila belum ada equivalent | Tidak memuat business logic, SQL, atau shared state |
| INIT-D09 | Health scaffold | Health live aktif; business readiness belum aktif | Verifikasi HTTP 200/503 dan tidak ada business endpoint palsu |

Semua versi exact dan keputusan tooling ditetapkan dari hasil audit eksekusi, bukan ditebak saat penulisan dokumen. Catat keputusan aktual, alasan, status persetujuan dan dampaknya. Jika environment hanya mendukung runtime yang telah end-of-life, laporkan BLOCKED atau minta persetujuan solusi upgrade; jangan mengubah instalasi global secara sepihak.

## 3. Reference documents and traceability IDs

| Reference | Used for |
|---|---|
| [AGENTS.md](../../AGENTS.md) §2–10 | Prioritas dokumen, coding, keamanan, workflow, DoD |
| [README.md](../../README.md) §3,4,6,7 | Technology stack, registry, layout dan cara menjalankan |
| [PRD-00](../prd/00-project-overview.md) | Scope backend-only, single operator |
| [PRD-01](../prd/01-product-requirements.md) | FR-INF-05; NFR-08, NFR-09, NFR-12 |
| [PRD-02](../prd/02-business-rules.md) | Invariant yang tidak boleh diubah pada fondasi |
| [PRD-03](../prd/03-system-architecture.md) | Process isolation, shared packages, health, REST boundaries |
| [PRD-04](../prd/04-database-architecture.md) | Nama lima database, boundary migration dan owner |
| [PRD-05](../prd/05-api-contract.md) §2–3 | Port, health, response/error envelope, request/correlation IDs |
| [PRD-06](../prd/06-security-architecture.md) §10–11 | Env, secret isolation, logging, trust boundaries |
| [PRD-07](../prd/07-business-process-flow.md) | Business flows sebagai konteks, bukan target kode fase ini |
| [PRD-08](../prd/08-development-roadmap.md) §4,6,8–10 | RD-00, RD-D01/02, workflow, evidence dan approval |

Jika kontrak berbeda, ikuti keputusan eksplisit terbaru yang disetujui. Tulis konflik pada laporan; jangan mengedit PRD sumber secara diam-diam. Phase 00 tidak berwenang menyelesaikan keputusan bisnis/payment/keamanan yang dijadwalkan fase berikutnya.

## 4. Scope and out of scope

| In scope | Out of scope |
|---|---|
| Audit environment, repo dan port | Instalasi global OS/Node/MySQL tanpa persetujuan |
| Root package/workspaces, lockfile, version metadata | ORM, Redis, broker, Docker/Kubernetes wajib, frontend |
| Scaffold 9 proses Express dan lifecycle | Implementasi 80 endpoint bisnis, routing proxy gateway |
| Config loader, validation dan examples | Signing/verifikasi JWT nyata, password hashing atau RBAC lengkap |
| Health endpoints dan HTTP/error/logging foundation | Database creation, grants, pool runtime, migrations/seeds |
| Script lint, test, start per app dan smoke test | Midtrans request/webhook, key provisioning produksi, pembayaran |
| Progress/decision templates dan README update | Commit, push, reset, merge, publish otomatis |

Tidak menambah Fare Calculation Service, service notifikasi, atau database untuk Auth/Validation/Aggregation. Dilarang menampilkan data dummy sebagai hasil transaksi nyata. Test doubles hanya di test harness; runtime normal harus menolak fitur yang belum tersedia.

## 5. Pre-implementation audit (read-only first)

### 5.1 Audit procedure

Jalankan hanya perintah yang tersedia pada OS/shell aktual dan simpan output yang telah disanitasi. Contoh untuk terminal yang mendukung command berikut (bukan klaim bahwa sudah dijalankan):

```bash
git rev-parse --show-toplevel
git status --short --branch
git diff --stat
git diff --cached --stat
node --version
npm --version
mysql --version
git --version
```

Jika bukan Git repository, catat kondisi tersebut; `git init` memerlukan target yang jelas dan scope yang disetujui. Jangan membaca isi `.env`, private keys atau credential store ke output. Inventarisasi nama file dan validasi keberadaan tanpa menampilkan nilainya.

| Check | Evidence to collect | Decision |
|---|---|---|
| Working directory | Path root, existing docs, package manifests, app tree | Gunakan root aktual; hindari nested repo |
| User changes | Staged, unstaged, untracked files yang relevan | Pertahankan perubahan user; jangan overwrite tanpa review |
| Runtime/OS | OS, shell, Node/npm/Git versions, architecture | Baseline supported dan native library compatibility risk |
| Dependency state | Existing package manager, lockfiles, engines, scripts, node_modules presence | Reuse atau proposal migration |
| Process/network | Listener 3000–3008 dan 3306; identifikasi conflict tanpa kill | Port registry tetap atau usulan reallocation |
| MySQL | Client version jika ada; indikasi listener hanya jika aman | Belum validasi DB/server/schema; handoff Phase 01 |
| Existing source | app/server/config/logger/tests, duplicate utilities | KEEP/ADAPT/CREATE/DEFER |
| Secrets | Ignore coverage, tracked suspicious filenames, sanitized scanner | Block jika ada credential nyata yang terpapar |

Windows PowerShell example (tidak mengubah proses):

```powershell
Get-ChildItem -Force | Select-Object Name, Mode
Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
  Where-Object { $_.LocalPort -in (3000..3008 + @(3306)) } |
  Select-Object LocalAddress, LocalPort, OwningProcess
```

Linux/macOS: gunakan `ss -ltn` atau `lsof -nP -iTCP -sTCP:LISTEN` jika tersedia. Listener yang sudah ada bukan izin menghentikan proses. Hanya hentikan child process yang dibuat oleh test harness sendiri. Hindari dump process environment dan command line yang mungkin memuat secret.

### 5.2 Audit outcome and change plan

Sebelum menulis kode, agent harus menyusun plan singkat: temuan, file KEEP/ADAPT/CREATE, keputusan yang membutuhkan persetujuan, dependency yang akan dipasang, pengujian, rollback dan batasan. Jika repository sebagian sudah dibangun, audit per app dan gunakan existing equivalent; tidak perlu menyamakan nama folder secara kosmetik bila kontraknya terpenuhi. Jika ditemukan perbedaan substansial dengan PRD, laporkan dan tunggu keputusan sebelum migration/refactor.

## 6. Technical specification and owner contracts

### 6.1 Service registry

| App directory | Service ID (proposed) | Port | Type | Future owned database | Business activation phase |
|---|---|---:|---|---|---:|
| `api-gateway` | `api-gateway` | 3000 | Infrastructure | — | 02 |
| `auth-service` | `auth-service` | 3001 | Stateless | — | 03 |
| `user-service` | `user-service` | 3002 | Persistence | `user_db` | 03 |
| `transport-service` | `transport-service` | 3003 | Persistence | `transport_db` | 04 |
| `booking-service` | `booking-service` | 3004 | Persistence | `booking_db` | 05 |
| `payment-service` | `payment-service` | 3005 | Persistence | `payment_db` | 06 |
| `ticket-service` | `ticket-service` | 3006 | Persistence | `ticket_db` | 07 |
| `ticket-validation-service` | `ticket-validation-service` | 3007 | Stateless | — | 07 |
| `aggregation-service` | `aggregation-service` | 3008 | Aggregation | — | 08 |

Service ID harus tetap konsisten dengan registry identitas yang akan disepakati saat Phase 02/03. Port default berasal dari konfigurasi example, bukan literal tersebar di controller. Registry pusat non-secret dapat digunakan tooling untuk smoke/start, tetapi tidak menjadi sumber izin caller runtime; allowlist keamanan mengikuti PRD-05/06.

```mermaid
flowchart TD
    R[Monorepo root tooling] --> G[Gateway 3000]
    R --> A[Auth 3001]
    R --> U[User 3002]
    R --> T[Transport 3003]
    R --> B[Booking 3004]
    R --> P[Payment 3005]
    R --> K[Ticket 3006]
    R --> V[Validation 3007]
    R --> X[Aggregation 3008]
    S[Generic shared utilities] -.-> G & A & U & T & B & P & K & V & X
```

Diagram menunjukkan struktur proses/scaffold, bukan komunikasi bisnis aktif. Semua process memiliki startup independen; tidak ada satu Express app yang memuat router dari delapan domain seolah-olah microservices.

### 6.2 Package and dependency policy

| Dependency | Phase 00 decision |
|---|---|
| `express` | Runtime pada app yang membutuhkan; versi exact kompatibel |
| `dotenv` | Hanya jika loader yang dipilih membutuhkannya |
| `eslint` dan plugin yang benar-benar diperlukan | Dev dependency, konfigurasi satu gaya |
| `node:test`, `node:assert/strict`, `node:crypto`, `fetch` | Built-in jika runtime yang dipilih mendukung; tidak install package dengan nama serupa |
| `mysql2` | Driver direncanakan Phase 01; jangan install jika belum digunakan/diuji |
| JWT library, Argon2id, rate limiter | Phase 02/03 sesuai scope dan kompatibilitas |
| Midtrans adapter, QR generator | Phase 06/07 bila benar-benar diperlukan |

Gunakan root `package.json` private, `workspaces` berisi `apps/*` dan `packages/*` sesuai struktur nyata; setiap app/package memiliki manifest private dan dependency eksplisit yang digunakannya. Hindari mengandalkan dependency transitif atau hoisting tanpa deklarasi. Pin direct dependencies yang dipilih, satu root `package-lock.json`, `engines` dengan rentang kompatibilitas dan dokumentasikan exact Node/npm yang diverifikasi (misalnya `.nvmrc` atau metadata existing yang sesuai). Jangan membuat lockfile manual. Jangan menggunakan `npm audit fix --force`; perubahan mayor dan risiko supply chain harus ditinjau. Bila npm workspaces bukan pilihan yang disetujui, sesuaikan perintah dan catat alasan tanpa membuat dua lockfile untuk project yang sama.

### 6.3 App/server separation

- `app.js` membentuk Express app melalui factory yang menerima config/dependency yang dibutuhkan; tidak langsung memanggil `listen()`, tidak memiliki side effect network atau database pada import.
- `server.js` memuat env per app, memvalidasi config runtime, membuat app, melakukan bind host/port, menangani error startup, dan memasang graceful shutdown.
- Routes dipisahkan untuk health endpoints; jangan membuat puluhan folder dan file kosong untuk business logic yang belum ada. Tambah controller/service/repository/clients/workers pada fase pemiliknya.
- `SIGINT`/`SIGTERM`: hentikan penerimaan request baru, tunggu request aktif sampai batas shutdown, tutup resource yang dimiliki process, laporkan kegagalan tanpa secret. Timeout shutdown diusulkan 10 detik, dapat disesuaikan; hindari `process.exit(0)` sebelum penutupan yang diperlukan. Smoke harness harus memastikan tidak ada orphan process/port.
- Startup gagal karena port occupied, invalid config, atau listen failure harus keluar non-zero; jangan otomatis memilih port acak pada runtime development. Tes boleh menggunakan port ephemeral `0` melalui test harness, bukan konfigurasi runtime publik.

### 6.4 Configuration contract

Konfigurasi umum yang diusulkan untuk Phase 00. Cocokkan dengan file existing; tidak membuat alias paralel tanpa alasan.

| Variable | Owner | Example / validation | Activation |
|---|---|---|---|
| `NODE_ENV` | All | development/test; production deployment belum didukung | 00 |
| `HOST` | All | `127.0.0.1`; tolak public bind untuk local baseline | 00 |
| `PORT` | Each app | sesuai registry; integer 1–65535, reject malformed | 00 |
| `LOG_LEVEL` | All | info; enum level yang disetujui | 00 |
| `SHUTDOWN_TIMEOUT_MS` | All | 10000; positive bounded integer (proposal) | 00 |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | 5 persistence owners | 127.0.0.1, 3306, schema owner, placeholder credentials | 01/owner activation |
| `*_SERVICE_URL` | Calling services only | local origin `http://127.0.0.1:300X`; allowlisted target | corresponding integration phase |
| `INTERNAL_HTTP_TIMEOUT_MS` | Calling services | 3000 proposed, PRD-08 | integration phase |
| `PROVIDER_HTTP_TIMEOUT_MS` | Payment | 10000 proposed, PRD-08 | 06 |
| `RECOVERY_DEADLINE_SCAN_MS`, `RECOVERY_POLL_MS` | Booking/Payment as relevant | 30000 and 2000, unresolved validation RD-D05 | 05/06 |

Gunakan nilai environment process sebagai override atas file lokal yang dipilih; loader harus menyelesaikan lokasi file relatif ke app, bukan arbitrary current working directory. Jangan memuat `.env` seluruh app sekaligus. Runtime config diparse sekali, immutable setelah validasi, error mencantumkan nama variabel dan alasan tanpa value. Gunakan parsing angka ketat, bukan `parseInt` yang menerima suffix sembarang; validasi URL hanya ketika feature aktif. Test inject config terisolasi tanpa menggunakan `.env` development. Jangan gunakan kredensial database root.

Contoh minimal `apps/transport-service/.env.example`:

```dotenv
NODE_ENV=development
HOST=127.0.0.1
PORT=3003
LOG_LEVEL=info
SHUTDOWN_TIMEOUT_MS=10000

# Reserved for database foundation / owner activation; no DB connection in phase 00
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=transport_db
DB_USER=
DB_PASSWORD=
```

Contoh minimal `apps/auth-service/.env.example`:

```dotenv
NODE_ENV=development
HOST=127.0.0.1
PORT=3001
LOG_LEVEL=info
SHUTDOWN_TIMEOUT_MS=10000

# Activated in phase 03
USER_SERVICE_URL=http://127.0.0.1:3002
ACCESS_JWT_PRIVATE_KEY_FILE=
ACCESS_JWT_KID=
ACCESS_JWT_TTL_SECONDS=28800
SERVICE_SIGNING_KEY_FILE=
SERVICE_SIGNING_KID=
SERVICE_ASSERTION_TTL_SECONDS=60
```

Gunakan nama environment PRD-06 §10 untuk semua placeholder keamanan (jangan membuat mekanisme signing baru): `ACCESS_JWT_PUBLIC_KEYS_FILE`, `SERVICE_TRUST_REGISTRY_FILE`, `SERVICE_SIGNING_KEY_FILE`, `SERVICE_SIGNING_KID`, `ACCESS_JWT_PRIVATE_KEY_FILE`, `ACCESS_JWT_KID`, `ACCESS_JWT_TTL_SECONDS`, `SERVICE_ASSERTION_TTL_SECONDS`, `ALLOWED_ORIGINS`, `TRUSTED_PROXY`, `CHECKOUT_ENCRYPTION_KEYS_FILE`, `CHECKOUT_ACTIVE_KEY_ID`, `MIDTRANS_ENV`, `MIDTRANS_SERVER_KEY`, `MIDTRANS_SIGNATURE_SECRET_KEY`, dan merchant/client key bila relevan. Hanya owner yang berhak memiliki private signing/encryption/provider keys. Payment example gunakan `MIDTRANS_ENV=sandbox`; tidak menginisiasi adapter. Gateway tidak memiliki DB credentials atau provider key. Auth, Validation dan Aggregation tidak memiliki DB config.

Pada fase scaffold, placeholder feature-disabled tidak membuat proses gagal start, tetapi readiness tetap 503. Ini bukan bypass validasi: ketika komponen diaktifkan pada fase pemiliknya, credential kosong atau tidak valid wajib ditolak (startup fail-closed), dan feature tidak dapat diaktifkan hanya dengan mengganti environment flag. Jangan membuat opsi `SKIP_AUTH`, `DISABLE_SIGNATURE_CHECK`, atau `MOCK_PAYMENT_SUCCESS`.

### 6.5 Health and readiness contract

| Endpoint | Expected in Phase 00 | Rules |
|---|---|---|
| `GET /health/live` | 200 `{ "status": "UP" }` | Proses melayani HTTP; tidak membuktikan DB/payment sehat |
| `GET /health/ready` | 503 `{ "status": "NOT_READY" }` untuk scaffold | Feature readiness belum aktif; tidak mengaku siap |
| `/api/v1/*` atau `/internal/v1/*` yang belum diimplementasi | 404 sanitized error | Tidak ada stub sukses, proxy wildcard, atau data palsu |

Readiness 503 pada sembilan scaffold adalah usulan fase ini, bukan perubahan kontrak PRD-05: pada fase berikutnya readiness 200 baru setelah konfigurasi dan dependensi esensial pemilik tervalidasi. Gateway readiness lokal tidak harus memanggil semua downstream; definisi gate Phase 02 berlaku saat fitur gateway diaktifkan. Health bukan endpoint publik untuk internal diagnostics; hanya gateway liveness yang akan diekspos ke client melalui boundary deployment. Smoke test memanggil setiap app langsung dari localhost sebagai developer, bukan pola akses client production.

### 6.6 Shared HTTP and logging foundation

Siapkan hanya utilitas generik yang digunakan dalam fase ini: typed application error (kode, status, retryable), error handler Express, safe request/correlation metadata dan logger structured. PRD-05 §3 adalah authority envelope dan header. Hindari merealisasikan semua error domain sebelum fase bisnis. Request ID unik per attempt; correlation ID valid/terbatas panjang dapat diteruskan sesuai kontrak, tidak dipakai sebagai identitas atau idempotency key. Gunakan crypto random UUID untuk ID yang dibuat server. Jangan menerima raw header sebagai trust proof.

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Resource tidak ditemukan.",
    "retryable": false
  },
  "meta": {
    "request_id": "req-example",
    "correlation_id": "corr-example"
  }
}
```

Gunakan kode not-found yang sesuai registry PRD-05; contoh ini ilustrasi envelope, bukan penambahan kode kontrak. Health dikecualikan dari envelope. Error 500 generik untuk client; tidak membocorkan stack trace/query/secret. Tangani async errors menurut versi Express; body parser JSON dibatasi dan hanya diaktifkan pada route yang membutuhkan pada fase berikutnya. Error handler setelah route dan not-found middleware. Logger gunakan allowlist metadata (service, level, timestamp UTC, event, request ID, correlation ID, status, duration); tidak mencetak raw URL query, body, Authorization, JWT, service assertion, QR, checkout URL/token, password atau key. Redaction adalah pertahanan tambahan, bukan izin log seluruh object. Jangan membuat audit bisnis palsu.

### 6.7 Scripts and developer workflow

Nama script di bawah usulan untuk npm workspaces baru; jika repo memiliki equivalent, pertahankan dan dokumentasikan mapping. Script tidak boleh diklaim ada sebelum dibuat dan diuji.

| Location | Script | Expected behavior |
|---|---|---|
| root | `lint` | lint seluruh source aktif, tidak termasuk vendor/generated artifacts |
| root | `test` | menjalankan unit/config/HTTP tests seluruh workspace; non-zero bila gagal |
| root | `test:smoke` | start/stop sembilan scaffold terisolasi, health checks dan port uniqueness |
| root | `start:all` | optional local convenience; mengelola child process, bukan production supervisor |
| app | `start` | `node src/server.js` atau equivalent yang valid |
| app | `dev` | watcher supported (mis. `node --watch`), bila diperlukan |
| app | `test` | actual test file(s), tidak memakai script placeholder yang selalu exit 0 |

Contoh cara menjalankan setelah manifest tersedia:

```bash
npm ci
npm run lint
npm test
npm run test:smoke
npm run start --workspace apps/transport-service
```

Jika membuat lockfile pertama, `npm install` dari root setelah persetujuan dependency; kemudian buktikan `npm ci` dari working copy yang aman. `npm ci` dapat menghapus node_modules di working directory: jangan menjalankan pada folder yang salah, dan jangan menghapus file user. Perintah `npm audit` dapat membutuhkan jaringan; catat status dan hasil aktual, jangan menampilkan token registry atau otomatis memperbaiki versi mayor. Scripts harus portable Windows/Linux (gunakan Node script daripada shell-only syntax untuk orchestration). Untuk smoke test registry port, pastikan port kosong terlebih dahulu atau laporkan BLOCKED; gunakan dedicated environment dan cleanup. Test HTTP biasa menggunakan port ephemeral pada loopback agar tidak mengganggu service lain.

## 7. Directory and file structure (adapt to actual repository)

```text
travel-booking-microservices/
├── AGENTS.md
├── README.md
├── package.json
├── package-lock.json
├── .gitignore
├── .nvmrc                       # or existing version pin mechanism
├── eslint.config.js             # if selected tool uses flat config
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
│   └── common/                  # name proposed; only real shared infra
│       ├── package.json
│       ├── src/                 # config, error, correlation, logger
│       └── tests/
├── scripts/                     # local smoke/start tooling if needed
├── tests/                       # cross-app smoke; fixtures synthetic
├── postman/                     # future collection; no live secrets
└── docs/
    ├── prd/                     # preserve existing documents
    ├── implementation/
    └── progress/
        ├── development-progress.md
        └── decision-log.md
```

Minimum per app:

```text
apps/booking-service/
├── package.json
├── .env.example
├── src/
│   ├── app.js
│   ├── server.js
│   ├── config/
│   │   └── env.js
│   └── routes/
│       └── health.routes.js
└── tests/
    └── health.test.js
```

File names illustrative; use existing conventions if equivalent. No repositories, migrations or seed SQL are required yet; Phase 01 adds those only for five owners. Future empty directories are optional, not a reason to add `.gitkeep` everywhere. If no common utility is actually reused, do not create premature abstraction. Apps depend on common infrastructure through declared package exports, never import another app's private source; no shared business repository.

## 8. Ordered implementation tasks

| Step | Action | Deliverable / verification |
|---|---|---|
| INIT-01 | Context discovery and read-only audit | Report per §5; record constraints and existing files |
| INIT-02 | Choose version baseline and confirm decisions | Exact runtime/package manager/dependencies; no unauthorized migration |
| INIT-03 | Prepare root workspace and lockfile | Root scripts, package ownership, repeatable install |
| INIT-04 | Establish ignores and config conventions | Secret-safe `.gitignore`, per-app env examples, config validation tests |
| INIT-05 | Build minimal generic infrastructure | Reused error/logging/metadata utilities and unit tests |
| INIT-06 | Prepare 9 app scaffolds | Independent app/server factories, registry, health routes |
| INIT-07 | Implement lifecycle and smoke tooling | Start/stop, cleanup, port conflict handling; no business routes |
| INIT-08 | Run lint, unit, HTTP and smoke tests | Actual outputs, exit codes, failure evidence |
| INIT-09 | Review changed code and security | Diff review, duplicate check, secret scan, owner boundaries |
| INIT-10 | Update docs and handoff | README scripts verified, progress and decision log if authorized |
| INIT-11 | Stop at approval gate | Execution report with RD-00 acceptance, no Phase 01 changes |

Do not proceed beyond safe read-only work if required approval is missing. If a step fails, repair within scope and rerun affected tests. If dependent work cannot be safely executed, record BLOCKED and preserve safe state. Do not run future migrations just to prove DB availability.

## 9. Business rules and transaction boundaries

Phase 00 introduces no business mutations or transaction logic. It must preserve existing business decisions: admin-defined route and schedule, single operator, fixed fare per schedule, Booking orchestration, Transport seat ownership, Payment verified facts, Ticket issuance/check-in ownership and read-only Aggregation. Five distinct DB owners remain the only persistence services; no common DB connection or central user/session table.

No in-memory replacement for future booking/seat/payment/ticket storage. No fake reservation/paid state or default JWT identity. Recovery workers, expiry scanner, idempotency persistence, seat locking and distributed orchestration are implemented only in their designated phases. Read-only health does not mutate domain data. No production or public internet exposure; local smoke uses synthetic fixtures.

## 10. Security requirements

| ID | Phase 00 control |
|---|---|
| INIT-S01 | Local processes bind loopback; no public network/tunnel setup. |
| INIT-S02 | Ignore `.env`, secret variants, private key directories, runtime logs, coverage, local test outputs and real Postman env; explicitly allow reviewed examples. |
| INIT-S03 | Examples contain placeholders only; no signing key, provider credential, user data or DB password. |
| INIT-S04 | Config errors/logs never print secret values, environment dumps or connection strings. |
| INIT-S05 | Disable Express `X-Powered-By`; sanitize errors, reject unsupported routes. |
| INIT-S06 | No credential or raw actor header accepted as authorization; protected API not registered before relevant security implementation. |
| INIT-S07 | No `trust proxy=true` default, wildcard credentials/CORS or arbitrary forwarding. Gateway policies deferred Phase 02. |
| INIT-S08 | Dependency review, lockfile and registry access without credential disclosure. |
| INIT-S09 | Test keys, if needed in later tests, generated separately and never persisted to repo. |
| INIT-S10 | No destructive git/DB operation or global config change. |

Illustrative ignore rules; merge with existing patterns rather than overwrite:

```gitignore
node_modules/
coverage/
*.log
.env
.env.*
!.env.example
!.env.*.example
keys/
secrets/
*.pem
*.key
postman/*.postman_environment.json
!postman/*.example.postman_environment.json
```

Check patterns on actual paths (including nested app env); exception files must be reviewed for placeholders. Ignore does not protect already tracked files: use `git ls-files` with safe filename matching and a sanitized content scan of staged/tracked changes where available; never print matched secret strings. If secret is already tracked/exposed, stop and report path only, recommend rotation/revocation and approved remediation. No automatic history rewriting. Private key files in later phases outside repo restricted by POSIX permissions or Windows ACL, as PRD-06. Full TLS, JWT validation, signed service assertion, DB grants and webhook controls remain mandatory in later phases; scaffold is not secured production runtime.

## 11. Test scenarios and actual evidence expectations

Use automated tests wherever feasible. `PASS` requires execution and assertion evidence; `NOT RUN` is not a pass. Tests must not hit business data, payment provider or user processes. Test harness cleanup must run in `finally`, including on failures/timeouts.

| Test ID | Scenario | Expected result |
|---|---|---|
| INIT-T01 | Audit actual Node/npm compatibility | Supported baseline selected, exact versions recorded |
| INIT-T02 | Clean reproducible installation | Lockfile exists, `npm ci` succeeds, no unintended manifest changes |
| INIT-T03 | Workspace registry | 9 independent app manifests, unique process IDs and ports 3000–3008 |
| INIT-T04 | Import each app factory | Does not open listening port or DB connection |
| INIT-T05 | Valid config example | Base config parses with correct per-app host/port |
| INIT-T06 | Missing required runtime config | Startup rejects invalid/missing active config, no secret values |
| INIT-T07 | Invalid numeric/enum inputs | Reject `abc`, negative, decimal or overflow port and unknown env |
| INIT-T08 | Cross-app config isolation | Auth/Validation/Aggregation no DB; only Payment placeholders for provider secret |
| INIT-T09 | Env loading from different CWD | Same intended per-app path; no root cross-service secret import |
| INIT-T10 | Health liveness on all 9 apps | 200 and minimal `UP` payload |
| INIT-T11 | Health readiness on scaffold | 503 and minimal `NOT_READY` payload; no business readiness claims |
| INIT-T12 | Unknown public/internal endpoint | 404 sanitized envelope; no gateway forwarding or success |
| INIT-T13 | Generic unexpected error (test-only injection) | 500 safe envelope, no stack/secret leaks |
| INIT-T14 | Request metadata | Valid generated IDs, malformed/unsafe values rejected or replaced per contract |
| INIT-T15 | Logging redaction/allowlist | Synthetic secret marker absent from output, safe metadata present |
| INIT-T16 | Occupied port (owned test listener) | Startup non-zero; existing listener remains unaffected |
| INIT-T17 | Shutdown owned child process | Process and listener closed within bounded deadline; no orphan |
| INIT-T18 | Ignore patterns | Nested `.env`, key/log files ignored; examples trackable |
| INIT-T19 | Tracked/staged credential scan | No secret findings in reviewed changes; scan limitations recorded |
| INIT-T20 | Lint and unit suite | Actual command exit 0, nonempty meaningful tests |
| INIT-T21 | Local smoke run 9 processes | Registry ports verified, liveness/503 readiness, all children cleaned up |
| INIT-T22 | Phase boundary review | No DB mutations, domain endpoints, provider calls, cross-app private imports |
| INIT-T23 | README runbook replay | Commands match actual scripts and setup works for declared environment |

Evidence table to fill at execution (not executed during design):

| Test ID | Command / source path | Expected | Actual | Status | Evidence |
|---|---|---|---|---|---|
| INIT-T01–23 | To be recorded per test | See above | — | NOT RUN | — |

Do not bundle the above row into one PASS; expand to one row per executed test or an explicit linked test report. Record OS, Node/npm version, test duration, exit status and sanitized output. If a test is legitimately not applicable to an approved alternative (e.g. different package manager), document mapping and equivalent evidence; mandatory RD-00 behavior still must be verified.

## 12. Acceptance criteria

| ID | Acceptance criterion | Traceability | Evidence |
|---|---|---|---|
| INIT-AC01 | Audit and version decisions recorded; existing user work retained | RD-D01/02, RD-00 | T01 + audit/diff |
| INIT-AC02 | Repeatable installation with reviewed dependency manifest/lockfile | FR-INF-05, NFR-08/09 | T02, T20 |
| INIT-AC03 | Nine independent processes with intended ports and actual minimal health | ARCH-T01 scaffold subset, FR-INF-05 | T03/04/10/11/16/17/21 |
| INIT-AC04 | Per-app config safe, strict and isolated | NFR-12, PRD-06 §10 | T05–09, T18–19 |
| INIT-AC05 | Safe error/logging, no unimplemented routes that falsely succeed | PRD-05 §2–3, PRD-06 §11 | T12–15 |
| INIT-AC06 | No premature business or DB implementation | AGENTS §4/8, RD-00 | T22 + diff review |
| INIT-AC07 | Runbook matches actual scripts and next phase prerequisites documented | FR-INF-05, RD-00 | T23 + handoff |

Port conflict, unsupported runtime, inability to install or run mandatory checks, unsafe existing changes, and unresolved approvals can block RD-00. Missing MySQL server/client is a Phase 01 prerequisite risk unless user-approved Phase 00 scope explicitly makes its presence mandatory; cannot mark Phase 01 ready. Business endpoint and full security/integration tests are deferred by design, not passed.

## 13. Definition of Done and rollback/limitations

- [ ] Design approval and Phase 00 scope confirmed; decision statuses recorded truthfully.
- [ ] Existing repository audited before changes; no unauthorized destructive operation.
- [ ] Actual Node/npm/Express baseline pinned, dependency install and root scripts verified.
- [ ] Nine scaffold apps start independently; health contract and cleanup verified.
- [ ] Config examples and ignore rules reviewed; no credential leakage; no DB/provider mutation.
- [ ] Lint, config/unit/HTTP/smoke tests completed; all mandatory failures fixed or status BLOCKED.
- [ ] README revised only for verified commands, actual topology and limitations.
- [ ] Progress and decision log updated if authorized, no inferred APPROVED status.
- [ ] Agent execution report delivered; no Phase 01 changes performed.

### 13.1 Documentation and progress tracking

If progress files are not present and user authorizes their creation in this phase, create the two files as defined in PRD-08 §10. Otherwise record required updates in execution report and defer separate document creation. Existing files must be updated without replacing user decisions. `development-progress.md` tracks phases 00–10, status, changed files, evidence, blockers and approval reference. `decision-log.md` records decision ID/date, options, chosen approach, affected contracts, risk, user approval reference, and retest scope. Do not copy secrets or full log payloads into docs. README should clearly state scaffold-only and show only tested commands. Documentation status and code implementation status are separate.

### 13.2 Safe rollback

Before changes, inventory affected files and preserve user modifications; use a scoped patch or reviewed version-control diff. On failure, stop processes created by this run, release test ports, revert only agent-owned changes if authorized and safe, and retain failure evidence. Do not use `git reset --hard`, `git clean -fd`, broad delete commands, or overwrite dirty files. Dependency rollback uses prior reviewed manifest/lockfile, not an uncontrolled downgrade. Since no DB changes are authorized, rollback must not touch MySQL. If earlier repo has existing DB/business code, keep it intact and report any conflict separately.

### 13.3 Handoff to Phase 01

Deliver actual repo root, supported runtime versions, service registry, package manager/install scripts, app config conventions, owner schema names and MySQL prerequisites. List MySQL client/server availability (if known), port conflicts, pending version/constraint compatibility (RD-D03), migration credentials requirement, five runtime identities and dev/test isolation as requirements, not implemented artifacts. Phase 01 must audit MySQL before DDL and use PRD-04; no pre-created schema required by this document. Midtrans credentials, signing keys, business defaults, payment cancellation evidence, recovery settings and QR decisions remain deferred to the appropriate review gates.

## 14. Approval checkpoint

Use the execution report format below only after receiving explicit instruction to execute. This document itself remains `READY_FOR_REVIEW` for design, while implementation remains `NOT_STARTED`.

```markdown
## Phase 00 — Project Initialization
Implementation status: READY_FOR_REVIEW | BLOCKED | IN_PROGRESS

### Scope and results
- Repository path and baseline:
- Approved decisions and remaining decisions:
- Service scaffolds created/reused:

### Files changed and rationale
| Path | KEEP/ADAPT/CREATE | Reason |
|---|---|---|

### Validation
| Test ID / command | Expected | Actual | PASS/FAIL/NOT RUN | Evidence |
|---|---|---|---|---|

### Traceability
| Requirement / gate | Source path | Test | Evidence |
|---|---|---|---|

### Decisions, risks, blockers and deferred tests
- No real credentials or sensitive payloads.
- Actual MySQL prerequisites for phase 01:
- Known limitations and rollback notes:

### Approval checkpoint
- RD-00 status and justification:
- Explicit confirmation that no phase 01 work was started:
- User approval: pending until explicitly given.
```

After all mandatory criteria are proven, mark `READY_FOR_REVIEW`, not `APPROVED`. If blocked, present safe next action and evidence. Stop. Only the user's explicit acceptance can set `APPROVED`, and only a separate instruction can start Phase 01. Do not automatically execute the next document merely because it exists.
