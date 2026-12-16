# PRD 00 — Project Overview

## Travel & Bus Booking Microservices

| Metadata | Keterangan |
|---|---|
| Document ID | PRD-00 |
| Versi | 1.0-draft |
| Status | READY_FOR_REVIEW (dokumen desain; belum disetujui) |
| Kategori studi kasus | E-commerce — pemesanan tiket transportasi |
| Model bisnis | Single operator, perjalanan terjadwal |
| Scope implementasi | Backend REST API |
| Teknologi utama | Node.js, Express.js, MySQL |
| Public web service | Midtrans Sandbox |
| Referensi internal | `AGENTS.md`, `README.md` |
| Dokumen berikutnya | `01-product-requirements.md` |

> Dokumen ini menetapkan baseline produk untuk pengembangan bertahap oleh AI Agent. Seluruh komponen yang disebutkan merupakan target rancangan, bukan bukti implementasi yang sudah berjalan. Pembuatan dokumen ini tidak memberikan izin untuk memulai coding.

## 1. Ringkasan proyek

Travel & Bus Booking Microservices adalah backend sistem pemesanan tiket bus dan travel antarkota secara online untuk satu perusahaan penyedia layanan transportasi. Perusahaan memiliki sejumlah armada, rute, titik keberangkatan dan tujuan, serta jadwal perjalanan yang dikelola oleh admin.

Pelanggan mencari perjalanan yang sudah dipublikasikan, memilih jadwal dan kursi, memasukkan data penumpang, membuat booking, membayar melalui payment gateway, kemudian memperoleh e-ticket. Petugas keberangkatan memvalidasi tiket dan mencatat penggunaan tiket. Admin memantau kegiatan operasional dan transaksi.

Sistem bukan layanan transportasi on-demand. Pelanggan tidak menentukan rute, meminta perjalanan privat, mengatur harga, atau memilih lokasi penjemputan bebas. Pilihan pelanggan dibatasi pada perjalanan terjadwal yang tersedia.

Fokus pengembangan adalah backend yang dapat dijalankan dan didemonstrasikan melalui Postman atau client REST API. Frontend, aplikasi mobile, serta tampilan dashboard grafis tidak menjadi deliverable awal. Dashboard dan e-ticket tetap disediakan sebagai data/API sesuai kontrak yang akan dirancang.

## 2. Latar belakang dan masalah

Pada studi kasus ini, diasumsikan perusahaan membutuhkan mekanisme pemesanan digital yang menghubungkan informasi perjalanan, inventaris kursi, transaksi pembayaran, dan tiket. Permasalahan berikut adalah kebutuhan desain hipotetis, bukan hasil observasi perusahaan tertentu.

| ID | Permasalahan | Dampak | Respons sistem |
|---|---|---|---|
| P-01 | Informasi rute, harga dan jadwal tidak tersentralisasi pada alur pemesanan | Pelanggan kesulitan menemukan perjalanan | Katalog perjalanan dan pencarian terintegrasi |
| P-02 | Ketersediaan kursi dapat berubah saat beberapa pelanggan memesan | Risiko kursi terjual ganda | Inventaris per jadwal dan reservasi atomik |
| P-03 | Status pembayaran perlu diverifikasi secara terpercaya | Booking dapat dikonfirmasi tanpa pembayaran yang sah | Integrasi Midtrans dan verifikasi server-side |
| P-04 | Tiket perlu terhubung dengan booking yang sah | Risiko tiket tidak valid atau digunakan berulang | E-ticket unik dan check-in atomik |
| P-05 | Data transaksi tersebar di beberapa domain layanan | Pelanggan/admin harus meminta data berulang | Aggregation Service |
| P-06 | Pengembangan dan pengujian lintas domain sulit dikelola sebagai satu tanggung jawab | Perubahan berdampak luas | Batas layanan dan kepemilikan data yang eksplisit |

## 3. Tujuan dan indikator keberhasilan

### 3.1 Tujuan produk

- Menyediakan alur pemesanan tiket perjalanan terjadwal dari pencarian sampai check-in.
- Menjaga konsistensi inventaris kursi serta menghubungkan booking, pembayaran dan tiket secara benar.
- Memungkinkan admin mengelola perjalanan dan memantau transaksi melalui API.
- Menyediakan akses informasi yang sesuai dengan role dan kepemilikan data.

### 3.2 Tujuan akademik

- Menjelaskan konsep sistem dalam kategori E-commerce.
- Merancang Stateless, Persistence dan Aggregation Microservices, masing-masing disertai diagram dan keamanan.
- Memperlihatkan seluruh service yang terlibat pada setiap proses bisnis melalui diagram alur atau sequence diagram.
- Mengintegrasikan satu public web service, yaitu Midtrans Sandbox.
- Menghasilkan backend yang dapat diuji dan didemonstrasikan secara lokal tanpa infrastruktur tambahan yang tidak diperlukan.

### 3.3 Kriteria keberhasilan tingkat proyek

| ID | Target | Bukti akhir yang diharapkan |
|---|---|---|
| GOAL-01 | Alur perjalanan dikelola admin | Admin dapat membuat dan mempublikasikan jadwal yang valid; pelanggan tidak dapat mengubahnya |
| GOAL-02 | Pemesanan end-to-end berjalan | Pencarian, reservasi, booking, pembayaran sandbox, e-ticket, dan check-in dapat didemonstrasikan |
| GOAL-03 | Tidak terjadi double booking | Dua request paralel atas kursi yang sama menghasilkan maksimal satu reservasi berhasil |
| GOAL-04 | Pembayaran dan tiket konsisten | Tiket tidak terbit sebelum pembayaran terverifikasi, booking terkonfirmasi dan kursi final |
| GOAL-05 | Akses terkontrol | Uji token invalid, role salah, ownership salah, dan akses internal tanpa otorisasi ditolak |
| GOAL-06 | Batas microservices dipertahankan | Delapan service dapat dijalankan independen; lima database logis mempunyai pemilik yang jelas |
| GOAL-07 | Ketiga tipe layanan dan integrasi publik terbukti | Diagram, kontrak API, pengujian dan demonstrasi tersedia |
| GOAL-08 | Kegagalan dapat ditangani | Retry, expiry, webhook duplikat dan kegagalan upstream tidak menyebabkan tiket ganda atau kehilangan ownership kursi |

Kriteria ini merupakan target. Threshold performa, detail acceptance test, serta mekanisme retry dan recovery akan dirinci di dokumen terkait; tidak ada klaim bahwa target telah tercapai.

## 4. Model bisnis dan terminologi domain

### 4.1 Model single operator

Satu perusahaan mengelola seluruh armada, rute, jadwal dan transaksi dalam satu sistem. Banyak armada dan jadwal tidak berarti banyak merchant. Tidak terdapat onboarding perusahaan transportasi lain, komisi marketplace, settlement antaroperator, maupun isolasi tenant multioperator.

### 4.2 Entitas konseptual

| Entitas | Makna | Pemilik data |
|---|---|---|
| Account | Identitas akun, kredensial dan role | User Service |
| Fleet | Armada bus/travel, identitas kendaraan dan kapasitas/layout kursi | Transport Service |
| Route | Rute berarah, asal, tujuan dan titik perjalanan yang ditetapkan admin | Transport Service |
| Schedule | Perjalanan pada waktu tertentu, menggunakan satu rute, satu armada dan harga yang ditetapkan | Transport Service |
| Schedule Seat | Unit inventaris kursi untuk satu jadwal tertentu | Transport Service |
| Seat Reservation | Hold sementara atas kursi untuk suatu booking, dengan batas waktu dan identitas reservasi | Transport Service |
| Booking | Pemesanan pelanggan, referensi jadwal/kursi, data penumpang, snapshot harga dan lifecycle | Booking Service |
| Payment | Transaksi dan status pembayaran provider | Payment Service |
| Ticket | Bukti hak perjalanan yang diterbitkan untuk kursi/penumpang terkonfirmasi | Ticket Service |
| Check-in | Pencatatan penggunaan tiket saat keberangkatan | Ticket Service |

Entitas ini adalah model konseptual, bukan definisi tabel atau kontrak API. Kardinalitas booking–penumpang–tiket, atribut final dan enum ditetapkan di PRD kebutuhan, aturan bisnis dan database.

### 4.3 Ilustrasi data perjalanan

| Atribut | Contoh simulasi |
|---|---|
| Rute | Surabaya → Jakarta |
| Titik berangkat | Terminal Bungurasih |
| Titik tujuan | Terminal Pulo Gebang |
| Armada | BUS-001, Executive |
| Kapasitas | 30 kursi |
| Jadwal | 20 Desember 2026, 17.00 WIB |
| Tarif | Rp350.000 per kursi |
| Kursi pilihan | A01 |

Admin dapat membuat jadwal lain untuk rute yang sama. Kursi A01 pada jadwal pertama berbeda inventarisnya dari kursi A01 pada jadwal kedua. Pelanggan tidak meminta admin membuat rute berdasarkan pencarian mereka. Semua data contoh bersifat fiktif dan bukan jadwal atau tarif nyata.

## 5. Aktor dan hak akses tingkat produk

| Aktor | Tujuan | Hak akses utama | Batas akses |
|---|---|---|---|
| Pelanggan | Mendapatkan tiket perjalanan | Registrasi/login, pencarian, pilih kursi, booking, pembayaran, tiket dan riwayat sendiri | Tidak dapat mengubah jadwal, harga, status pembayaran, atau booking pelanggan lain |
| Admin | Mengelola operasional | Kelola armada, rute, jadwal, harga, publikasi; pantau transaksi dan dashboard | Tidak dapat memalsukan pembayaran atau melewati validasi kursi/tiket |
| Petugas keberangkatan | Memeriksa hak perjalanan | Validasi tiket dan check-in sesuai kewenangan | Tidak otomatis memperoleh akses pengelolaan admin atau data pembayaran sensitif |
| Midtrans Sandbox | Memproses pembayaran uji | Mengembalikan hasil pembuatan transaksi dan mengirim notifikasi pembayaran | Bukan akun pengguna; akses hanya melalui kontrak integrasi khusus |

Matriks role-permission, provisioning akun admin/petugas, akses pencarian tanpa login dan batas akses petugas per jadwal akan difinalisasi pada PRD-01 dan PRD-06. Sistem tidak mengizinkan registrasi publik untuk role istimewa.

## 6. Scope produk

### 6.1 In scope — MVP backend

| ID | Modul | Cakupan | Service utama |
|---|---|---|---|
| MOD-01 | Akun dan keamanan | Registrasi pelanggan, login, profil, autentikasi dan RBAC | Auth, User |
| MOD-02 | Operasional transportasi | Armada, rute, jadwal, harga, publikasi, inventaris kursi | Transport |
| MOD-03 | Pencarian | Cari jadwal berdasarkan asal, tujuan dan tanggal; informasi harga dan ketersediaan | Aggregation, Transport |
| MOD-04 | Reservasi dan booking | Pilih kursi, data penumpang, hold, snapshot harga, lifecycle booking dan expiry | Booking, Transport |
| MOD-05 | Pembayaran | Inisiasi transaksi sandbox, webhook, verifikasi, deduplikasi dan rekonsiliasi | Payment, Booking, Transport |
| MOD-06 | E-ticket | Penerbitan tiket dan identifier QR unik; akses tiket milik pelanggan | Ticket |
| MOD-07 | Validasi keberangkatan | Pengecekan tiket dan pencatatan check-in tanpa penggunaan ganda | Ticket Validation, Ticket |
| MOD-08 | Informasi teragregasi | Detail dan riwayat booking, dashboard operasional | Aggregation beserta service sumber |
| MOD-09 | Infrastruktur dan pengujian | API Gateway, middleware, health check, logging, migration, seed, test dan dokumentasi | Gateway, seluruh service |

### 6.2 Out of scope

- Frontend web, mobile app, aplikasi petugas khusus, desain UI dashboard.
- Marketplace multioperator, komisi, settlement merchant, dan multi-tenancy.
- Rute on-demand, sewa armada privat, perubahan titik penjemputan bebas dan GPS tracking.
- Tarif dinamis, kupon/promosi kompleks, loyalty point, dan rekomendasi AI.
- Payment production, penyimpanan data kartu, dan otomatisasi refund production.
- Integrasi email/WhatsApp/SMS sebagai public service tambahan, kecuali scope diubah secara eksplisit.
- Infrastruktur Redis, message broker, Kubernetes, atau ORM tanpa kebutuhan dan persetujuan.

Penanganan pembayaran terlambat, pembatalan, dan kondisi yang memerlukan refund tetap harus dirancang agar data konsisten. Tidak adanya refund production bukan alasan mengabaikan status pengecualian atau menganggap uang otomatis dikembalikan.

## 7. Gambaran proses bisnis end-to-end

```mermaid
flowchart TD
    A[Admin mengelola armada dan rute] --> B[Admin menetapkan jadwal dan harga]
    B --> C[Publikasi jadwal dan inventaris kursi]
    C --> D[Pelanggan mencari perjalanan]
    D --> E[Pilih jadwal dan kursi serta isi data penumpang]
    E --> F{Reservasi atomik berhasil?}
    F -->|Tidak| D
    F -->|Ya| G[Booking menunggu pembayaran]
    G --> H[Inisiasi pembayaran Midtrans Sandbox]
    H --> I{Pembayaran terverifikasi?}
    I -->|Belum atau gagal| J[Tunggu sesuai batas waktu atau proses expiry]
    J -->|Kedaluwarsa sesuai aturan| K[Lepaskan hold yang masih sesuai]
    I -->|Berhasil| L{Booking dan kursi dapat dikonfirmasi?}
    L -->|Tidak| M[Rekonsiliasi pengecualian tanpa menerbitkan tiket]
    L -->|Ya| N[Konfirmasi kursi dan booking]
    N --> O[Terbitkan e-ticket secara idempotent]
    O --> P[Pelanggan melihat tiket]
    P --> Q[Petugas validasi dan check-in]
```

| Proses | Alur ringkas | Hasil bisnis |
|---|---|---|
| Operasional | Admin menetapkan armada/rute, membuat jadwal, harga dan inventaris sebelum publikasi | Jadwal dapat ditemukan pelanggan |
| Autentikasi | Auth memverifikasi kredensial melalui User dan menerbitkan token | Identitas pengguna terverifikasi |
| Pencarian | Aggregation membaca jadwal, rute, armada, harga dan ketersediaan dari Transport | Daftar perjalanan yang sesuai |
| Booking | Booking meminta hold ke Transport dan menyimpan data pemesanan serta harga tepercaya | Pesanan menunggu pembayaran |
| Pembayaran | Payment menginisiasi transaksi Midtrans, memverifikasi hasil provider dan mengoordinasikan konfirmasi Booking | Status pembayaran dan booking tercatat |
| Penerbitan tiket | Booking yang terkonfirmasi meminta Ticket menerbitkan tiket | E-ticket terkait perjalanan dan kursi |
| Expiry/recovery | Service pemilik state merekonsiliasi status dan melepaskan hold jika aturan mengizinkan | Tidak ada pelepasan kursi milik booking lain |
| Check-in | Ticket Validation meminta validasi/pencatatan penggunaan pada Ticket | Tiket sah tercatat telah digunakan satu kali |
| Informasi | Aggregation menggabungkan data berdasarkan role dan ownership | Riwayat, detail dan dashboard |

Alur ini adalah ringkasan bisnis, bukan urutan transaksi teknis final. PRD-02, PRD-03 dan PRD-07 akan menentukan sequence, retry, expiry vs pembayaran, serta kompensasi kegagalan per proses.

## 8. Baseline arsitektur microservices

### 8.1 Komponen dan batas tanggung jawab

| Komponen | Port usulan | Tipe utama | Tanggung jawab | Database usulan |
|---|---:|---|---|---|
| API Gateway | 3000 | Infrastruktur stateless | Public entry point, routing, kontrol akses awal dan rate limiting | — |
| Auth Service | 3001 | Stateless | Autentikasi melalui User, penerbitan JWT | — |
| User Service | 3002 | Persistence | Akun, role, profil, kredensial hash dan verifikasi kredensial internal | `user_db` |
| Transport Service | 3003 | Persistence | Armada, rute, jadwal, harga dan reservasi kursi | `transport_db` |
| Booking Service | 3004 | Persistence | Booking, penumpang, harga snapshot, koordinasi lifecycle | `booking_db` |
| Payment Service | 3005 | Persistence | Transaksi provider, status, webhook dan rekonsiliasi pembayaran | `payment_db` |
| Ticket Service | 3006 | Persistence | Penerbitan tiket dan perubahan status penggunaan | `ticket_db` |
| Ticket Validation Service | 3007 | Stateless | Koordinasi validasi/check-in tiket tanpa menyimpan state sendiri | — |
| Aggregation Service | 3008 | Aggregation | Komposisi pencarian, detail/riwayat booking dan dashboard | — |
| Midtrans Sandbox | HTTPS eksternal | Public web service | Proses pembayaran simulasi dan notifikasi | Dikelola provider |

Total: 8 microservices bisnis/internal, 1 API Gateway, 5 database logis pada satu MySQL server dan 1 public web service. Port adalah baseline dari README dan harus diaudit pada Phase 00.

### 8.2 Topologi konseptual

```mermaid
flowchart TB
    C[Client REST API / Postman] --> G[API Gateway :3000]
    G --> A[Auth :3001]
    G --> U[User :3002]
    G --> T[Transport :3003]
    G --> B[Booking :3004]
    G --> P[Payment :3005]
    G --> K[Ticket :3006]
    G --> V[Ticket Validation :3007]
    G --> S[Aggregation :3008]
    A --> U
    B --> T
    P --> B
    B --> K
    V --> K
    S --> U
    S --> T
    S --> B
    S --> P
    S --> K
    P --> M[Midtrans Sandbox]
    M -->|Webhook khusus| G
    U --> UD[(user_db)]
    T --> TD[(transport_db)]
    B --> BD[(booking_db)]
    P --> PD[(payment_db)]
    K --> KD[(ticket_db)]
```

Diagram mengikuti topologi README; belum menggambarkan semua arah panggilan internal dan callback yang mungkin dibutuhkan, misalnya validasi booking saat inisiasi pembayaran. Panah gateway bukan izin mengekspos seluruh endpoint. Detail diselesaikan di PRD-03 dan PRD-05.

### 8.3 Alasan pembagian service

- **Stateless:** Auth tidak menyimpan sesi atau akun dalam database sendiri. Ticket Validation tidak menyimpan status penggunaan tiket; mutasi atomik tetap dilakukan Ticket Service.
- **Persistence:** User, Transport, Booking, Payment, dan Ticket mempunyai kepemilikan data dan lifecycle berbeda. Tiap service mengakses database miliknya saja.
- **Aggregation:** Satu Aggregation Service menangani beberapa use case komposisi melalui endpoint terpisah. Tidak memiliki database bisnis, tidak mengubah status transaksi dan tidak menggantikan service sumber.
- **Transport domain:** Armada, rute, jadwal dan kursi digabung agar konsistensi inventaris dapat ditangani dengan transaksi lokal MySQL dan tidak memecah service sekadar berdasarkan tabel.

Klasifikasi adalah tanggung jawab utama; handler pada Persistence dan Aggregation juga dapat stateless dalam konteks session HTTP. API Gateway bukan business microservice tambahan. Biaya komunikasi, kegagalan parsial, dan konsistensi lintas service adalah konsekuensi desain yang perlu dikelola, bukan keuntungan otomatis dari microservices.

## 9. Prinsip bisnis dan konsistensi yang tidak boleh dilanggar

| ID | Invarian |
|---|---|
| INV-01 | Hanya admin berwenang yang mengatur rute, armada, jadwal dan harga. Pelanggan memesan jadwal yang telah dipublikasikan. |
| INV-02 | Satu jadwal memakai satu rute dan satu armada. Inventaris kursi dimiliki per jadwal; jadwal tidak boleh menggunakan armada secara bentrok menurut aturan yang disetujui. |
| INV-03 | Harga berasal dari server dan disimpan sebagai snapshot booking. Nominal client bukan sumber kebenaran. |
| INV-04 | Transport harus mencegah reservasi ganda melalui transaksi/constraint/locking atomik. Hold mempunyai expiry dan identitas kepemilikan. |
| INV-05 | Booking tidak dapat ditandai terkonfirmasi hanya karena redirect atau klaim client; Payment harus memverifikasi hasil provider dan kecocokan transaksi. |
| INV-06 | Pembayaran sukses tidak otomatis menjamin kursi masih dimiliki booking. Kondisi terlambat atau ambigu masuk rekonsiliasi, bukan penerbitan tiket paksa. |
| INV-07 | E-ticket terbit hanya setelah pembayaran sah, booking terkonfirmasi, kursi final; retry tidak menggandakan tiket. |
| INV-08 | Check-in mengubah status penggunaan tiket secara atomik dan tidak memungkinkan penggunaan ganda. |
| INV-09 | Service tidak mengakses database milik service lain. Tidak ada foreign key lintas database layanan. |
| INV-10 | Hak akses dan ownership diperiksa oleh service yang berwenang, bukan hanya oleh client atau gateway. |

Status, transisi, TTL, transaksi, dan kebijakan pengecualian akan menjadi aturan normatif pada PRD-02. Jangan membuat enum atau mekanisme final hanya dari nama deskriptif di dokumen ini.

## 10. Technology baseline

| Layer | Pilihan |
|---|---|
| Runtime | Node.js, versi LTS kompatibel ditetapkan Phase 00 |
| Framework | Express.js |
| Database | MySQL, InnoDB |
| Driver/access | `mysql2/promise`, pool, parameterized raw SQL |
| Komunikasi | REST HTTP/JSON dan internal service authentication |
| Gateway | Express.js |
| Authentication | JWT access token tanpa session lokal |
| Authorization | RBAC dan resource ownership |
| Password hashing | Argon2id |
| Integrasi publik | Midtrans Sandbox |
| Konfigurasi | Environment variables / dotenv, `.env.example` tanpa secret |
| Testing | Automated tests dan Postman |
| Repository | Monorepo, setiap service independen |
| Local execution | Port terpisah, satu MySQL server dengan lima database logis |

Express.js dan MySQL merupakan pilihan teknologi eksplisit pengguna. Pilihan teknis lain mempertahankan baseline AGENTS/README, masih tunduk pada finalisasi versi, kontrak dan pemeriksaan kompatibilitas. Tidak ada dependency yang dipasang pada tahap ini.

## 11. Kebutuhan nonfungsional tingkat proyek

| ID | Area | Target desain |
|---|---|---|
| NFR-01 | Security | JWT tervalidasi, RBAC, ownership, credential internal, password hash, query berparameter, secret terisolasi |
| NFR-02 | Consistency | Transaksi lokal atomik; idempotency, kompensasi dan rekonsiliasi untuk alur lintas database |
| NFR-03 | Reliability | Timeout dan error handling eksplisit; kegagalan upstream tidak menghasilkan data sukses palsu |
| NFR-04 | Maintainability | Kode modular, controller/service/repository sesuai tanggung jawab, utilitas reusable tanpa coupling domain |
| NFR-05 | Testability | Unit, integration, contract, end-to-end dan security test yang relevan |
| NFR-06 | Observability | Health endpoint, correlation ID, log terstruktur dan audit tindakan penting tanpa kebocoran secret/PII |
| NFR-07 | Performance | Query dan index sesuai akses; hindari N+1 call, request tanpa batas dan operasi sinkron yang tidak perlu |
| NFR-08 | Operability | Konfigurasi lokal terdokumentasi, migration/seed dapat ditelusuri, service dapat dijalankan independen |
| NFR-09 | Privacy | Data penumpang minimum sesuai kebutuhan; QR tidak memuat PII sensitif; log dan agregasi meminimalkan data |

Target kuantitatif latency, throughput dan kapasitas tidak ditentukan tanpa skenario pengujian. HTTP lokal diperbolehkan untuk development, sedangkan akses publik dan lingkungan deployment wajib dirancang dengan TLS yang sesuai.

## 12. Public web service — Midtrans Sandbox

Midtrans Sandbox digunakan sebagai layanan pembayaran eksternal tunggal untuk memenuhi kebutuhan studi kasus. Payment Service menjadi satu-satunya pemilik integrasi provider dan secret Midtrans. Client tidak dapat mengubah status transaksi secara langsung.

Secara konseptual, Payment Service membuat transaksi berdasarkan booking yang sah, mengembalikan informasi pembayaran sesuai kontrak, menerima notifikasi melalui endpoint webhook khusus di Gateway, memverifikasi autentisitas dan status provider, lalu mengoordinasikan perubahan status booking. Verifikasi harus mencocokkan referensi transaksi, nominal dan status yang relevan serta menangani duplikasi.

Detail produk API Midtrans, format signature, status provider, konfigurasi callback dan mekanisme pengujian akan diverifikasi terhadap dokumentasi resmi saat PRD integrasi/keamanan dibuat. Sandbox tidak memproses uang nyata. Pengujian webhook dapat membutuhkan endpoint HTTPS yang dapat diakses provider atau prosedur pengujian terkontrol; kebutuhan tersebut harus diaudit pada fase pembayaran.

## 13. Deliverable dan keterlacakan tugas akademik

| Ketentuan soal | Dokumen yang memenuhi | Deliverable |
|---|---|---|
| a. Jelaskan rencana sistem | PRD-00, PRD-01 | Gambaran sistem, aktor, scope dan kebutuhan |
| b.i. Stateless (gambar + penjelasan + keamanan) | PRD-03, PRD-06 | Diagram Auth dan Ticket Validation, tanggung jawab dan kontrol keamanan |
| b.ii. Persistence (gambar + penjelasan + keamanan) | PRD-03, PRD-04, PRD-06 | Diagram lima persistence service, data ownership dan kontrol keamanan |
| b.iii. Aggregation (gambar + penjelasan + keamanan) | PRD-03, PRD-06 | Diagram komposisi data per use case dan kontrol akses |
| b.iv. Gambar semua service yang terlibat dalam setiap proses | PRD-07, PRD-05 | Flowchart/sequence diagram per proses, kontrak komunikasi |
| b.v. Tambahkan satu public web service | PRD-03, PRD-05, PRD-06, PRD-07 | Integrasi Midtrans Sandbox dan alur notifikasi |

Deliverable engineering tambahan: source code backend Express, MySQL migration dan seed, konfigurasi contoh, Postman collection, automated tests, README operasional, serta catatan hasil pengujian. Deliverable ini merupakan target pengembangan, bukan klaim bahwa soal mewajibkan seluruh implementasi kode; soal utamanya meminta perancangan arsitektur.

## 14. Risiko dan mitigasi awal

| Risiko | Dampak | Mitigasi desain |
|---|---|---|
| Dua pelanggan memilih kursi yang sama | Overbooking | Transport sebagai single owner; locking/constraint dan uji paralel |
| Hold kedaluwarsa saat pembayaran masuk | Pembayaran tanpa kursi | Aturan expiry, verifikasi kepemilikan, status pengecualian dan rekonsiliasi |
| Webhook diterima berulang atau tidak berurutan | Status salah/tiket ganda | Verifikasi, deduplikasi, idempotency dan state transition yang sah |
| Service atau koneksi gagal | Operasi parsial | Timeout, retry aman, kompensasi dan recovery yang terdokumentasi |
| Harga jadwal berubah | Nominal tidak konsisten | Snapshot harga saat booking; kebijakan perubahan dijelaskan di PRD-02 |
| Akses langsung ke internal API | Bypass otorisasi | Isolasi endpoint dan autentikasi antarservice |
| Scope terlalu luas | Pengerjaan sulit selesai | Single operator, backend-only dan grouping domain Transport |
| Konflik port/versi atau akses webhook | Demo gagal | Audit environment dan pengujian lokal sebelum fase terkait |

## 15. Keputusan baseline dan hal yang belum dikunci

### 15.1 Baseline yang dipertahankan

- Tema pemesanan tiket bus dan travel terjadwal; rute ditetapkan admin, bukan pelanggan.
- Express.js dan MySQL.
- Single operator, backend-only, delapan microservices, satu Gateway, lima database logis dan Midtrans Sandbox, mengikuti konsep serta dokumen utama sebelumnya.
- Pengembangan bertahap dengan approval checkpoint; tidak ada eksekusi kode otomatis dari dokumen desain.

### 15.2 Open decisions

| ID | Keputusan yang belum final | Dokumen penentu |
|---|---|---|
| OD-01 | Akses pencarian publik, field registrasi, permission dan provisioning admin/petugas | PRD-01, PRD-06 |
| OD-02 | Jumlah penumpang/kursi per booking, kapasitas maksimum dan detail identitas penumpang | PRD-01, PRD-02 |
| OD-03 | Durasi hold, expiry pembayaran, pembatalan, kebijakan pembayaran terlambat/refund dan intervensi admin | PRD-02 |
| OD-04 | Aturan jadwal, waktu tiba, overlap armada, perubahan jadwal/harga setelah booking dan layout kursi | PRD-02, PRD-04 |
| OD-05 | Enum lifecycle, sumber kebenaran status, idempotency key, recovery dan kompensasi | PRD-02, PRD-03, PRD-05 |
| OD-06 | Struktur tabel, ID, tipe data uang/waktu, indeks, migration dan mekanisme locking | PRD-04 |
| OD-07 | URL, payload, error code dan API internal/public | PRD-05 |
| OD-08 | JWT algorithm/TTL, refresh policy, internal credentials, verifikasi webhook dan QR | PRD-06 |
| OD-09 | Detail sequence dan failure path per proses | PRD-07 |
| OD-10 | Versi runtime/dependency, port aktual, struktur kode final dan runner lokal | Phase 00/01 |
| OD-11 | Bentuk output e-ticket (JSON/QR atau PDF tambahan) dan batas validasi petugas | PRD-01, PRD-02, PRD-06 |

AI Agent wajib mempertahankan status usulan untuk keputusan terbuka, menyampaikan dampak pilihan, dan meminta persetujuan sebelum mengunci aturan kritis. Jangan menggunakan daftar ini sebagai alasan menambah fitur di luar MVP.

## 16. Urutan dokumentasi dan pengembangan

| Dokumen desain | Fokus |
|---|---|
| `00-project-overview.md` | Konteks, scope dan baseline sistem (dokumen ini) |
| `01-product-requirements.md` | Kebutuhan, role dan acceptance criteria per fitur |
| `02-business-rules.md` | Aturan domain, lifecycle dan exception |
| `03-system-architecture.md` | Topologi, service boundary, komunikasi dan diagram tiga tipe |
| `04-database-architecture.md` | Skema MySQL per service, constraints dan transaksi |
| `05-api-contract.md` | Kontrak REST publik/internal dan webhook |
| `06-security-architecture.md` | Model keamanan setiap service dan integrasi |
| `07-business-process-flow.md` | Diagram semua proses, normal dan exception |
| `08-development-roadmap.md` | Dependensi, tahapan, kriteria penyelesaian |

Setelah desain yang dibutuhkan selesai dan disetujui, lanjutkan melalui `docs/implementation/` Phase 00–10 sesuai urutan pada AGENTS.md. Gunakan `docs/progress/` untuk keputusan dan bukti hasil aktual saat dokumennya tersedia.

## 17. Instruksi penggunaan dokumen oleh AI Agent

1. Baca `AGENTS.md`, `README.md` dan PRD ini sebelum membuat spesifikasi berikutnya.
2. Turunkan requirement dari MOD, GOAL, INV dan NFR; gunakan ID untuk keterlacakan, bukan sebagai nama tabel otomatis.
3. Pertahankan batas scope dan ownership. Jangan menambah service atau database hanya karena ada entitas baru.
4. Jangan menetapkan nilai final untuk open decisions tanpa persetujuan pengguna. Catat konflik dan keputusan terbaru.
5. Jangan menghasilkan kode, membuat schema atau menjalankan migration pada fase dokumentasi ini.
6. Jika desain berubah, perbarui dokumen terdampak dan decision log ketika tersedia; jangan menyisakan kontrak yang saling bertentangan.
7. Laporkan hasil aktual dan hentikan pekerjaan di checkpoint yang diminta.