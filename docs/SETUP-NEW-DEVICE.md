# Panduan Setup Project di Device Baru

Dokumen ini menjelaskan langkah lengkap untuk menjalankan project **Travel & Bus Booking Microservices** pada perangkat (PC/laptop) baru dari awal, termasuk instalasi dependency, pembuatan kunci kriptografi lokal, provisioning MySQL, konfigurasi `.env`, verifikasi, hingga menjalankan seluruh service.

> **Penting (Keamanan):** File `.env`, folder `keys/`, folder `secrets/`, dan `postman/*.postman_environment.json` sengaja di-ignore oleh `.gitignore` agar secret tidak pernah masuk ke Git. Di device baru, Anda **tidak perlu menyalin file secret dari device lama** — seluruh kunci lokal dan kredensial database dapat di-generate ulang secara otomatis menggunakan script bawaan repository.

---

## 1. Prasyarat Perangkat Baru

Pastikan perangkat baru sudah memasang software berikut:

| Komponen | Versi Minimum / Rekomendasi | Catatan |
|---|---|---|
| **Node.js** | `24.12.0` sesuai `.nvmrc` | Gunakan `nvm use 24.12.0`; runtime ini terverifikasi memuat Argon2 dan mendukung frontend. `start:all` pada Windows juga dapat otomatis memakai versi ini dari `NVM_HOME` jika sudah terpasang dan runtime terminal gagal memuat Argon2. Pastikan `node -v` dan `npm -v` berjalan di terminal |
| **Git** | Terbaru | Untuk clone/pull repository |
| **MySQL Server** | **MySQL 8.0+** (mis. **Laragon** dengan MySQL `8.0.30`) | Wajib InnoDB, `CHECK` constraints aktif, `FOR UPDATE SKIP LOCKED` |
| **Postman** *(opsional)* | Terbaru | Untuk menguji koleksi API di folder `postman/` |

Cek versi di terminal (PowerShell / Bash):

```powershell
node -v
npm -v
git --version
# Jika PowerShell memblokir npm.ps1, gunakan npm.cmd sebagai pengganti npm.
```

---

## 2. Clone Repository & Install Dependency

```powershell
git clone <URL_REPOSITORY_ANDA> bus_service_project
cd bus_service_project
npm ci
```

> Gunakan `npm ci` (bukan `npm install`) agar versi dependency mengikuti `package-lock.json` secara deterministik di seluruh workspace (`apps/*` dan `packages/*`).

---

## 3. Generate Kunci Kriptografi Lokal (`keys/`)

Project menggunakan RSA-2048 untuk Access JWT (`at+jwt`), Service/Actor JWS (`svc+jwt`/`actor+jwt`), dan AES-256-GCM untuk enkripsi token checkout Midtrans.

Jalankan:

```powershell
npm run keys:dev
```

Script [scripts/generate-dev-keys.js](../scripts/generate-dev-keys.js) akan membuat folder `keys/` (otomatis di-ignore Git) berisi:

- `keys/auth-access-private.pem` — private key penandatangan Access JWT (`auth-service`)
- `keys/access-public-keys.json` — public key ring verifikasi Access JWT (dipakai Gateway & seluruh service)
- `keys/auth-service-private.pem`
- `keys/transport-service-private.pem`
- `keys/booking-service-private.pem`
- `keys/payment-service-private.pem`
- `keys/ticket-service-private.pem`
- `keys/ticket-validation-service-private.pem`
- `keys/service-trust-registry.json` — daftar caller, scope internal (`INT-*`), dan public key antarlayanan
- `keys/checkout-encryption-keys.json` — kunci simetris AES-256-GCM (`payment-service`)

> Periksa isi `keys/` sebelum menjalankan script: jika hanya sebagian kunci ada, script dapat menimpa kunci lama. Opsi `--force` juga meregenerasi seluruh kunci dan dapat membuat token serta data checkout terenkripsi lama tidak dapat digunakan.

---

## 4. Setup Database MySQL (Laragon / MySQL 8.0)

### 4.1. Nyalakan MySQL Server
1. Buka **Laragon** (atau MySQL service) lalu klik **Start All** / nyalakan **MySQL**.
2. Pastikan MySQL listening di `127.0.0.1:3306`.
3. Jika akun `root` MySQL di device baru memiliki password (default Laragon biasanya kosong `""`), set variabel environment sementara di terminal sebelum menjalankan provisioning:

```powershell
# PowerShell (isi jika root MySQL punya password; lewati jika password root kosong)
$env:DB_PROVISION_USER="root"
$env:DB_PROVISION_PASSWORD="PASSWORD_ROOT_MYSQL_ANDA"
$env:DB_HOST="127.0.0.1"
$env:DB_PORT="3306"
```

### 4.2. Jalankan Preflight, Provisioning, Migration, Seed, dan Verifikasi

Jalankan perintah berikut secara berurutan (untuk environment `dev` dan `test`):

```powershell
# 1. Cek kompatibilitas MySQL (versi 8.0+, InnoDB, UTC, READ-COMMITTED)
npm run db:preflight

# 2. Buat 5 schema dev + 5 schema test + 20 akun terisolasi (*_app & *_migrator)
#    Kredensial otomatis tersimpan di secrets/db-credentials.dev.json & secrets/db-credentials.test.json
npm run db:provision -- --env=dev --apply
npm run db:provision -- --env=test --apply

# 3. Jalankan seluruh SQL migration (32 tabel dev + 32 tabel test = 64 tabel)
npm run db:migrate -- --env=dev
npm run db:migrate -- --env=test

# Berikan hak runtime setelah tabel dibuat
npm run db:provision -- --env=dev --apply --grant-runtime
npm run db:provision -- --env=test --apply --grant-runtime

# 4. Isi data seed deterministik pada database dev (opsional untuk demo)
npm run db:seed -- --env=dev

# 5. Verifikasi seluruh schema, tabel, constraint, dan isolasi hak akses
npm run db:verify -- --env=dev
npm run db:verify -- --env=test
```

Pastikan output `db:verify` menampilkan `allOk: true` untuk `dev` dan `test`.

---

## 5. Konfigurasi File `.env` per Service

Setiap service memiliki template `.env.example`. Salin menjadi `.env` di masing-masing direktori `apps/<service>/`:

```powershell
# PowerShell — salin seluruh .env.example menjadi .env
Get-ChildItem apps -Directory | ForEach-Object {
  $src = Join-Path $_.FullName ".env.example"
  $dst = Join-Path $_.FullName ".env"
  if ((Test-Path $src) -and -not (Test-Path $dst)) {
    Copy-Item $src $dst
    Write-Host "Created $dst"
  }
}
```

Setelah itu, lengkapi nilai pada file `.env` masing-masing service:

### 5.1. Ringkasan Port, Database, dan Key per Service

| Service | Port | File `.env` | Database (`DB_NAME`) | Key / Konfigurasi Wajib Diisi |
|---|---:|---|---|---|
| **api-gateway** | `3000` | `apps/api-gateway/.env` | *(tidak ada)* | `ACCESS_JWT_PUBLIC_KEYS_FILE=../../keys/access-public-keys.json` |
| **auth-service** | `3001` | `apps/auth-service/.env` | *(tidak ada)* | `ACCESS_JWT_PRIVATE_KEY_FILE=../../keys/auth-access-private.pem`, `ACCESS_JWT_KID=auth-access-dev-v1`, `SERVICE_SIGNING_KEY_FILE=../../keys/auth-service-private.pem`, `SERVICE_SIGNING_KID=auth-svc-dev-v1` |
| **user-service** | `3002` | `apps/user-service/.env` | `user_db` | `DB_USER` & `DB_PASSWORD` dari `secrets/db-credentials.dev.json` (`user.runtime`), `ACCESS_JWT_PUBLIC_KEYS_FILE=../../keys/access-public-keys.json`, `SERVICE_TRUST_REGISTRY_FILE=../../keys/service-trust-registry.json` |
| **transport-service** | `3003` | `apps/transport-service/.env` | `transport_db` | `DB_USER` & `DB_PASSWORD` (`transport.runtime`), `ACCESS_JWT_PUBLIC_KEYS_FILE`, `SERVICE_TRUST_REGISTRY_FILE`, `SERVICE_SIGNING_KEY_FILE=../../keys/transport-service-private.pem`, `SERVICE_SIGNING_KID=transport-svc-dev-v1` |
| **booking-service** | `3004` | `apps/booking-service/.env` | `booking_db` | `DB_USER` & `DB_PASSWORD` (`booking.runtime`), `ACCESS_JWT_PUBLIC_KEYS_FILE`, `SERVICE_TRUST_REGISTRY_FILE`, `SERVICE_SIGNING_KEY_FILE=../../keys/booking-service-private.pem`, `SERVICE_SIGNING_KID=booking-svc-dev-v1` |
| **payment-service** | `3005` | `apps/payment-service/.env` | `payment_db` | `DB_USER` & `DB_PASSWORD` (`payment.runtime`), `ACCESS_JWT_PUBLIC_KEYS_FILE`, `SERVICE_TRUST_REGISTRY_FILE`, `SERVICE_SIGNING_KEY_FILE=../../keys/payment-service-private.pem`, `SERVICE_SIGNING_KID=payment-svc-dev-v1`, `CHECKOUT_ENCRYPTION_KEYS_FILE=../../keys/checkout-encryption-keys.json`, `CHECKOUT_ACTIVE_KEY_ID=chk-dev-v1`, + **Midtrans Sandbox** (lihat §5.2) |
| **ticket-service** | `3006` | `apps/ticket-service/.env` | `ticket_db` | `DB_USER` & `DB_PASSWORD` (`ticket.runtime`), `ACCESS_JWT_PUBLIC_KEYS_FILE`, `SERVICE_TRUST_REGISTRY_FILE`, `SERVICE_SIGNING_KEY_FILE=../../keys/ticket-service-private.pem`, `SERVICE_SIGNING_KID=ticket-svc-dev-v1` |
| **ticket-validation-service** | `3007` | `apps/ticket-validation-service/.env` | *(tidak ada)* | `ACCESS_JWT_PUBLIC_KEYS_FILE=../../keys/access-public-keys.json`, `SERVICE_SIGNING_KEY_FILE=../../keys/ticket-validation-service-private.pem`, `SERVICE_SIGNING_KID=ticket-val-svc-dev-v1` |
| **aggregation-service** | `3008` | `apps/aggregation-service/.env` | *(tidak ada)* | `ACCESS_JWT_PUBLIC_KEYS_FILE=../../keys/access-public-keys.json`, `SERVICE_SIGNING_KEY_FILE=../../keys/aggregation-service-private.pem`, `SERVICE_SIGNING_KID=agg-svc-dev-v1`; Gateway mengaktifkan `aggregation-service` |

### 5.2. Konfigurasi Midtrans Sandbox (`apps/payment-service/.env`)

Untuk menguji pembayaran langsung ke **Midtrans Sandbox**:
1. Login ke [Midtrans Sandbox Dashboard](https://dashboard.sandbox.midtrans.com/) → **Settings → Access Keys**.
2. Isi variabel berikut di `apps/payment-service/.env`:

```env
MIDTRANS_ENV=sandbox
MIDTRANS_SNAP_ORIGIN=https://app.sandbox.midtrans.com
MIDTRANS_API_ORIGIN=https://api.sandbox.midtrans.com
MIDTRANS_SERVER_KEY=SB-Mid-server-XXXXXXXXXXXXXXXXXXXX
MIDTRANS_SIGNATURE_SECRET_KEY=SB-Mid-server-XXXXXXXXXXXXXXXXXXXX
MIDTRANS_ENABLED_PAYMENTS=bca_va,bni_va,bri_va,gopay,qris
```

> **Catatan:**
> - Akun seed memakai password acak jika `SEED_DEFAULT_PASSWORD` atau `SEED_<ROLE>_PASSWORD` tidak disetel sebelum seed; password tersebut tidak ditampilkan.
> - `MIDTRANS_ENV` **wajib** `sandbox` (service akan menolak start jika diset ke production).
> - Jangan pernah commit file `.env` yang berisi Server Key asli.
> - Untuk menerima webhook Midtrans ke localhost saat demo live, gunakan tunnel HTTPS (mis. ngrok/cloudflared) yang mengarah ke `http://127.0.0.1:3000/api/v1/webhooks/midtrans` lalu daftarkan URL tersebut di **Midtrans Dashboard → Settings → Payment → Notification URL**.

---

## 6. Verifikasi Instalasi di Device Baru

Jalankan pemeriksaan berikut untuk memastikan setup di device baru 100% berhasil:

```powershell
# 1. Lint seluruh codebase
npm run lint

# 2. Unit test seluruh service & shared-utils (tidak butuh MySQL)
npm test

# 3. Smoke test scaffold (mengharapkan readiness 503; jalankan sebelum konfigurasi .env)
npm run test:smoke

# 4. Database & E2E integration tests (membutuhkan MySQL aktif)
npm run test:db
```

Untuk menjalankan E2E per fase tertentu secara spesifik:

```powershell
node --test tests/database/phase03-auth-user.test.js
node --test tests/database/phase04-transport.test.js
node --test tests/database/phase05-booking.test.js
node --test tests/database/phase06-payment.test.js
node --test tests/database/phase07-ticket.test.js
```

---

## 7. Menjalankan Seluruh Service & Pengujian via Postman

### 7.1. Menjalankan Service
- Menjalankan seluruh service sekaligus:
  ```powershell
  npm run start:all
  ```
- Atau menjalankan service tertentu secara independen:
  ```powershell
  npm --workspace @travel-booking/api-gateway run start
  npm --workspace @travel-booking/auth-service run start
  npm --workspace @travel-booking/user-service run start
  ```

### 7.2. Cek Health Endpoint
- Liveness API Gateway: `GET http://127.0.0.1:3000/health/live`
- Readiness API Gateway: `GET http://127.0.0.1:3000/health/ready`

### 7.3. Import Koleksi Postman
Import koleksi yang tersedia di folder `postman/`:
1. `postman/auth-and-user.postman_collection.json`
2. `postman/transport-admin.postman_collection.json`
3. `postman/booking-service.postman_collection.json`
4. `postman/payment-service.postman_collection.json`
5. `postman/ticket-and-validation.postman_collection.json`

Semua permintaan client selalu diarahkan ke **API Gateway (`http://127.0.0.1:3000`)**, bukan langsung ke port internal service.

### 7.4. Menjalankan Aplikasi Web

Backend harus sudah berjalan. Buka terminal baru untuk setiap aplikasi:

```bash
npm run web:dev
```

```bash
npm run admin:dev
```

```bash
npm run operator:dev
```

- Pelanggan: `http://127.0.0.1:5173`. Daftar akun baru dari halamannya.
- Admin: `http://127.0.0.1:5174`. Masuk dengan akun ADMIN dari `npm run db:seed`.
- Petugas: `http://127.0.0.1:5175`. Buat akunnya di admin, menu Petugas, lalu tugaskan pada jadwal.

Untuk langsung mencoba pemindaian, jalankan:

```bash
npm run demo:operator
```

Perintah ini membuat satu jadwal yang berangkat dalam 60 menit, menugaskan semua petugas aktif, lalu menampilkan alamat pesan dan alamat pindainya. Khusus database development lokal. Bila dijalankan lagi, jadwal yang masih sempat dipesan dipakai kembali.

---

## 8. Troubleshooting Umum

| Gejala | Penyebab Umum | Solusi |
|---|---|---|
| `ECONNREFUSED 127.0.0.1:3306` / test DB hang | MySQL Laragon belum menyala | Buka Laragon → klik **Start All** / jalankan MySQL, lalu uji `Test-NetConnection 127.0.0.1 -Port 3306` |
| `Access denied for user 'root'@'127.0.0.1'` saat `db:provision` | Password root MySQL tidak kosong | Set `$env:DB_PROVISION_PASSWORD="..."` sebelum menjalankan `npm run db:provision` |
| `EADDRINUSE` pada port `3000–3008` | Ada proses Node/service lain memakai port tersebut | Hentikan proses lama (`Get-NetTCPConnection -LocalPort 3000`) atau tutup terminal `start:all` sebelumnya |
| `Invalid configuration for DB_NAME` | Salah nama schema di `.env` | Pastikan `DB_NAME` cocok dengan pemiliknya (`user_db`, `transport_db`, `booking_db`, `payment_db`, `ticket_db`) |
| Sesi masih habis setelah 15 menit | `apps/auth-service/.env` dibuat sebelum DEC-040 | Ubah `ACCESS_JWT_TTL_SECONDS` menjadi `28800`, lalu jalankan ulang seluruh service |
| `/health/ready` mengembalikan `503` | File key di `keys/` atau `.env` belum lengkap | Jalankan `npm run keys:dev` dan pastikan seluruh path file key & kredensial DB di `.env` sudah terisi benar |
| Error `argon2` native binary saat `npm ci` | Versi Node.js berbeda drastis dari target prebuilt | Gunakan Node.js LTS `18.x` / `20.x` (sesuai `.nvmrc`) lalu jalankan ulang `npm ci` |

---

## 8. Catatan deployment: batas jaringan

Hanya API Gateway (`:3000`) yang boleh dijangkau klien. Port service internal `3001`–`3008` terikat ke `127.0.0.1` secara default; pada deployment non-lokal tutup port tersebut dengan firewall/security group dan jangan ubah `HOST` menjadi `0.0.0.0`. Aggregation (`:3008`) menjawab route baca publik tanpa melalui Gateway (DEC-018), sehingga perlindungannya bergantung pada batas jaringan ini. Gunakan HTTPS/TLS untuk akses publik.

