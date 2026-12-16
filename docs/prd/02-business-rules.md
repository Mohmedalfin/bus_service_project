# PRD 02 — Business Rules

## Travel & Bus Booking Microservices

| Metadata | Keterangan |
|---|---|
| Document ID | PRD-02 |
| Versi | 1.0-draft |
| Status | READY_FOR_REVIEW |
| Scope | Backend REST API; single operator; perjalanan terjadwal |
| Referensi | `../../AGENTS.md`, `../../README.md`, `00-project-overview.md`, `01-product-requirements.md` |
| Dokumen berikutnya | `03-system-architecture.md` |

> Dokumen ini merupakan spesifikasi aturan bisnis yang diusulkan untuk persetujuan. Setelah disetujui, aturan dan state machine menjadi acuan PRD arsitektur, database, API, keamanan, proses bisnis, serta implementasi. Penyusunan dokumen bukan persetujuan coding. Nilai konfigurasi dan kebijakan baru tidak dianggap disetujui hanya karena pengguna meminta melanjutkan penyusunan PRD.

## 1. Tujuan dan prinsip domain

Sistem menjual tiket bus/travel milik satu perusahaan untuk jadwal yang telah ditetapkan oleh admin. Pelanggan hanya memilih jadwal dan kursi yang tersedia, bukan mengajukan rute atau menentukan tarif. Sistem harus menjaga konsistensi antara ketersediaan kursi, pembayaran, booking, penerbitan tiket dan check-in meskipun masing-masing domain memiliki database sendiri.

Aturan ber-ID `BR-*` bersifat normatif setelah dokumen disetujui. Kata **wajib** berarti kondisi yang harus dibuktikan oleh implementasi dan test; **usulan** berarti keputusan yang masih memerlukan persetujuan. Nama status dalam dokumen adalah kontrak domain usulan, bukan bukti enum database yang sudah tersedia.

### 1.1 Kepemilikan state

| Domain / service | Otoritas tunggal | Database |
|---|---|---|
| User :3002 | Akun, kredensial, profil, role, status akun | `user_db` |
| Transport :3003 | Armada, rute, jadwal, tarif, inventaris, hold, penugasan petugas | `transport_db` |
| Booking :3004 | Intent booking, penumpang, snapshot, lifecycle booking dan koordinasi penyelesaian | `booking_db` |
| Payment :3005 | Payment attempt, order provider, hasil verifikasi, rekonsiliasi pembayaran | `payment_db` |
| Ticket :3006 | E-ticket, status penggunaan, bukti check-in | `ticket_db` |
| Auth :3001 | Autentikasi stateless dan penerbitan JWT berdasarkan data User | Tidak ada |
| Ticket Validation :3007 | Validasi/check-in melalui API Ticket dan otorisasi jadwal | Tidak ada |
| Aggregation :3008 | Komposisi informasi read-only dari service pemilik | Tidak ada |
| API Gateway :3000 | Routing, kontrol akses awal, rate limiting | Tidak ada database bisnis |

BR-CORE-01 — Tidak ada service yang membaca/menulis database domain lain secara langsung. Identitas lintas domain berupa referensi ID; validasi melalui API. Tidak ada cross-database JOIN atau distributed transaction SQL.

BR-CORE-02 — State pembayaran, booking, kursi, tiket dan penerbitan adalah state berbeda. Sukses pembayaran tidak otomatis berarti booking terkonfirmasi. Aggregation tidak berwenang memperbaiki state bisnis.

BR-CORE-03 — Seluruh mutasi memakai identitas pengguna atau service yang sah, validasi ownership dan aturan transisi. Request client, redirect pembayaran, dan header role arbitrer bukan sumber kebenaran.

## 2. Decision register dan parameter MVP

Keputusan baseline berasal dari pembahasan sebelumnya; keputusan baru merupakan rekomendasi yang dipilih untuk membuat desain konkret. PRD-01 bagian 16 menjadi referensi traceability.

| ID | Referensi PRD-01 | Usulan kebijakan operasional | Status |
|---|---|---|---|
| BR-DEC-01 | REQ-DEC-01 | Guest dapat mencari; hanya CUSTOMER aktif dapat booking | PROPOSED |
| BR-DEC-02 | REQ-DEC-02 | Satu jadwal per booking; satu penumpang/tiket per kursi; all-or-nothing | PROPOSED |
| BR-DEC-03 | REQ-DEC-03 | Maksimal 4 kursi/booking, minimal 1 | PROPOSED |
| BR-DEC-04 | REQ-DEC-04 | Hold 15 menit sejak berhasil; provider tidak boleh melewati deadline; expiry/reconciliation sebelum release | PROPOSED |
| BR-DEC-05 | REQ-DEC-05 | Tarif tetap per kursi per jadwal; IDR integer; tanpa promo/biaya tambahan | PROPOSED (tarif oleh admin adalah baseline) |
| BR-DEC-06 | REQ-DEC-06 | Satu titik naik dan turun tetap; tidak ada penjualan segmen | PROPOSED |
| BR-DEC-07 | REQ-DEC-07 | Pembatalan pelanggan hanya sebelum pembayaran sukses dan setelah aman di provider | PROPOSED |
| BR-DEC-08 | REQ-DEC-08 | Pembayaran terlambat tanpa kursi yang sah masuk rekonsiliasi; refund otomatis di luar MVP | PROPOSED |
| BR-DEC-09 | REQ-DEC-09 | OPERATOR harus ditugaskan per jadwal; admin bukan operator otomatis | PROPOSED |
| BR-DEC-10 | REQ-DEC-10 | UTC untuk penyimpanan; Asia/Jakarta untuk kalender bisnis; check-in H-60 menit hingga sebelum waktu berangkat | PROPOSED |
| BR-DEC-11 | REQ-DEC-11 | Jadwal dipublikasikan menjadi immutable untuk data kritis; perubahan via jadwal pengganti sebelum ada hold/transaksi aktif | PROPOSED |
| BR-DEC-12 | REQ-DEC-12 | Email unik ternormalisasi, Argon2id, JWT; TTL/revocation di PRD-06 | PROPOSED (hash/JWT baseline) |
| BR-DEC-13 | REQ-DEC-13 | E-ticket JSON + opaque QR identifier; PDF opsional | PROPOSED |
| BR-DEC-14 | REQ-DEC-14 | Satu payment attempt per booking untuk MVP; retry hanya melanjutkan attempt yang sama; gagal definitif mengakhiri booking | PROPOSED |
| BR-DEC-15 | REQ-DEC-15 | Target performa dan kapasitas mengikuti PRD-01/08; tidak menetapkan SLA produksi | DEFERRED |
| BR-DEC-16 | Tambahan | Cutoff booking baru 15 menit sebelum berangkat; tidak membuat hold yang melewati waktu berangkat | PROPOSED |
| BR-DEC-17 | Tambahan | Polling recovery lokal tiap 30 detik (configurable), durable work items dalam DB pemilik; tanpa message broker | PROPOSED |

Baseline yang dipertahankan: single operator, rute/armada/jadwal/harga ditetapkan admin, backend-only Express.js + MySQL, REST API, delapan microservices internal, lima database logis, satu gateway, Midtrans Sandbox.

### 2.1 Parameter konfigurasi usulan

| Parameter logis | Default | Makna |
|---|---:|---|
| `MAX_SEATS_PER_BOOKING` | 4 | Batas kursi per booking |
| `HOLD_TTL_SECONDS` | 900 | Batas pembayaran/hold sejak sukses reservasi |
| `BOOKING_CUTOFF_SECONDS` | 900 | Batas minimal jarak keberangkatan untuk booking baru |
| `CHECKIN_OPEN_SECONDS_BEFORE_DEPARTURE` | 3600 | Awal jendela check-in |
| `RECOVERY_POLL_INTERVAL_SECONDS` | 30 | Interval scan pekerjaan recovery; bukan jaminan penyelesaian |
| `BUSINESS_TIMEZONE` | Asia/Jakarta | Timezone input/output dan pengelompokan tanggal bisnis |
| `CURRENCY` | IDR | Mata uang tunggal |

Nilai konfigurasi berlaku pada booking baru; deadline yang telah disimpan tidak berubah saat konfigurasi diperbarui. Waktu menggunakan jam server/DB yang tersinkronisasi, bukan jam client. Pada konflik waktu yang tidak dapat dipastikan, hentikan perubahan berisiko dan rekonsiliasi. Durasi minimum pembayaran dan precision expiry yang didukung Midtrans harus diverifikasi pada desain integrasi; jangan membulatkan ke atas hingga melampaui deadline.

## 3. Aturan akun dan otorisasi

| ID | Aturan | Enforcement |
|---|---|---|
| BR-USR-01 | Registrasi publik hanya menghasilkan CUSTOMER. Role/status kiriman client tidak boleh menaikkan privilege. | Auth, User |
| BR-USR-02 | Email wajib unik setelah trim dan normalisasi huruf kecil; password tidak disimpan plaintext. | User + unique constraint |
| BR-USR-03 | Akun ACTIVE dapat login; DISABLED ditolak. Mutasi bisnis sensitif memerlukan pemeriksaan status aktif terkini dari User atau mekanisme revocation yang disetujui. | Auth, service pemilik |
| BR-USR-04 | CUSTOMER hanya mengelola profil dan booking, payment serta tiket sendiri. | Service pemilik; Aggregation melakukan ownership check sebelum fan-out |
| BR-USR-05 | ADMIN mengelola master, jadwal, provisioning OPERATOR, dan membaca transaksi; tidak dapat memaksa payment sukses atau membuat tiket. | User, Transport, Payment, Ticket |
| BR-USR-06 | OPERATOR hanya mendapat manifest, validasi dan check-in untuk jadwal yang ditugaskan. Admin tidak otomatis mewarisi hak check-in. | Transport, Ticket Validation, Ticket |
| BR-USR-07 | Akun admin awal dibuat melalui provisioning aman, bukan register publik. Penghapusan fisik akun dengan histori transaksi tidak didukung pada MVP. | User |
| BR-USR-08 | Identitas service internal bukan role pengguna; hanya caller yang diizinkan dapat menjalankan operasi domain internal. | Semua service |

State akun usulan: `ACTIVE`, `DISABLED`. Admin dapat menonaktifkan/mengaktifkan OPERATOR melalui jalur terotorisasi dan audit. Penonaktifan tidak menghapus histori. Booking yang sudah memiliki pembayaran tidak dibatalkan hanya karena akun dinonaktifkan; recovery internal tetap menyelesaikan kewajiban transaksi. Detail JWT, password policy, masa berlaku, rotasi kunci dan revocation dibahas PRD-06.

## 4. Aturan armada, rute dan jadwal

### 4.1 Master data

| ID | Aturan |
|---|---|
| BR-TRN-01 | Armada mempunyai kode unik, tipe BUS/TRAVEL, kapasitas positif, dan label kursi unik. Kapasitas sama dengan jumlah label aktif pada layout. |
| BR-TRN-02 | Rute berarah; kota asal dan tujuan berbeda. Surabaya–Jakarta berbeda dari Jakarta–Surabaya. Satu titik naik dan satu titik turun ditetapkan admin. |
| BR-TRN-03 | Master memiliki status ACTIVE/INACTIVE. Master nonaktif tidak dapat digunakan untuk membuat atau mempublikasikan jadwal baru. |
| BR-TRN-04 | Data master yang pernah digunakan tidak boleh dihapus secara fisik melalui API bisnis. Perubahan tidak mengubah snapshot jadwal lama. Penonaktifan master tidak membatalkan jadwal terpublikasi secara otomatis. |
| BR-TRN-05 | Satu jadwal menggunakan satu armada dan satu rute; jadwal berisi waktu berangkat, estimasi tiba, harga per kursi, snapshot rute/titik naik-turun dan layout kursi. |
| BR-TRN-06 | Waktu estimasi tiba harus lebih besar daripada waktu berangkat; jadwal baru harus berada di masa depan. Tarif rupiah integer positif. |
| BR-TRN-07 | Armada tidak dapat memiliki dua jadwal non-cancelled dengan interval waktu beririsan. Interval [berangkat, tiba) memungkinkan jadwal berikutnya dimulai tepat saat jadwal sebelumnya selesai; buffer operasional tidak dimodelkan pada MVP. |
| BR-TRN-08 | Pengecekan overlap wajib serial terhadap armada yang sama (mis. lock baris armada pada transaksi MySQL). Dua admin tidak dapat mempublikasikan jadwal bentrok akibat race. |
| BR-TRN-09 | Inventaris dibentuk dari snapshot layout pada transaksi lokal pembuatan jadwal. Setiap pasangan schedule ID dan label kursi unik. Publikasi gagal bila inventaris tidak lengkap. |
| BR-TRN-10 | Perubahan layout master tidak mengubah kursi jadwal lama. Perubahan draft kritis boleh rebuild inventaris jika belum ada reservasi; seluruh update harus atomik. |

Contoh simulasi: BUS-001, 30 kursi, Surabaya → Jakarta, tanggal 20 Desember 2026 17.00 WIB, estimasi tiba 21 Desember 2026 05.00 WIB, Rp350.000/kursi. Jadwal lain pada armada yang sama mempunyai inventaris terpisah dan tidak boleh overlap. Contoh bukan jadwal nyata.

### 4.2 Lifecycle jadwal

| Status | Arti |
|---|---|
| `DRAFT` | Belum dijual; hanya admin dapat melihat/mengubah data operasional |
| `PUBLISHED` | Jadwal telah dipublikasikan; eligibility jual tetap bergantung pada cutoff dan kursi |
| `CANCELLED` | Jadwal ditarik sebelum memiliki transaksi yang harus dipenuhi; tidak dapat dijual |
| `DEPARTED` | Waktu berangkat tercapai; penjualan/check-in baru ditutup |
| `COMPLETED` | Estimasi tiba tercapai; perjalanan dianggap selesai pada simulasi MVP |

| Dari | Ke | Trigger dan guard |
|---|---|---|
| DRAFT | PUBLISHED | ADMIN; master aktif; jadwal valid, tidak bentrok, inventaris lengkap; waktu sebelum cutoff |
| DRAFT | CANCELLED | ADMIN; tidak pernah ada transaksi aktif |
| PUBLISHED | CANCELLED | ADMIN; sebelum berangkat; tidak ada hold, kursi terjual atau intent/booking yang belum terselesaikan |
| PUBLISHED | DEPARTED | Waktu server >= departure_at; proses recovery boleh memperbarui state terpersisten |
| DEPARTED | COMPLETED | Waktu server >= estimated_arrival_at |

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> PUBLISHED
    DRAFT --> CANCELLED
    PUBLISHED --> CANCELLED
    PUBLISHED --> DEPARTED
    DEPARTED --> COMPLETED
```

BR-TRN-11 — Setelah publikasi, data kritis (rute, armada, layout, tarif, titik perjalanan, waktu) tidak dapat diubah langsung. Admin membuat jadwal pengganti setelah pembatalan jadwal lama yang memenuhi guard. Pembatalan perjalanan yang sudah memiliki kursi terjual atau kewajiban pembayaran tidak didukung dalam MVP. Jadwal baru harus memiliki ID baru.

BR-TRN-12 — Guard pembatalan harus sinkron dengan operasi hold di Transport: lock jadwal, tolak hold baru ketika pembatalan sedang diproses, dan verifikasi tidak ada ownership aktif. Booking intent yang belum memperoleh hold tidak boleh dilanjutkan untuk jadwal cancelled. Jika kondisi pembayaran/booking yang berkaitan tidak dapat dipastikan, jangan membatalkan.

BR-TRN-13 — Eligibility jual dihitung dari state dan waktu aktual, bukan hanya job scheduler. Jadwal PUBLISHED hanya menerima hold jika `now < departure_at - BOOKING_CUTOFF_SECONDS`; hold harus mempunyai deadline sebelum atau tepat waktu keberangkatan. Dengan default 15 menit, cutoff ketat membuat deadline selalu sebelum keberangkatan.

BR-TRN-14 — Penugasan petugas hanya untuk akun OPERATOR aktif; satu petugas dapat ditugaskan ke beberapa jadwal dan satu jadwal dapat memiliki beberapa petugas. Pencabutan berlaku untuk tindakan berikutnya; check-in historis tetap disimpan. Verifikasi penugasan di waktu tindakan, bukan sekadar claim JWT.

## 5. Pencarian dan informasi harga

| ID | Aturan |
|---|---|
| BR-SRC-01 | Guest dan pengguna login dapat mencari asal, tujuan, tanggal berangkat lokal. Hanya jadwal terpublikasi yang masih eligible jual muncul; jadwal sold-out boleh ditampilkan dengan indikator penuh, tetapi tidak dapat dipesan. |
| BR-SRC-02 | Informasi kursi publik hanya memuat label dan ketersediaan, bukan ID pemesan, penumpang, deadline pemegang atau reservation token. |
| BR-SRC-03 | Kursi AVAILABLE berarti dapat diperebutkan saat hold; search bukan reservasi dan bukan jaminan transaksi. HELD yang lewat deadline tetap unavailable sampai release sah. |
| BR-SRC-04 | Harga final berasal dari snapshot tepercaya Transport yang dibuat bersamaan dengan hold. Harga dari client tidak dipakai untuk menentukan nominal; jika client menyertakan expected price yang berbeda, tolak dan minta konfirmasi ulang. |
| BR-SRC-05 | Gunakan IDR integer dan perkalian aman dari overflow. `total_amount = unit_price × seat_count`. Tidak ada biaya administrasi tambahan, promo, pajak terpisah atau dynamic pricing dalam MVP. |

## 6. Model booking dan penumpang

| ID | Aturan |
|---|---|
| BR-BKG-01 | Satu booking dibuat oleh satu CUSTOMER aktif, untuk satu jadwal, dengan 1–4 kursi unik. Jumlah penumpang harus sama dengan jumlah kursi. |
| BR-BKG-02 | Penumpang minimal memiliki nama dan label/referensi kursi; kontak pemesan disimpan sebagai snapshot nama/telepon/email yang relevan. Tidak memerlukan NIK/KTP. Pemesan tidak harus ikut perjalanan. |
| BR-BKG-03 | Booking menyimpan owner, jadwal, harga unit, total, data perjalanan, kursi dan nama penumpang sebagai snapshot. Data tersebut tidak dapat diedit setelah hold berhasil; buat booking baru setelah pembatalan sah bila perlu. |
| BR-BKG-04 | Booking ID dibuat dan intent disimpan secara durable sebelum request hold eksternal, agar recovery dapat menemukan operasi yang responsnya hilang. |
| BR-BKG-05 | Permintaan create booking membawa idempotency key yang di-scope ke owner dan operasi. Key sama + payload ekuivalen mengembalikan resource/hasil yang sama; key sama + payload berbeda adalah konflik. |
| BR-BKG-06 | Booking tidak boleh menerima pembayaran sebelum hold semua kursi sukses, snapshot tersimpan, dan state PENDING_PAYMENT tercapai. |
| BR-BKG-07 | Tidak ada pengubahan jumlah kursi, perpindahan jadwal, reschedule, transfer tiket atau perubahan penumpang setelah booking terbentuk pada MVP. |

### 6.1 State machine booking

| Status | Arti |
|---|---|
| `CREATING` | Intent durable; hold/snapshot sedang diselesaikan |
| `PENDING_PAYMENT` | Hold lengkap dan total final; dapat menginisiasi payment sebelum deadline |
| `CONFIRMING` | Pembayaran terverifikasi, finalisasi kursi/recovery berlangsung |
| `CLOSING` | Expiry/pembatalan/kegagalan definitif sedang diselesaikan; payment baru diblokir |
| `CONFIRMED` | Payment sukses yang sah dan semua kursi final |
| `EXPIRED` | Deadline lewat, tidak ada kewajiban pembayaran yang diketahui, hold sudah dilepas |
| `CANCELLED` | Pembatalan aman atau payment gagal definitif; hold telah dilepas |
| `FAILED` | Pembuatan booking gagal definitif tanpa hold aktif |
| `PAYMENT_EXCEPTION` | Pembayaran telah sukses tetapi booking tidak dapat dipenuhi secara sah atau kondisi butuh penanganan terkontrol |

`CLOSING` menyimpan `close_reason` (EXPIRY, CUSTOMER_CANCEL, PAYMENT_FAILED, CREATE_FAILURE). `PAYMENT_EXCEPTION` menyimpan alasan dan referensi rekonsiliasi. Status tiket/penerbitan ditampilkan terpisah dari status booking. EXPIRED/CANCELLED bukan izin mengabaikan bukti pembayaran yang baru diketahui.

| Dari | Ke | Trigger / guard |
|---|---|---|
| CREATING | PENDING_PAYMENT | Semua hold berhasil; snapshot dan deadline committed |
| CREATING | FAILED | Hold ditolak definitif; dipastikan tidak ada ownership tersisa |
| CREATING | CLOSING | Perlu kompensasi hold yang mungkin/terbukti berhasil |
| PENDING_PAYMENT | CONFIRMING | Payment SUCCESS diverifikasi dan sesuai booking |
| PENDING_PAYMENT | CLOSING | Deadline lewat, cancel diminta, atau payment gagal definitif |
| CLOSING | CONFIRMING | Bukti payment sah ditemukan dan kursi masih dapat difinalisasi dengan guard waktu |
| CLOSING | EXPIRED | Alasan expiry, status provider aman, release lengkap |
| CLOSING | CANCELLED | Alasan customer cancel/payment failed, provider aman, release lengkap |
| CLOSING | FAILED | Alasan create failure dan kompensasi selesai |
| CONFIRMING | CONFIRMED | Semua kursi SOLD untuk booking yang sama dan payment sah |
| CONFIRMING | PAYMENT_EXCEPTION | Payment SUCCESS tetapi finalisasi tidak dapat dilakukan secara definitif |
| CLOSING | PAYMENT_EXCEPTION | Payment SUCCESS ditemukan dan kursi/jadwal tidak eligible lagi |
| EXPIRED / CANCELLED / FAILED | PAYMENT_EXCEPTION | Bukti pembayaran sah baru ditemukan untuk booking terkait |

Tidak ada transisi otomatis dari PAYMENT_EXCEPTION ke CONFIRMED atau REFUNDED pada MVP. Tidak ada transisi dari CONFIRMED kembali ke PENDING_PAYMENT. Anomali provider setelah konfirmasi dicatat sebagai kasus rekonsiliasi terpisah tanpa otomatis melepaskan kursi atau membatalkan tiket.

```mermaid
stateDiagram-v2
    [*] --> CREATING
    CREATING --> PENDING_PAYMENT
    CREATING --> FAILED
    CREATING --> CLOSING
    PENDING_PAYMENT --> CONFIRMING
    PENDING_PAYMENT --> CLOSING
    CLOSING --> CONFIRMING
    CLOSING --> EXPIRED
    CLOSING --> CANCELLED
    CLOSING --> FAILED
    CONFIRMING --> CONFIRMED
    CONFIRMING --> PAYMENT_EXCEPTION
    CLOSING --> PAYMENT_EXCEPTION
    EXPIRED --> PAYMENT_EXCEPTION
    CANCELLED --> PAYMENT_EXCEPTION
    FAILED --> PAYMENT_EXCEPTION
```

## 7. Reservasi kursi dan concurrency

Transport Service menjadi sumber kebenaran tunggal. Inventaris berisi pasangan jadwal dan kursi, bukan status kursi pada armada secara global.

| State kursi | Arti | Data ownership |
|---|---|---|
| `AVAILABLE` | Bisa di-hold jika jadwal eligible | Tidak ada owner aktif |
| `HELD` | Dicadangkan sementara; termasuk hold yang menunggu rekonsiliasi expiry | booking_id, reservation_id, expires_at |
| `SOLD` | Terjual secara final ke booking | booking_id, reservation_id / referensi finalisasi |

| Dari | Ke | Guard |
|---|---|---|
| AVAILABLE | HELD | Jadwal eligible; semua kursi tersedia; request sah dengan reservation ID unik |
| HELD | AVAILABLE | Release sah dari Booking, ownership cocok, payment fence aman atau kompensasi exception terkontrol sesuai BR-CLS-05 |
| HELD | SOLD | Booking dalam jalur konfirmasi, bukti payment sah, ownership cocok, seluruh kursi masih dipegang, sebelum keberangkatan |

```mermaid
stateDiagram-v2
    [*] --> AVAILABLE
    AVAILABLE --> HELD: Hold atomik
    HELD --> AVAILABLE: Release sah
    HELD --> SOLD: Finalisasi sah
```

BR-SEAT-01 — Hold beberapa kursi wajib all-or-nothing. Transport memulai transaksi InnoDB, lock jadwal dan baris kursi dalam urutan deterministik, memeriksa jumlah/ownership/state, menulis hold dengan satu reservation ID dan deadline, kemudian commit. Jika satu kursi tidak tersedia, rollback seluruh transaksi.

BR-SEAT-02 — Lock/conditional update dilakukan pada database, bukan array JavaScript atau cache process. Gunakan unique constraint (schedule_id, seat_id/label) dan pastikan jumlah baris yang berubah sesuai jumlah kursi. Transaksi lokal tidak menunggu panggilan HTTP ke service lain. Tangani deadlock dengan retry terbatas menggunakan operation ID yang sama.

BR-SEAT-03 — Reservation ID mengikat booking, jadwal dan daftar kursi. Retry hold dengan identitas dan payload sama mengembalikan hasil hold asli termasuk deadline, bukan membuat hold baru atau memperpanjang TTL. Release/finalize idempotent menyimpan bukti hasil agar replay lama tidak menyentuh ownership baru.

BR-SEAT-04 — `expires_at = hold_committed_at + HOLD_TTL_SECONDS` (waktu otoritatif Transport). Deadline membatasi kesempatan membayar, bukan izin release tanpa koordinasi. HELD expired tetap unavailable hingga Booking menutup payment attempt secara aman. Transport tidak boleh menghapus hold sendiri hanya karena timestamp lewat.

BR-SEAT-05 — Finalisasi dan release mengunci jadwal/seluruh kursi yang bersangkutan dan memeriksa reservation ID dan booking ID. Jika ownership tidak cocok, tolak tanpa mutasi. SOLD tidak boleh kembali AVAILABLE dalam MVP; refund/reschedule pascabayar di luar scope.

BR-SEAT-06 — Pembayaran yang memenuhi deadline tetapi notifikasi terlambat dapat difinalisasi hanya jika ownership seluruh kursi masih utuh, status provider terverifikasi dan jadwal belum berangkat. Jika kursi sudah dilepas, jangan memperoleh kembali secara otomatis sekalipun saat ini tersedia. Catat PAYMENT_EXCEPTION.

BR-SEAT-07 — Hold yatim (intent tidak selesai atau proses crash) harus dapat dipulihkan berdasarkan booking ID/reservation ID yang durable; Booking menyelesaikan intent atau mengirim kompensasi. Tidak ada sweep buta terhadap hold dengan payment tidak diketahui.

### 7.1 Contoh concurrency

| Kejadian | Hasil wajib |
|---|---|
| A dan B memesan 1A pada jadwal J001 secara bersamaan | Hanya satu mendapatkan hold |
| A memilih 1A dan 1B, tetapi 1B sudah HELD | Seluruh operasi A gagal; 1A tidak ikut tertahan |
| J001 dan J002 sama-sama mempunyai label 1A | Keduanya dapat dijual secara independen |
| Retry release booking A sesudah kursi di-hold B | Tidak mengubah kursi B |
| Response hold A hilang setelah commit | Query/retry berdasarkan reservation ID yang sama mengembalikan bukti operasi asli |

## 8. Payment dan public web service

Midtrans Sandbox merupakan satu-satunya integrasi eksternal pada MVP. Payment Service mengelola seluruh komunikasi server-to-server dan menyimpan referensi order provider. Tidak ada data kartu yang disimpan oleh sistem. Nama field, status provider, metode pembayaran yang memenuhi expiry dan mekanisme signature resmi diverifikasi ketika menyusun PRD-05/06 dan Phase 06; tabel state berikut merupakan status internal, bukan klaim lengkap tentang API Midtrans.

### 8.1 Aturan inisiasi dan validasi

| ID | Aturan |
|---|---|
| BR-PAY-01 | Hanya pemilik booking PENDING_PAYMENT dengan hold sah dan waktu sebelum deadline dapat menginisiasi pembayaran. Payment membaca nominal dan deadline dari Booking; tidak menerima nominal client sebagai otoritas. |
| BR-PAY-02 | Payment menyimpan intent/order ID provider unik sebelum request keluar. Satu booking hanya memiliki satu attempt pada MVP; retry teknis memakai order ID yang sama dan rekonsiliasi terlebih dahulu bila hasil tidak pasti. |
| BR-PAY-03 | Provider checkout expiry harus tidak melampaui deadline booking. Jika konfigurasi/metode provider tidak mendukung syarat ini, blokir pembuatan checkout untuk metode tersebut; jangan memperpanjang hold sepihak. |
| BR-PAY-04 | Webhook dan pemeriksaan status melalui kanal tepercaya diverifikasi menggunakan aturan resmi provider. Cocokkan order ID, jumlah, currency bila tersedia, status dan kondisi fraud yang relevan. Redirect browser dan callback client bukan bukti. |
| BR-PAY-05 | Webhook invalid ditolak; mismatch atau hasil ambigu dicatat tanpa mengonfirmasi booking. Raw event sensitif tidak dikirim ke pelanggan atau log biasa. |
| BR-PAY-06 | Notification replay/out-of-order tidak boleh menggandakan efek. Persist hasil verifikasi dan pekerjaan delivery ke Booking sebelum mengakui pemrosesan sukses. |
| BR-PAY-07 | Payment SUCCESS adalah fakta pembayaran terverifikasi, bukan hasil final pemenuhan tiket. Status booking dapat PAYMENT_EXCEPTION meski payment SUCCESS. |
| BR-PAY-08 | Payment attempt gagal definitif tidak dapat diulang dengan order baru untuk booking yang sama pada MVP. Pelanggan membuat booking baru setelah penutupan aman selesai. |

### 8.2 State machine payment internal

| Status | Arti |
|---|---|
| `INITIATING` | Intent lokal telah committed; pembuatan checkout sedang berlangsung |
| `PENDING` | Provider menunjukkan transaksi dapat dibayar/belum final |
| `UNKNOWN` | Hasil komunikasi ambigu; belum boleh dianggap gagal atau aman untuk release |
| `SUCCESS` | Bukti pembayaran sah dan cocok dengan order serta nominal |
| `FAILED` | Provider mengonfirmasi gagal terminal; tidak dapat dibayar lagi |
| `EXPIRED` | Provider mengonfirmasi expired terminal |
| `CANCELLED` | Provider mengonfirmasi cancel terminal, atau intent lokal ditutup sebelum request provider dipastikan pernah dikirim |

| Dari | Ke | Guard |
|---|---|---|
| INITIATING | PENDING / SUCCESS | Hasil provider tepercaya |
| INITIATING / PENDING | UNKNOWN | Timeout, hasil tidak pasti, atau data tidak cocok yang memerlukan investigasi |
| INITIATING / PENDING / UNKNOWN | FAILED / EXPIRED / CANCELLED | Bukti terminal provider yang valid atau bukti durable tidak pernah mengirim request |
| UNKNOWN | PENDING / SUCCESS | Rekonsiliasi berhasil menghasilkan fakta status yang sah |
| PENDING | SUCCESS | Pembayaran terverifikasi |

SUCCESS tidak diturunkan ke PENDING karena webhook lama. Terminal non-sukses tidak dibuka kembali oleh event lama. Jika bukti provider terkini yang sah ternyata bertentangan dengan terminal lokal, simpan riwayat koreksi, rekam SUCCESS jika pembayaran benar-benar terjadi, dan jalankan rekonsiliasi booking; jangan diam-diam menimpa status. Refund/chargeback setelah sukses dicatat sebagai anomali/kasus terpisah; tidak ada refund otomatis atau status refund palsu.

### 8.3 Waktu pembayaran

BR-PAY-09 — Pembayaran eligible apabila bukti waktu sukses provider yang tepercaya menunjukkan `paid_at <= expires_at` dan kondisi lain terpenuhi. Waktu kedatangan webhook bukan waktu pembayaran. Jika provider tidak menyediakan waktu sukses yang dapat dibuktikan, gunakan jalur rekonsiliasi konservatif, bukan timestamp dari client. Pembayaran aktual setelah deadline masuk pengecualian meski kursi belum dilepas. Tidak memulai finalisasi baru setelah keberangkatan; recovery tiket historis dari finalisasi yang sah sebelum keberangkatan mengikuti BR-TKT-01/05.

BR-PAY-10 — Payment harus mengembalikan hasil terverifikasi kepada Booking melalui operasi internal idempotent. Booking membaca ulang bukti payment ketika diperlukan; identitas caller dan referensi order/booking diperiksa. Tidak ada endpoint admin untuk menandai lunas.

## 9. Expiry, pembatalan dan rekonsiliasi

### 9.1 Payment fence dan penutupan booking

BR-CLS-01 — Booking adalah koordinator lifecycle. Expiry job atau permintaan cancel mengubah PENDING_PAYMENT menjadi CLOSING melalui conditional transition lokal. Setelah itu, booking tidak eligible untuk pembayaran baru. Payment Service juga wajib memiliki mekanisme penutupan yang durable per booking (payment fence), agar request inisiasi yang sedang berjalan tidak melewati pengecekan Booking lalu membuat checkout setelah release.

BR-CLS-02 — Inisiasi dan close di Payment diserialisasi berdasarkan booking ID menggunakan transaksi lokal dan intent durable. Close membentuk fence meski belum ada payment attempt. Inisiasi sesudah fence ditolak; jika inisiasi sudah menang race dan committed, close harus merekonsiliasi attempt tersebut. Tidak menahan lock DB ketika memanggil HTTP provider. Request provider yang mungkin telah dikirim tetap dianggap ambigu sampai terbukti aman. Worker tidak boleh mengirim request checkout baru setelah fence; panggilan yang telah diklaim/in-flight tetap harus dituntaskan atau direkonsiliasi.

BR-CLS-03 — Payment hanya memberikan hasil penutupan `SAFE_TO_RELEASE` setelah fence committed dan dipastikan tidak ada request provider in-flight/ambigu atau checkout yang masih dapat menerima pembayaran. Untuk attempt yang ada, perlukan bukti terminal non-sukses dari provider. Hasil sementara `PENDING_RECONCILIATION` tidak mengizinkan release; `PAYMENT_SUCCESS` mengarahkan ke verifikasi waktu dan finalisasi/exception. Kontrak rinci ada di PRD-05.

BR-CLS-04 — Booking menyimpan hasil close secara durable dan meminta release semua kursi menggunakan booking ID/reservation ID. Setelah Transport mengonfirmasi release atau bukti replay release sah, Booking menyelesaikan EXPIRED/CANCELLED/FAILED sesuai reason. Transport tidak menerima release langsung dari Payment maupun client. Bukti close historis hanya berlaku untuk reservasi dan payment fence yang sesuai.

BR-CLS-05 — Jika callback sukses datang bersamaan dengan expiry/cancel, Booking memproses fakta payment dengan conditional transition dan recovery. Finalisasi vs release di Transport diserialisasi melalui lock ownership yang sama. Bila release telah terjadi, finalisasi tidak boleh mengambil kembali kursi; catat exception. Jika payment sukses terlambat tetapi hold masih ada, tutup secara terkontrol sebagai exception dan release hanya setelah dipastikan tidak ada pemenuhan tiket, tidak ada finalize in-flight, dan ownership masih sesuai. Tidak boleh ada kursi SOLD tanpa penyelesaian booking atau kasus investigasi durable.

```mermaid
flowchart TD
    A[Deadline lewat atau pelanggan minta cancel] --> B[Booking: CLOSING]
    B --> C[Payment: pasang fence dan rekonsiliasi]
    C --> D{Hasil penutupan}
    D -->|Belum pasti| E[Tahan kursi; retry recovery]
    E --> C
    D -->|Aman dilepas| F[Transport: release sesuai ownership]
    F --> G[Booking: EXPIRED atau CANCELLED]
    D -->|Payment sukses| H{Tepat waktu, ownership utuh dan belum berangkat?}
    H -->|Ya| I[Booking: CONFIRMING]
    I --> J[Transport: finalisasi]
    J --> K{Finalisasi berhasil?}
    K -->|Ya| L[Booking: CONFIRMED]
    K -->|Gagal definitif| M[PAYMENT_EXCEPTION]
    K -->|Belum pasti| I
    H -->|Tidak| M
```

### 9.2 Kebijakan pembatalan

| Kondisi | Kebijakan MVP |
|---|---|
| Booking masih PENDING_PAYMENT, payment belum pernah diinisiasi | Pelanggan pemilik boleh cancel; fence tetap wajib sebelum release |
| Checkout sudah dibuat dan provider PENDING | Boleh meminta cancel; Payment menutup checkout jika didukung, lalu memverifikasi status terminal. Jika belum aman, CLOSING |
| Payment UNKNOWN | Tidak ada release sampai hasil rekonsiliasi aman |
| Payment SUCCESS | Tidak dapat dibatalkan oleh pelanggan melalui jalur cancel; penuhi booking jika eligible, jika tidak catat exception |
| Booking CONFIRMED atau tiket terbit | Tidak ada refund/reschedule/pembatalan pascabayar otomatis |
| Booking EXPIRED/CANCELLED | Request cancel replay tidak memutasi ulang atau membuat order baru |

BR-CLS-06 — Admin tidak memiliki akses untuk memaksa release hold atau menandai payment sukses. Tindakan pemulihan hanya melalui kontrak bisnis yang memeriksa state dan bukti. Refund production, reschedule dan pembatalan perjalanan berbayar di luar scope. Kasus dana berhasil dibayar tanpa tiket tetap wajib dicatat, tidak boleh disembunyikan.

### 9.3 Rekonsiliasi pembayaran dan recovery

| Kode kasus usulan | Kondisi | Respons sistem |
|---|---|---|
| `PAYMENT_STATUS_UNKNOWN` | Provider timeout/hasil ambigu | Payment UNKNOWN; retry pemeriksaan status; hold tetap unavailable jika sudah CLOSING |
| `PAYMENT_MISMATCH` | Order, nominal atau fakta provider tidak cocok | Jangan konfirmasi; simpan kasus dan bukti minimum; investigasi |
| `LATE_PAYMENT` | Paid_at terbukti melewati deadline | Catat payment SUCCESS jika benar dibayar, booking PAYMENT_EXCEPTION; tanpa tiket |
| `PAYMENT_TIME_UNVERIFIED` | Payment sukses tetapi waktu sukses belum dapat dibuktikan | Rekonsiliasi waktu; jangan konfirmasi atau issue; exception jika tidak dapat dibuktikan secara definitif |
| `SEAT_OWNERSHIP_LOST` | Bukti bayar sah tetapi hold hilang/beralih | Jangan ambil kursi lain; booking PAYMENT_EXCEPTION |
| `TRIP_DEPARTED` | Finalisasi baru tidak dapat dilakukan sebelum berangkat | PAYMENT_EXCEPTION bila telah dibayar; tanpa penerbitan baru dari booking tak terkonfirmasi |
| `FINALIZATION_UNCERTAIN` | Timeout Transport saat finalize | CONFIRMING; query/retry operasi sama; jangan release atau issue sebelum hasil diketahui |
| `POST_CONFIRMATION_ANOMALY` | Bukti refund/chargeback atau anomali provider pascakonfirmasi | Pertahankan histori dan ownership; catat kasus untuk penanganan di luar alur MVP |

BR-REC-01 — Payment menyimpan fakta provider dan kasus pembayaran; Booking menyimpan state pemenuhan dan referensi kasus terkait. Admin dapat melihat kasus, alasan, waktu, nominal serta referensi booking melalui API read-only. Penyelesaian finansial aktual di luar MVP; jangan mengklaim refund telah dilakukan. Koreksi status hanya berdasarkan bukti provider tepercaya. Catatan kasus tidak menggantikan state machine.

BR-REC-02 — Recovery bersifat durable menggunakan work item/operation record dalam database pemilik. Usulan: polling lokal dengan lease/claim atomik, retry bounded dengan backoff, dan penandaan butuh investigasi jika gagal berulang. Tidak ada Redis, broker atau service tambahan. Pekerjaan yang gagal tidak boleh hilang; dapat diperiksa/replay melalui mekanisme internal yang diaudit. PRD-03/04 merinci skema, lease, retry dan event delivery.

BR-REC-03 — Deadline lokal tidak bergantung pada scheduler untuk menolak mutasi baru. Recovery memindai intent CREATING, booking CLOSING/CONFIRMING, payment INITIATING/UNKNOWN, delivery payment yang belum selesai, hold yatim dan penerbitan tiket tertunda. Setiap operasi idempotent berdasarkan ID yang durable. Restart proses tidak menghapus kebutuhan recovery.

BR-REC-04 — Untuk demo akademik, gunakan payment sandbox/test double yang terisolasi. Tidak boleh menyamakan simulasi webhook dengan pembayaran nyata. Jika provider belum dapat diakses atau expiry tidak dapat dipastikan, laporkan blocker; jangan menghilangkan fence atau signature validation agar demo terlihat sukses.

## 10. Konfirmasi booking dan penerbitan e-ticket

BR-TKT-01 — Booking hanya CONFIRMED apabila Payment SUCCESS sah, waktu pembayaran memenuhi deadline, total dan referensi sesuai, semua kursi SOLD untuk booking yang sama, dan finalisasi Transport berhasil sebelum waktu berangkat. Response timeout bukan bukti finalisasi gagal; query operation record terlebih dahulu. Jika finalisasi berhasil sebelum berangkat tetapi Booking baru pulih sesudahnya, histori konfirmasi tetap boleh diselesaikan berdasarkan waktu finalisasi yang terbukti. Jangan memulai finalisasi baru sesudah keberangkatan.

BR-TKT-02 — Booking menyimpan pekerjaan penerbitan tiket secara atomik dengan perubahan CONFIRMED. Ticket hanya menerima perintah internal yang sah dan memverifikasi booking CONFIRMED serta snapshot penumpang/kursi. Satu penumpang/kursi menghasilkan tepat satu tiket. Pembentukan semua tiket booking dilakukan dalam satu transaksi lokal Ticket; unique constraint pada booking item mencegah duplikasi.

BR-TKT-03 — Nomor tiket dan QR identifier unik dan tidak mudah ditebak. QR tidak berisi JWT, password, data payment, NIK atau profil lengkap. Ticket Service dapat menyimpan representasi aman dari kode untuk pencarian/validasi; detail format di PRD-04/05/06. QR bukan bukti hak akses pengguna/operator.

BR-TKT-04 — Tiket menyimpan snapshot nama penumpang, jadwal, rute/titik, label kursi dan referensi owner/booking. Perubahan profil atau master transport tidak mengubah tiket historis. Pelanggan membaca tiket melalui ownership check.

BR-TKT-05 — Timeout/gagal penerbitan tidak membatalkan booking CONFIRMED. Booking menyimpan status delivery/penerbitan yang terpisah: `NOT_REQUESTED`, `PENDING`, `ISSUED`, `RETRY_REQUIRED`. NOT_REQUESTED berlaku sebelum konfirmasi; PENDING dan RETRY_REQUIRED tidak berarti tiket tersedia. ISSUED hanya setelah bukti Ticket bahwa seluruh tiket telah ada. Retry menggunakan identity yang sama. Penerbitan recovery setelah keberangkatan untuk booking yang sah dikonfirmasi sebelumnya adalah pencatatan historis; tidak memberi hak check-in di luar jendela waktu.

| Status tiket | Makna |
|---|---|
| `ISSUED` | Tiket telah terbit; eligibility check-in ditentukan lagi oleh jadwal, waktu, dan otorisasi |
| `USED` | Check-in telah tercatat satu kali |

```mermaid
stateDiagram-v2
    [*] --> ISSUED: Booking sah terkonfirmasi
    ISSUED --> USED: Check-in atomik
```

Tiket ISSUED yang tidak digunakan hingga keberangkatan tetap ISSUED secara historis; API memberikan eligibility `CHECKIN_CLOSED`, bukan otomatis USED. Status void/refund tidak diperkenalkan pada MVP. Format e-ticket berupa JSON dengan QR identifier; PDF dan email/WhatsApp di luar kebutuhan wajib.

## 11. Validasi tiket, check-in dan manifest

| ID | Aturan |
|---|---|
| BR-CHK-01 | Hanya OPERATOR aktif yang ditugaskan pada jadwal terkait dapat memeriksa dan melakukan check-in. Ticket Validation berkoordinasi melalui Ticket dan Transport, tidak mengakses database secara langsung. |
| BR-CHK-02 | Validate bersifat read-only; check-in adalah operasi mutasi terpisah. Pemeriksaan sukses tidak menjamin request check-in berikutnya sukses. |
| BR-CHK-03 | Jendela check-in usulan: `departure_at - 60 menit <= now < departure_at`; jadwal harus PUBLISHED dan tidak cancelled. Gunakan waktu server; tidak ada override manual pada MVP. |
| BR-CHK-04 | Ticket harus ISSUED, sesuai jadwal, booking sah, dan operator authorized. Kegagalan membaca fakta yang diperlukan harus fail closed; validasi tidak boleh sukses karena upstream timeout. |
| BR-CHK-05 | Ticket melakukan conditional update ISSUED → USED dan mencatat check-in (ID tiket, operator, jadwal, waktu, operation ID) dalam transaksi lokal yang sama. Maksimal satu check-in per tiket. |
| BR-CHK-06 | Check-in retry dengan operation ID yang sama dan payload/operator sama mengembalikan hasil asli; request berbeda terhadap tiket USED tidak membuat mutasi baru. |
| BR-CHK-07 | Manifest hanya memuat nama penumpang, kursi, nomor tiket/status yang diperlukan; OPERATOR tidak membaca payment/kontak pribadi yang tidak relevan. |

Otorisasi penugasan dan status akun harus diperiksa sedekat mungkin dengan tindakan; PRD-03/06 merinci batas kesegaran bukti internal. Pada race pencabutan penugasan dengan check-in yang telah diotorisasi, operasi yang sudah diterima dapat selesai dengan bukti audit, tetapi request baru harus ditolak. Jangan memperlakukan claim JWT sebagai bukti penugasan jadwal permanen.

## 12. Aggregation, histori dan metrik admin

BR-AGG-01 — Aggregation hanya membaca data dari service pemilik. Sebelum fan-out detail booking pelanggan, validasi identitas dan ownership. Data historis menggunakan snapshot booking/tiket, bukan harga dan rute master terkini. Jadwal operasional terbaru, jika diperlukan, dibedakan dari snapshot.

BR-AGG-02 — Riwayat pelanggan mencakup booking miliknya, termasuk cancelled, expired, failed dan exception yang relevan; gunakan pagination/filter. CREATING dapat ditampilkan sebagai proses sedang berjalan, tanpa mengklaim kursi telah dipesan. Admin melihat daftar transaksi/pengecualian tanpa mutasi.

BR-AGG-03 — Data tidak tersedia tidak sama dengan nol, unpaid atau tiket belum ada. Untuk sumber kritis, kembalikan error; untuk partial yang secara eksplisit diizinkan kontrak, sertakan indikator source unavailable. PRD-05 menetapkan format. Tidak ada snapshot atomik global antar-DB; metrik memiliki timestamp pengambilan dan sifat eventually consistent.

| Metrik | Definisi usulan | Sumber |
|---|---|---|
| Total booking dibuat | Jumlah booking berdasarkan created_at dalam periode, tidak menghitung replay sebagai booking baru; status breakdown terpisah | Booking |
| Booking terkonfirmasi | Jumlah booking dengan confirmed_at dalam periode | Booking |
| Jadwal keberangkatan | Jumlah jadwal berdasarkan departure_at dalam periode; cancelled dilaporkan terpisah | Transport |
| Kursi terjual | Jumlah kursi SOLD pada jadwal dengan departure_at dalam periode | Transport |
| Pembayaran terverifikasi (gross) | Jumlah nilai transaksi SUCCESS unik berdasarkan paid_at dalam periode, termasuk dana yang masuk exception; bukan net revenue | Payment |
| Tiket diterbitkan | Jumlah tiket unik berdasarkan issued_at dalam periode | Ticket |
| Check-in | Jumlah penggunaan tiket berdasarkan used_at dalam periode | Ticket |
| Kasus pembayaran | Jumlah kasus baru menurut detected_at dalam periode; jumlah kasus belum ditangani sebagai indikator terpisah pada waktu query | Payment dan referensi Booking |

BR-AGG-04 — Periode dashboard menggunakan rentang setengah terbuka `[start, end)` dalam WIB yang dikonversi ke UTC. Metrik berdasarkan departure_at dan paid_at bukan cohort yang sama; tidak boleh menganggap semua angka berkorelasi satu-ke-satu pada periode tertentu. Bila paid_at tidak diketahui, jangan memasukkan pembayaran ke periode sewenang-wenang; laporkan sebagai fakta sukses tanpa timestamp terverifikasi/kasus rekonsiliasi.

## 13. Konsistensi lintas service dan otoritas mutasi

| Operasi | Inisiator / koordinator | Mutator state otoritatif | Guard utama |
|---|---|---|---|
| Create account | Auth | User | Registrasi CUSTOMER, email unik |
| Publish/cancel jadwal | ADMIN | Transport | Lifecycle, overlap, inventory, ownership |
| Create booking | CUSTOMER / Booking | Booking | Ownership dan idempotency |
| Hold/release/finalize | Booking | Transport | Reservation ownership, transaksi lokal, bukti kondisi bisnis |
| Init/close checkout | CUSTOMER atau Booking sesuai operasi | Payment | Booking eligibility, fence, order ID, provider |
| Confirm payment | Provider / Payment | Payment | Verifikasi server, amount, referensi, dedupe |
| Confirm booking | Booking | Booking | Payment sukses sah dan hasil finalize Transport |
| Issue ticket | Booking | Ticket | Booking CONFIRMED, item unik |
| Check-in | OPERATOR / Ticket Validation | Ticket | Penugasan, waktu, atomic update |
| Detail/dashboard | Aggregation | Tidak ada mutasi | RBAC, ownership, sumber sah |

### 13.1 Urutan happy path

```mermaid
sequenceDiagram
    participant C as Customer
    participant G as Gateway
    participant B as Booking
    participant R as Transport
    participant P as Payment
    participant M as Midtrans Sandbox
    participant T as Ticket
    C->>G: Create booking + idempotency key
    G->>B: Validated request
    B->>B: Persist intent CREATING
    B->>R: Hold seats (booking/reservation ID)
    R->>R: Atomic hold + price snapshot
    R-->>B: Hold result + deadline
    B->>B: Persist snapshot / PENDING_PAYMENT
    B-->>G: Booking ID + total + deadline
    G-->>C: Booking response
    C->>G: Init payment
    G->>P: Create checkout
    P->>B: Verify booking eligibility and amount
    B-->>P: Trusted booking data
    P->>P: Durable intent / fence check
    P->>M: Create provider order
    M-->>P: Checkout token or URL
    P-->>G: Checkout data
    G-->>C: Checkout data
    C->>M: Sandbox payment
    M->>G: Webhook
    G->>P: Provider notification
    P->>M: Verify provider status
    M-->>P: Trusted payment facts
    P->>P: Commit SUCCESS + delivery work
    P->>B: Deliver verified result
    B->>B: CONFIRMING
    B->>R: Finalize owned seats
    R->>R: Atomic HELD to SOLD
    R-->>B: Finalization evidence
    B->>B: CONFIRMED + issuance work
    B->>T: Issue tickets idempotently
    T->>T: Persist tickets in local transaction
    T-->>B: Ticket IDs / issuance evidence
    B->>B: Mark issuance ISSUED
```

Diagram menampilkan urutan bisnis logis, bukan kontrak URL final. Auth/User telah memverifikasi pelanggan pada akses protected; detail token, database dan error flow pada PRD-03/06/07.

### 13.2 Failure matrix

| Kegagalan | Fakta yang harus dipertahankan | Recovery |
|---|---|---|
| Booking crash sebelum request hold | Intent durable ada; belum pasti hold | Query/retry operation ID; jangan membuat intent baru |
| Transport commit hold tetapi response hilang | Kursi mungkin HELD | Query/retry hold yang sama; pulihkan snapshot atau kompensasi |
| Booking gagal menyimpan PENDING_PAYMENT | Payment tidak eligible | Recovery commit snapshot jika sah atau close dan release |
| Provider timeout saat create checkout | Transaksi mungkin ada | UNKNOWN; rekonsiliasi order ID, jangan buat order baru |
| Payment commit SUCCESS tetapi callback internal gagal | Payment tetap SUCCESS | Retry delivery durable; Booking dedupe |
| Expiry/cancel bersamaan dengan init payment | Payment mungkin masih dapat dibayar | Fence dan rekonsiliasi sebelum release |
| Expiry bersamaan webhook sukses | Fakta payment bisa sah | Conditional transition dan lock ownership; finalize atau exception |
| Transport commit SOLD, response hilang | Kursi mungkin SOLD | Query/retry finalize; tidak release spekulatif |
| Booking commit CONFIRMED lalu crash | Hak tiket sudah sah | Work item issuance durable; retry Ticket |
| Ticket commit lalu response hilang | Tiket mungkin terbit | Query/retry issue; unique constraint mencegah duplikasi |
| Check-in commit lalu response hilang | Tiket mungkin USED | Replay operation ID; tidak mencatat penggunaan kedua |
| MySQL/upstream tidak tersedia | State belum diketahui | Fail closed untuk mutasi, retry sesuai kebijakan, error eksplisit |

BR-CONS-01 — Hindari distributed lock berbasis memori, distributed SQL transaction dan transaksi DB lokal yang tetap terbuka saat network call. Gunakan transaksi lokal, unique constraint, conditional update, idempotency, durable operation record, kompensasi dan rekonsiliasi.

BR-CONS-02 — Request ID/correlation ID digunakan untuk tracing; idempotency key digunakan untuk deduplikasi operasi dan bukan pengganti autentikasi. Scope key mencakup aktor/service, operasi dan resource. Simpan fingerprint payload yang relevan. Retensi key untuk operasi bisnis kritis tidak boleh lebih pendek dari jendela retry dan histori yang diperlukan; finalisasi di PRD-04/05.

BR-CONS-03 — State yang ambiguous tidak boleh dipaksa ke state terminal demi menyederhanakan demo. Pekerjaan yang butuh investigasi dapat tetap CLOSING/CONFIRMING/UNKNOWN dengan alasan dan timestamp; tidak menjanjikan recovery otomatis selalu sukses. Sistem mengutamakan keselamatan ownership dan pembayaran dibanding ketersediaan sementara.

## 14. Contoh studi kasus pengujian bisnis

### 14.1 Pemesanan sukses

- Jadwal fiktif J001 Surabaya–Jakarta, harga Rp350.000/kursi, keberangkatan pukul 17.00 WIB.
- Pelanggan A memilih kursi 1A dan 1B pukul 10.00 WIB. Hold berhasil pada 10.00; deadline 10.15 WIB; total Rp700.000.
- Payment terverifikasi pukul 10.08 WIB. Booking mengonfirmasi kedua kursi; Transport mengubah HELD menjadi SOLD secara atomik.
- Booking CONFIRMED, Ticket menerbitkan tepat dua tiket. Petugas yang ditugaskan melakukan check-in pada jendela 16.00–sebelum 17.00 WIB.

### 14.2 Booking tidak dibayar

- Pelanggan B memperoleh hold kursi 2A pukul 10.00. Deadline 10.15.
- Pada 10.15, booking tidak boleh memulai pembayaran baru. Booking memasuki CLOSING melalui recovery.
- Payment fence memastikan tidak ada transaksi yang dapat dibayar; Transport release sesuai reservation ID. Booking EXPIRED dan 2A tersedia kembali.
- Jika provider belum memastikan status terminal, 2A tetap unavailable sementara. Deadline tidak dianggap otomatis sebagai release timestamp.

### 14.3 Pembayaran terlambat dan kursi telah dilepas

- Payment sebelumnya dianggap terminal aman berdasarkan bukti yang tersedia; hold dilepas dan booking EXPIRED.
- Bukti baru yang sah menunjukkan pembayaran benar-benar berhasil, tetapi kursi telah dimiliki booking lain.
- Payment mencatat SUCCESS dan koreksi/exception; Booking PAYMENT_EXCEPTION. Kursi booking lain tidak disentuh dan tiket tidak terbit. Admin membaca kasus untuk penyelesaian finansial di luar MVP.

## 15. Acceptance criteria dan traceability

Semua skenario berikut merupakan test design, belum dieksekusi. Fase implementasi wajib membuktikan hasil melalui test terisolasi dan bukti sandbox jika relevan. ID PRD-01 dipertahankan; skenario tambahan memperinci guard, bukan mengganti requirement sebelumnya.

| Test ID | Skenario | Expected outcome | Referensi |
|---|---|---|---|
| BR-TEST-01 | Register dengan role ADMIN dan email duplikat | Tidak ada privilege escalation; email unik | FR-AUTH-01,05; E2E-01 |
| BR-TEST-02 | Admin membuat dua jadwal overlap secara paralel | Maksimal satu jadwal overlap berhasil; tidak ada jadwal bentrok | FR-TRN-05; BR-TRN-07/08 |
| BR-TEST-03 | Publikasi draft lengkap vs inventaris tidak lengkap | Hanya jadwal valid published | FR-TRN-06/07; E2E-02 |
| BR-TEST-04 | Update harga/layout setelah publikasi | Ditolak; snapshot tetap | FR-TRN-08; BR-TRN-11 |
| BR-TEST-05 | Cancel jadwal berbarengan dengan hold | Tidak ada hold sukses pada cancelled schedule; state konsisten | FR-TRN-08/10 |
| BR-TEST-06 | Search guest dan booking guest | Search berhasil; booking tanpa auth ditolak | FR-SRC-01; BR-DEC-01 |
| BR-TEST-07 | Booking 0/5 kursi, duplicate seat atau jumlah penumpang salah | Ditolak tanpa hold | FR-BKG-01 |
| BR-TEST-08 | Dua request bersamaan untuk kursi sama | Maksimal satu ownership berhasil | E2E-03 |
| BR-TEST-09 | Booking multi-kursi salah satu konflik | Tidak ada hold parsial | E2E-04 |
| BR-TEST-10 | Client mengirim nominal lebih murah | Tidak mengubah total tepercaya; mismatch expected price ditolak | FR-BKG-02 |
| BR-TEST-11 | Retry create dengan key sama dan payload berbeda | Konflik; tidak ada booking/hold kedua | FR-BKG-06 |
| BR-TEST-12 | Hold commit, response hilang, Booking restart | Recovery operasi sama; tidak ada orphan permanen | E2E-17 |
| BR-TEST-13 | Booking dua kursi dibayar tepat waktu | Dua SOLD, satu CONFIRMED, dua tiket unik | E2E-05 |
| BR-TEST-14 | Provider create timeout kemudian retry | Order ID sama; tidak ada dua checkout | FR-PAY-03 |
| BR-TEST-15 | Webhook palsu, nominal/order mismatch | Tidak ada konfirmasi atau tiket | E2E-09 |
| BR-TEST-16 | Webhook sukses replay dan event pending lama | Payment tetap sukses; tidak ada tiket duplikat | E2E-06 |
| BR-TEST-17 | Deadline lewat tanpa payment | Fence aman, release tepat, EXPIRED | E2E-07 |
| BR-TEST-18 | Deadline lewat saat provider UNKNOWN | CLOSING; kursi belum dilepas | FR-BKG-07; BR-CLS-03 |
| BR-TEST-19 | Init checkout bersamaan dengan close fence | Tidak ada checkout baru yang lolos sesudah safe release | BR-CLS-01/02 |
| BR-TEST-20 | Pembayaran tepat waktu, webhook terlambat, hold utuh | Dapat finalisasi sebelum berangkat | BR-SEAT-06; BR-PAY-09 |
| BR-TEST-21 | Pembayaran aktual setelah deadline | SUCCESS jika terverifikasi, PAYMENT_EXCEPTION, tanpa tiket | E2E-08 |
| BR-TEST-22 | Bukti payment setelah kursi telah dialokasikan ulang | Exception; ownership baru tidak terganggu | E2E-08 |
| BR-TEST-23 | Finalize SOLD commit tetapi response hilang | Query/retry hasil asli; tidak release SOLD | BR-CONS-03 |
| BR-TEST-24 | Ticket gagal lalu pulih | Booking tetap CONFIRMED; tepat satu tiket per item | E2E-13 |
| BR-TEST-25 | User B meminta detail, payment atau tiket A | Ditolak tanpa bocor data | E2E-10 |
| BR-TEST-26 | Operator di luar penugasan atau jendela check-in | Ditolak tanpa perubahan tiket | E2E-12; BR-CHK-03 |
| BR-TEST-27 | Validate, check-in paralel, replay operasi | Validate read-only; satu mutasi USED; replay hasil asli | E2E-11 |
| BR-TEST-28 | Aggregation Payment timeout | Error/partial eksplisit; bukan unpaid/0 | E2E-14 |
| BR-TEST-29 | Dashboard lintas batas tengah malam WIB | Periode benar, gross dan seats sesuai definisi, tidak double count | E2E-15 |
| BR-TEST-30 | Panggilan internal tanpa service identity | Ditolak | E2E-16 |
| BR-TEST-31 | Jadwal mencapai cutoff sebelum scheduler berjalan | Tidak menerima hold baru | BR-TRN-13 |
| BR-TEST-32 | Cancel booking CONFIRMED atau update status lunas oleh admin | Ditolak | BR-CLS-06; BR-PAY-10 |

## 16. Handoff ke PRD berikutnya

| Dokumen | Detail yang wajib diturunkan dari PRD-02 |
|---|---|
| PRD-03 System Architecture | Service dependency, stateless/persistence/aggregation beserta keamanan, orchestration Booking, payment fence, durable recovery, failure handling |
| PRD-04 Database Architecture | Tabel dan enum lokal, unique constraint, indeks, lock order, snapshot, reservation operation record, payment fence, issuance/check-in, work item, migration |
| PRD-05 API Contract | Public/internal endpoints, operation ID, idempotency, error codes, request/response schema, close outcome, provider webhook dan mapping status |
| PRD-06 Security Architecture | Role enforcement, ownership, account status, JWT TTL/revocation, internal auth, provider signature, secrets dan PII |
| PRD-07 Business Process Flow | Diagram semua proses utama, happy path dan failure path, database serta security boundary |
| PRD-08 Development Roadmap | Dependensi fase, integration test, demo akademik, target performa dan approval gate |

**Checkpoint:** PRD-02 READY_FOR_REVIEW. Dokumen berikutnya adalah `03-system-architecture.md`. Tidak ada izin coding, migrasi database, perubahan file PRD terdahulu atau integrasi Midtrans nyata pada tahap ini.
