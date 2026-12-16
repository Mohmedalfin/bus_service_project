# PRD 01 — Product Requirements

## Travel & Bus Booking Microservices

| Metadata | Keterangan |
|---|---|
| Document ID | PRD-01 |
| Versi | 1.0-draft |
| Status | READY_FOR_REVIEW |
| Scope | Backend REST API, single operator, perjalanan terjadwal |
| Referensi | `../../AGENTS.md`, `../../README.md`, `00-project-overview.md` |
| Dokumen berikutnya | `02-business-rules.md` |

> Dokumen ini mendefinisikan perilaku produk yang harus dapat diuji. Seluruh requirement adalah target desain, bukan bukti fitur sudah tersedia. Tidak ada izin untuk coding, perubahan schema, atau transaksi pembayaran nyata. Keputusan usulan di bagian 16 harus dikonfirmasi sebelum implementasi terkait.

## 1. Objective dan prinsip produk

Menyediakan backend pemesanan tiket bus dan travel antarkota yang memungkinkan pelanggan mencari perjalanan terjadwal, memilih kursi, membuat booking, membayar melalui Midtrans Sandbox, menerima e-ticket, serta melakukan check-in melalui petugas. Admin mengelola seluruh data operasional dan memantau transaksi.

- Rute, armada, jadwal, kapasitas, dan harga ditentukan admin; pelanggan tidak membuat permintaan rute.
- Inventaris kursi dikelola per jadwal, bukan per rute atau armada secara global.
- Harga server, ownership, pembayaran terverifikasi dan finalisasi kursi merupakan syarat transaksi yang sah.
- Arsitektur mempertahankan 8 microservices internal, 1 gateway, 5 database logis MySQL, dan 1 external public service.
- Prioritaskan alur yang dapat didemonstrasikan melalui Postman dan test otomatis, tanpa frontend atau infrastruktur tambahan.

## 2. Scope dan prioritas

`MUST` berarti wajib untuk MVP akademik; `SHOULD` berarti disarankan apabila tidak mengganggu MVP dan disetujui; `OUT` tidak dikerjakan pada baseline. Prioritas tidak mengizinkan agent melewati kontrol keamanan atau konsistensi.

| Modul | Prioritas | Pemilik utama | Deliverable |
|---|---|---|---|
| MOD-01 Akun dan akses | MUST | Auth, User | Registrasi, login, profil, role enforcement |
| MOD-02 Transportasi | MUST | Transport | Armada, rute, jadwal, harga, publikasi, inventaris |
| MOD-03 Pencarian | MUST | Aggregation, Transport | Hasil pencarian dan detail jadwal/kursi |
| MOD-04 Booking | MUST | Booking, Transport | Data penumpang, hold, harga snapshot, expiry |
| MOD-05 Pembayaran | MUST | Payment, Booking | Midtrans Sandbox, verifikasi, recovery |
| MOD-06 E-ticket | MUST | Ticket | Tiket per penumpang/kursi, kode unik, akses tiket |
| MOD-07 Check-in | MUST | Ticket Validation, Ticket | Validasi dan pencatatan penggunaan atomik |
| MOD-08 Informasi | MUST | Aggregation | Detail, riwayat, dashboard operasional |
| MOD-09 Infrastruktur | MUST | Gateway, semua service | Routing, security, health, logging, test |
| Ekspor laporan, PDF tiket dekoratif | SHOULD | Domain terkait | Opsional; bukan syarat lulus MVP |
| Frontend, tracking GPS, marketplace, tarif dinamis | OUT | — | Tidak dibuat |
| Pembayaran production, refund otomatis production | OUT | — | Tidak dibuat; pengecualian pembayaran tetap wajib ditangani |

## 3. Aktor dan permission matrix

### 3.1 Aktor

- `CUSTOMER`: pelanggan; hanya mengakses booking, profil, pembayaran dan tiket miliknya.
- `ADMIN`: mengelola katalog transportasi, akun petugas, dan pemantauan transaksi; tidak berwenang menandai transaksi lunas tanpa verifikasi provider.
- `OPERATOR`: petugas keberangkatan; memeriksa tiket dan melakukan check-in pada jadwal yang ditugaskan (usulan batas akses untuk MVP).
- Guest: bukan role yang tersimpan; akses anonim hanya pada fitur publik yang ditentukan.
- Midtrans Sandbox: sistem eksternal, bukan role pengguna. Webhook memiliki autentikasi/validasi khusus.
- Internal service identity: bukan role pengguna; hak panggilan dibatasi per kontrak internal.

Nama role di atas adalah usulan identifier konsisten; PRD-02 dan PRD-06 akan mengunci kebijakan dan implementasinya.

### 3.2 Matriks akses produk

| Operasi | Guest | CUSTOMER | ADMIN | OPERATOR |
|---|---|---|---|---|
| Register pelanggan | Ya | — | — | — |
| Login akun aktif | Ya | Ya | Ya | Ya |
| Lihat/ubah profil sendiri | — | Ya | Ya | Ya |
| Cari jadwal terpublikasi, lihat kursi publik | Ya* | Ya | Ya | Ya |
| Kelola rute, armada, jadwal, harga, publikasi | — | — | Ya | — |
| Kelola akun petugas dan penugasan jadwal | — | — | Ya | — |
| Buat booking dan inisiasi pembayaran | — | Ya (sendiri) | — | — |
| Batalkan booking yang memenuhi aturan | — | Ya (sendiri)* | — | — |
| Lihat detail/riwayat booking dan pembayaran sendiri | — | Ya | — | — |
| Lihat data operasional booking/pembayaran | — | — | Ya (read-only) | — |
| Lihat e-ticket sendiri | — | Ya | — | — |
| Lihat manifest minimum jadwal yang ditugaskan | — | — | Ya | Ya* |
| Validasi tiket dan check-in | — | — | — | Ya* |
| Dashboard administrasi dan pengecualian | — | — | Ya | — |
| Ubah status pembayaran secara langsung | — | — | — | — |
| Akses endpoint internal dengan token pengguna saja | — | — | — | — |

`*` usulan untuk dikonfirmasi pada PRD-02/06. `—` berarti tidak diizinkan atau tidak berlaku. Admin tidak otomatis mewarisi izin operator. Registrasi publik tidak dapat memilih role selain CUSTOMER. Pemilik resource wajib melakukan authorization meski gateway sudah memeriksa token. Data sensitif seperti password hash, secret pembayaran, dan seluruh token tidak dikembalikan ke client.

## 4. MOD-01 — Account, authentication dan authorization

**Service:** Auth (`3001`), User (`3002`). Auth tidak memiliki database sendiri; akun dan hash kredensial dimiliki User di `user_db`. Gateway menjadi pintu masuk publik.

| ID | Requirement (MUST) | Acceptance criteria |
|---|---|---|
| FR-AUTH-01 | Registrasi menggunakan nama, email dan password; kontak telepon sesuai kebutuhan booking | Input valid membuat satu akun CUSTOMER; email duplikat ditolak secara konsisten; field role dari client tidak dapat menaikkan privilege |
| FR-AUTH-02 | Login akun aktif dengan kredensial yang sah | Kredensial benar menghasilkan access token JWT; salah/nonaktif ditolak dengan pesan generik; password/hash tidak muncul dalam response/log |
| FR-AUTH-03 | Verifikasi JWT pada akses protected | Token hilang, rusak, expired atau signature salah ditolak; role tidak berwenang ditolak meski JWT valid |
| FR-AUTH-04 | Lihat dan ubah profil sendiri (field yang diizinkan) | Perubahan data profil tersimpan; client tidak dapat mengubah ID, role atau status akun melalui update profil |
| FR-AUTH-05 | Provisioning akun admin/petugas melalui mekanisme terpercaya | Admin awal melalui seed/provisioning aman; admin dapat membuat/menonaktifkan petugas sesuai kewenangan; registrasi publik role istimewa ditolak |
| FR-AUTH-06 | Komunikasi Auth → User untuk pemeriksaan kredensial | Endpoint verifikasi hanya untuk identitas Auth yang berwenang; hash tetap dalam User; Auth menerima hasil verifikasi dan identitas minimum |
| FR-AUTH-07 | Pembatasan percobaan login dan audit keamanan | Percobaan berlebihan dibatasi sesuai konfigurasi; log tidak mengandung password atau token; failure upstream tidak dianggap login berhasil |

**Data minimum:** nama, email unik, password hash Argon2id, role, status akun, metadata waktu. Field profil detail dan normalisasi email di PRD-02/04. Token TTL, perubahan status akun saat token masih berlaku, refresh token (jika diperlukan), provisioning credential dan internal authentication di PRD-06. Password reset melalui layanan eksternal bukan scope wajib.

## 5. MOD-02 — Transport management

**Service:** Transport (`3003`), `transport_db`. Pengelolaan rute, armada, jadwal, inventaris dan hold tetap dalam satu bounded domain. Tidak membuat service baru per tabel.

### 5.1 Armada dan rute

| ID | Requirement (MUST) | Acceptance criteria |
|---|---|---|
| FR-TRN-01 | Admin menambah, melihat, memperbarui dan menonaktifkan armada | Identitas/kode armada unik, tipe bus/travel, kapasitas dan daftar kursi valid; pelanggan tidak dapat mutasi; armada nonaktif tidak dipakai jadwal baru |
| FR-TRN-02 | Admin menetapkan layout/label kursi | Label tidak duplikat dalam armada; jumlah kursi sesuai kapasitas; perubahan layout tidak mengubah inventaris jadwal lama yang sudah dibuat |
| FR-TRN-03 | Admin mengelola rute berarah dengan kota asal/tujuan dan titik naik/turun | Asal dan tujuan berbeda, titik naik/turun tidak bebas diisi oleh pelanggan; rute arah balik dianggap rute berbeda; rute nonaktif tidak dipakai jadwal baru |
| FR-TRN-04 | Lindungi data master yang telah direferensikan | Penghapusan/perubahan destruktif ditolak atau memakai penonaktifan sesuai aturan; booking historis tetap dapat dibaca |

### 5.2 Jadwal dan inventaris

| ID | Requirement (MUST) | Acceptance criteria |
|---|---|---|
| FR-TRN-05 | Admin membuat jadwal dari satu armada dan satu rute aktif | Waktu berangkat dan estimasi tiba valid, harga rupiah positif, referensi valid; jadwal bentrok pada armada sama ditolak berdasarkan aturan interval PRD-02 |
| FR-TRN-06 | Bentuk inventaris kursi dari layout armada untuk tiap jadwal | Setiap kursi unik per jadwal; inventaris jadwal berbeda tetap independen; kegagalan pembentukan inventaris tidak menghasilkan jadwal siap dipublikasikan |
| FR-TRN-07 | Admin mempublikasikan jadwal yang lengkap | Hanya jadwal valid dengan inventaris lengkap tampil pada pencarian; jadwal draft/nonaktif atau sudah lewat batas penjualan tidak bisa dipesan |
| FR-TRN-08 | Admin memperbarui jadwal sesuai lifecycle | Mutasi harga/rute/armada/waktu tidak boleh merusak booking yang sudah ada; perubahan yang dilarang ditolak; kebijakan perubahan dirinci PRD-02 |
| FR-TRN-09 | Lihat ketersediaan kursi per jadwal | Hasil tidak membocorkan data pemegang kursi; state kursi aktif dibedakan dari kursi tersedia; hold expired ditangani konsisten dengan aturan expiry |
| FR-TRN-10 | Reservasi, finalisasi dan release kursi hanya melalui kontrak internal yang sah | Dua permintaan paralel untuk kursi sama menghasilkan maksimal satu ownership berhasil; release/finalisasi harus cocok dengan booking dan reservation ID; tidak ada release kursi milik booking lain |
| FR-TRN-11 | Admin menugaskan petugas pada jadwal | Hanya akun petugas aktif yang dapat ditugaskan; petugas tidak mendapat akses jadwal lain dari penugasan tersebut; perubahan penugasan tercatat (usulan MVP) |

**Contoh simulasi:** armada BUS-001 berkapasitas 30, rute Surabaya → Jakarta, berangkat 20 Desember 2026 pukul 17.00 WIB, tarif Rp350.000 per kursi. Jadwal berikutnya memakai inventaris berbeda, meski menggunakan armada dan rute yang sama. Data contoh bukan jadwal nyata.

**Batasan usulan:** satu titik naik dan turun per jadwal mengikuti rute; tidak ada pemilihan segmen perjalanan, transfer, atau jual kursi berdasarkan segmen. Ini menghindari algoritma inventaris parsial yang tidak diperlukan pada tugas.

## 6. MOD-03 — Pencarian dan pemilihan perjalanan

**Service:** Aggregation (`3008`) dan Transport. Pencarian saat ini membaca satu domain transportasi yang telah menggabungkan master dan inventaris. Nilai utama pola agregasi lintas microservice dibuktikan pada detail booking dan dashboard (MOD-08); jangan membuat service tambahan hanya agar pencarian memanggil banyak service.

| ID | Requirement (MUST) | Acceptance criteria |
|---|---|---|
| FR-SRC-01 | Cari jadwal berdasarkan kota asal, tujuan dan tanggal berangkat | Hasil hanya memuat jadwal eligible sesuai filter; hasil kosong dibedakan dari kegagalan service; input tanggal invalid ditolak |
| FR-SRC-02 | Tampilkan ringkasan perjalanan | Response mencakup ID jadwal, rute, titik naik/turun, tipe armada, waktu, harga dan jumlah kursi tersedia |
| FR-SRC-03 | Lihat detail jadwal dan daftar kursi | Label dan status ketersediaan ditampilkan tanpa data pelanggan lain; jadwal tidak tersedia menghasilkan status bisnis yang tepat |
| FR-SRC-04 | Paginasi dan pembatasan query | Daftar memiliki batas ukuran, sorting deterministik dan filter tervalidasi; nilai batas ditetapkan PRD-05 |

Pencarian adalah informasi sesaat, bukan jaminan kursi tersedia sampai booking. Booking wajib melakukan hold atomik ulang melalui Transport. Akses pencarian anonim diusulkan untuk kemudahan demo; semua mutasi memerlukan autentikasi.

## 7. MOD-04 — Booking dan seat reservation

**Service:** Booking (`3004`), `booking_db`, berkomunikasi dengan Transport. Booking mengorkestrasi transaksi bisnis tetapi tidak mengubah `transport_db` langsung.

### 7.1 Alur pelanggan

1. Pelanggan login, mencari perjalanan, memilih satu jadwal dan satu atau lebih kursi.
2. Pelanggan mengisi data penumpang yang dipetakan ke setiap kursi dan mengirim permintaan booking.
3. Booking mengambil harga tepercaya dan meminta hold atomik dari Transport. Permintaan beberapa kursi harus berhasil seluruhnya atau gagal seluruhnya.
4. Booking menyimpan snapshot perjalanan/harga dan identitas reservasi; mengembalikan ID booking, total dan batas pembayaran.
5. Pelanggan melanjutkan pembayaran. Jika tidak dibayar sesuai kebijakan, sistem merekonsiliasi status dan melepaskan hold yang memenuhi syarat.

```mermaid
flowchart TD
    A[Customer pilih jadwal dan kursi] --> B[Booking Service validasi request]
    B --> C[Transport Service validasi jadwal dan hold atomik]
    C --> D{Semua kursi berhasil di-hold?}
    D -->|Tidak| E[Tolak booking; tanpa hold parsial]
    D -->|Ya| F[Simpan booking dan snapshot harga]
    F --> G{Penyimpanan berhasil?}
    G -->|Ya| H[Booking menunggu pembayaran]
    G -->|Tidak| I[Recovery atau kompensasi hold sesuai ownership]
```

Diagram merupakan alur produk; urutan persistensi intent, idempotency dan kompensasi durable ditetapkan di PRD-02/03/07 agar failure setelah hold tidak menyebabkan orphan reservation.

### 7.2 Requirement

| ID | Requirement (MUST) | Acceptance criteria |
|---|---|---|
| FR-BKG-01 | Buat booking untuk satu jadwal dengan penumpang sesuai kursi | Jadwal eligible, kursi unik, jumlah penumpang = jumlah kursi; request lintas jadwal, kursi invalid, dan mapping tidak cocok ditolak |
| FR-BKG-02 | Harga dihitung server dan di-snapshot | Tarif tepercaya × jumlah kursi menghasilkan total dalam rupiah; nominal kiriman client tidak mengubah total; perubahan harga berikutnya tidak mengubah booking lama |
| FR-BKG-03 | Hold kursi secara atomik sebelum booking dapat dibayar | Dua request paralel tidak bisa sama-sama memperoleh kursi; booking beberapa kursi tidak meninggalkan hold parsial saat konflik |
| FR-BKG-04 | Simpan pemilik booking, penumpang, referensi jadwal, hold dan snapshot | Detail dapat ditelusuri walau data master berubah; pengguna lain tidak bisa membaca/mengubah booking |
| FR-BKG-05 | Terapkan lifecycle booking dan batas pembayaran | Booking hanya dapat berpindah status melalui transisi sah; batas waktu ditetapkan server dan ditampilkan ke pelanggan |
| FR-BKG-06 | Idempotency pembuatan booking | Retry dengan identitas request yang sama dan payload ekuivalen mengembalikan hasil sama; payload berbeda dengan key sama ditolak |
| FR-BKG-07 | Tangani expiry dan release aman | Hold yang benar-benar memenuhi syarat dilepaskan tanpa mengganggu booking lain; expiry tidak mengalahkan pembayaran sah secara diam-diam; kondisi ambigu direkonsiliasi |
| FR-BKG-08 | Konfirmasi booking hanya setelah verifikasi pembayaran dan finalisasi kursi | Klaim client, redirect, callback palsu atau kursi yang telah dimiliki booking lain tidak menghasilkan booking terkonfirmasi |
| FR-BKG-09 | Tangani kegagalan lintas service | Timeout/response hilang tidak diasumsikan sukses atau gagal definitif; retry/recovery mengikuti identitas operasi; hold yatim dapat ditemukan dan ditangani |
| FR-BKG-10 | Batalkan booking sebelum pembayaran sesuai kebijakan (usulan) | Hanya pemilik berhak; jika transaksi provider masih ambigu, pembatalan tidak langsung melepas kursi secara tidak aman; booking terkonfirmasi tidak dapat dibatalkan lewat jalur ini |

**Data penumpang usulan:** nama penumpang dan kontak pemesan; satu penumpang untuk satu kursi. Tidak menyimpan NIK/KTP, foto identitas atau informasi sensitif yang tidak diperlukan. Batas jumlah kursi per booking dan durasi hold belum dikunci; usulan nilai pada bagian 16.

## 8. MOD-05 — Payment integration

**Service:** Payment (`3005`), `payment_db`. Public web service: Midtrans Sandbox. Semua request provider yang memerlukan server key dilakukan oleh Payment Service; client tidak mendapat server key. Integrasi nyata baru diuji pada Phase 06 sesuai dokumentasi provider yang berlaku.

| ID | Requirement (MUST) | Acceptance criteria |
|---|---|---|
| FR-PAY-01 | Inisiasi pembayaran untuk booking milik pelanggan yang eligible | Booking ada, owner cocok, belum lunas, hold masih memenuhi aturan; booking expired/tidak sah ditolak; nominal dibaca dari snapshot Booking |
| FR-PAY-02 | Membuat transaksi Midtrans Sandbox | Payment menyimpan ID transaksi/order provider dan nominal; respons menyediakan token/URL pembayaran sesuai integrasi yang dipilih; production dilarang |
| FR-PAY-03 | Cegah transaksi pembayaran duplikat akibat retry | Permintaan ulang tidak membuat transaksi aktif ganda yang dapat dibayar untuk booking sama; timeout provider direkonsiliasi sebelum membuat percobaan baru |
| FR-PAY-04 | Terima webhook provider melalui endpoint khusus | Notifikasi tidak memerlukan JWT pelanggan; autentisitas dan status diverifikasi sesuai kontrak resmi; notifikasi invalid tidak memutasi status |
| FR-PAY-05 | Verifikasi nominal, order ID dan status provider | Mismatch atau status tidak dapat dipercaya menghasilkan penolakan/rekonsiliasi; hanya hasil terverifikasi dapat memicu konfirmasi booking |
| FR-PAY-06 | Deduplikasi dan tangani notifikasi out-of-order | Pengiriman ulang tidak menggandakan transaksi atau tiket; event lama tidak menurunkan status final yang sah |
| FR-PAY-07 | Koordinasikan finalisasi booking dan kursi | Payment sukses diverifikasi lalu mengirim hasil ke Booking; Booking mengonfirmasi hold melalui Transport; failure finalisasi tercatat dan ditangani tanpa tiket paksa |
| FR-PAY-08 | Rekonsiliasi pembayaran terlambat atau status ambigu | Dana yang telah berhasil dibayar tidak dianggap otomatis direfund; catat pengecualian untuk tindak lanjut admin; kursi milik booking lain tidak diambil kembali |
| FR-PAY-09 | Pelanggan membaca status pembayaran miliknya | Hasil mencerminkan state provider yang sudah diketahui dan status proses booking secara terpisah; redirect UI tidak menjadi bukti pembayaran |
| FR-PAY-10 | Admin melihat transaksi dan kasus rekonsiliasi | Admin dapat membaca nominal, status, referensi dan alasan pengecualian yang relevan; tidak dapat mengubah transaksi menjadi lunas secara manual |

**Kebutuhan integrasi:** gateway meneruskan webhook khusus ke Payment; gunakan akses HTTPS/tunnel development yang disetujui apabila diperlukan untuk callback provider. Jika callback nyata belum tersedia, test lokal terkontrol harus dipisahkan dari bukti integrasi sandbox yang sebenarnya. Test tidak boleh menonaktifkan signature verification agar lolos.

**Di luar scope:** pemrosesan data kartu, settlement production, refund otomatis production. Aturan percobaan ulang pembayaran, mapping status Midtrans, batas expiry dan penanganan refund sandbox belum diputuskan; PRD-02/05/06 menguncinya.

## 9. MOD-06 — E-ticket issuance dan retrieval

**Service:** Ticket (`3006`), `ticket_db`. Ticket merupakan pemilik status penggunaan; Booking memicu penerbitan melalui kontrak internal setelah memenuhi syarat.

| ID | Requirement (MUST) | Acceptance criteria |
|---|---|---|
| FR-TKT-01 | Terbitkan e-ticket hanya untuk booking terkonfirmasi | Pembayaran terverifikasi, booking terkonfirmasi dan kursi final; permintaan tidak sah/booking pending ditolak |
| FR-TKT-02 | Satu tiket per penumpang/kursi pada booking | Booking dua kursi menghasilkan dua tiket unik; retry dengan referensi sama tidak membuat tiket tambahan |
| FR-TKT-03 | Sediakan nomor tiket dan identifier QR yang tidak mudah ditebak | Kode unik dapat divalidasi melalui Ticket Validation; QR tidak memuat password, token login atau data pribadi sensitif |
| FR-TKT-04 | Pelanggan mengambil e-ticket sendiri | Data mencakup nomor tiket, penumpang, jadwal, rute, kursi dan status; akses milik orang lain ditolak |
| FR-TKT-05 | Pemulihan penerbitan tiket yang gagal | Booking terkonfirmasi tidak dianggap gagal hanya karena Ticket timeout; status penerbitan dapat dilihat; retry menghasilkan tiket yang sama |

MVP e-ticket berupa response JSON yang berisi data dan QR identifier yang dapat dipakai untuk demo check-in. Rendering QR image lokal dapat ditambahkan tanpa layanan publik baru jika diperlukan; desain PDF, email/WhatsApp bukan syarat MVP. QR bukan pengganti pemeriksaan otorisasi petugas.

## 10. MOD-07 — Ticket validation dan check-in

**Service:** Ticket Validation (`3007`, stateless) dan Ticket (`3006`, persistence). Ticket Validation tidak menyimpan status tiket dan tidak mengakses database Ticket secara langsung.

| ID | Requirement (MUST) | Acceptance criteria |
|---|---|---|
| FR-CHK-01 | Petugas memeriksa tiket berdasarkan kode/QR dan jadwal | Hanya OPERATOR berwenang; tiket valid, jadwal cocok dan status eligible memberikan hasil valid; tiket tidak ditemukan/salah jadwal/tidak eligible ditolak |
| FR-CHK-02 | Pisahkan pemeriksaan tiket dari tindakan check-in | Pemeriksaan read-only tidak menghabiskan tiket; hanya tindakan check-in yang mengubah status penggunaan |
| FR-CHK-03 | Check-in atomik | Dua request check-in independen secara paralel menghasilkan maksimal satu perubahan status sukses; request berikutnya menunjukkan sudah digunakan |
| FR-CHK-04 | Validasi penugasan petugas (usulan) | Petugas tidak bisa check-in tiket jadwal di luar penugasan; Ticket memeriksa bukti otorisasi dari sumber tepercaya, bukan header role buatan client |
| FR-CHK-05 | Catat metadata penggunaan | Waktu check-in, ID tiket, ID petugas, jadwal dan correlation ID dapat ditelusuri; kegagalan service tidak dianggap valid |
| FR-CHK-06 | Manifest minimum petugas | Daftar penumpang/kursi/status check-in pada jadwal yang ditugaskan; tidak menampilkan password, token, kontak yang tidak dibutuhkan atau data payment sensitif |

Jendela waktu check-in, keterlambatan dan perjalanan selesai akan ditetapkan pada PRD-02. Aturan retry check-in harus membedakan pengulangan request yang sama dari upaya menggunakan tiket kedua kali.

## 11. MOD-08 — Aggregation dan informasi operasional

**Service:** Aggregation (`3008`), tanpa database bisnis. Endpoint read-only menggabungkan data melalui REST dari service pemilik. Tidak melakukan cross-database JOIN, mutasi status atau pengambilan seluruh tabel tanpa batas.

| ID | Requirement (MUST) | Acceptance criteria |
|---|---|---|
| FR-AGG-01 | Detail booking pelanggan | Booking, snapshot perjalanan, kursi/penumpang, pembayaran, tiket dan status penerbitan disatukan dalam satu response; ownership diverifikasi sebelum data terkait dikumpulkan |
| FR-AGG-02 | Riwayat booking pelanggan | Daftar paginated berisi booking milik akun, ringkasan perjalanan, total dan status; tidak ada data akun lain; filter status/tanggal tervalidasi |
| FR-AGG-03 | Dashboard admin | Gabungkan jumlah booking, jadwal, pembayaran terverifikasi, kursi terjual dan pengecualian pembayaran dari sumber masing-masing; periode dan definisi metrik eksplisit |
| FR-AGG-04 | Daftar pemesanan/transaksi untuk pemantauan admin | Filter tanggal/status/jadwal, pagination, data minimum; tidak ada mutasi status pembayaran dari dashboard |
| FR-AGG-05 | Penanganan kegagalan sumber | Jika upstream kritis gagal, response menyatakan error yang sesuai; jika komponen opsional gagal dan partial response diizinkan kontrak, tampilkan indikator unavailable; tidak mengubah nilai gagal menjadi nol atau status unpaid |

### 11.1 Komposisi data

| Use case | Sumber minimum | Output |
|---|---|---|
| Search | Transport | Daftar perjalanan + ketersediaan |
| Booking detail | Booking, Payment, Ticket; Transport jika perlu informasi operasional terbaru | Detail transaksi dan tiket |
| Booking history | Booking; Payment/Ticket jika perlu ringkasan status | Riwayat pengguna |
| Admin dashboard | Transport, Booking, Payment, Ticket | Metrik per periode, pengecualian |
| Manifest | Transport (otorisasi jadwal), Ticket; Booking jika data penumpang diperlukan | Data penumpang minimum |

User Service dapat dipanggil untuk informasi profil yang memang diperlukan, tetapi tidak wajib pada setiap aggregation. Utamakan snapshot historis booking daripada harga atau nama rute terbaru. Dashboard bukan laporan akuntansi: nilai pembayaran terverifikasi tidak disamakan dengan pendapatan bersih setelah refund; kursi terjual tidak dihitung dari jumlah hold aktif. Definisi final periode, status yang dihitung, dan format partial response mengikuti PRD-02/05.

## 12. MOD-09 — Gateway, platform dan developer experience

| ID | Requirement (MUST) | Acceptance criteria |
|---|---|---|
| FR-INF-01 | Semua client bisnis mengakses public API melalui Gateway :3000 | Rute public diarahkan ke pemilik; endpoint internal tidak diproxy secara terbuka; webhook mendapat aturan khusus |
| FR-INF-02 | Health check service | Setiap proses memberi status liveness; readiness menunjukkan dependensi yang diperlukan; tidak membocorkan credential |
| FR-INF-03 | Standar JSON response dan error | Error memiliki kode stabil, pesan aman, correlation ID; validation, authorization, conflict, upstream timeout dibedakan sesuai API contract |
| FR-INF-04 | Logging dan tracing | Correlation ID diteruskan pada panggilan antarservice; tindakan kritis dapat ditelusuri; secret dan PII disamarkan |
| FR-INF-05 | Konfigurasi lokal dapat direproduksi | Port 3000–3008, environment template, migration/seed, database per service, dan petunjuk start/test tersedia sesuai fase |
| FR-INF-06 | Postman collection dan test otomatis | Demo mencakup happy path serta negative path; concurrency, expiry dan retry dibuktikan melalui test otomatis, bukan hanya screenshot |

## 13. Non-functional requirements

Target kuantitatif berikut adalah usulan acceptance untuk lingkungan development, bukan SLA production. Agent harus mencatat mesin, ukuran data, konfigurasi dan metode ukur; jika target tidak realistis, ajukan perubahan sebelum mengubah requirement.

| ID | Area | Requirement | Cara verifikasi |
|---|---|---|---|
| NFR-01 | Security | Argon2id, JWT signature/expiry/issuer/audience, RBAC dan ownership; deny by default | Test login, token invalid/expired, role salah, akses ID pengguna lain |
| NFR-02 | Internal security | Identitas service dan izin endpoint internal; header dari client tidak dipercaya | Panggilan tanpa credential/credential salah ditolak |
| NFR-03 | Data isolation | Lima database logis, kredensial least privilege; raw SQL parameterized | Audit koneksi, test akses lintas DB ditolak, audit query |
| NFR-04 | Consistency | Tidak ada double booking, double ticket atau double check-in | Test paralel, retry dan constraint database |
| NFR-05 | Resilience | Timeout terbatas; retry operasi mutasi hanya bila idempotent; recovery state durable | Simulasi timeout setelah commit, restart service, webhook duplikat |
| NFR-06 | Performance | Usulan p95 ≤ 1 detik untuk search/detail internal, 20 concurrent requests, dataset seed 100 jadwal; tidak termasuk latency Midtrans | Load test lokal terukur; laporkan error rate dan konfigurasi |
| NFR-07 | Privacy | Hanya data minimum; password, JWT, server key, payment details sensitif tidak muncul pada log/response | Review log, response dan fixture |
| NFR-08 | Maintainability | Route/controller/service/repository sesuai tanggung jawab, tidak duplikasi business logic, konfigurasi terpusat | Code review dan audit AGENTS.md |
| NFR-09 | Testability | Unit, integration, contract dan E2E test sesuai fase; database test terpisah | Test report PASS/FAIL/NOT RUN dengan bukti |
| NFR-10 | Observability | Correlation ID, health/readiness, error terstruktur dan status pengecualian | Simulasikan satu dependency gagal dan telusuri request |
| NFR-11 | Time and money | Perhitungan rupiah tanpa floating-point yang menyebabkan rounding tidak konsisten; waktu server sebagai otoritas | Test nominal dan batas waktu; timezone input/output sesuai kontrak |
| NFR-12 | Deployment | HTTP localhost untuk development; TLS untuk endpoint publik; secrets via environment | Audit konfigurasi dan git ignore |

Tidak perlu Redis, RabbitMQ, Kubernetes, ORM, atau layanan publik tambahan. Recovery dapat dirancang menggunakan state persisten MySQL dan worker terjadwal sederhana dalam service pemilik, tanpa menambah business microservice; mekanisme final pada PRD-03.

## 14. Lifecycle konseptual dan kondisi pengecualian

Nama state berikut adalah deskriptif, bukan enum database/API yang final. PRD-02 akan menetapkan state machine, transisi, otoritas dan terminal state masing-masing domain.

| Domain | State konseptual | Prinsip |
|---|---|---|
| Jadwal | Draft → dipublikasikan → penjualan ditutup/selesai | Hanya jadwal eligible bisa dibeli |
| Kursi | Tersedia → hold → terjual; hold → tersedia setelah release sah | Ownership dan expiry tidak boleh diabaikan |
| Booking | Menunggu pembayaran → terkonfirmasi; atau kedaluwarsa/dibatalkan/pengecualian | Konfirmasi membutuhkan pembayaran dan kursi final |
| Payment | Inisiasi → pending → sukses/gagal/expired; kondisi ambigu/pengecualian | Provider sebagai sumber status pembayaran; jangan samakan sukses payment dengan sukses booking |
| Ticket | Belum terbit → diterbitkan → digunakan | Penerbitan dan check-in idempotent/atomik |

| Kondisi | Respons yang diwajibkan |
|---|---|
| Jadwal penuh atau kursi tidak tersedia | Tolak booking; arahkan client memilih kursi/jadwal lain |
| Harga berubah antara pencarian dan booking | Gunakan harga server aktual saat booking; tampilkan total sebelum pembayaran; jangan menagih berdasarkan harga client |
| Hold habis, status pembayaran belum pasti | Rekonsiliasi sesuai PRD-02; jangan melepas kursi secara tidak aman |
| Pembayaran berhasil setelah kursi dilepas | Catat pengecualian, jangan mengambil kursi milik booking lain, jangan terbitkan tiket tanpa finalisasi |
| Webhook palsu/nominal salah | Tolak atau tandai pengecualian tanpa konfirmasi transaksi |
| Booking terkonfirmasi, Ticket tidak tersedia | Tampilkan penerbitan belum selesai; retry/recovery tanpa menggandakan tiket |
| Check-in berulang | Jangan buat penggunaan kedua; beri hasil sudah digunakan atau hasil replay yang sama |
| Aggregation gagal membaca Payment | Jangan menampilkan belum bayar atau Rp0 sebagai pengganti data yang gagal |
| Admin mengubah jadwal yang memiliki transaksi | Terapkan pembatasan mutasi; tidak menghapus data historis |

## 15. End-to-end acceptance scenarios

Seluruh skenario merupakan target pengujian, belum dijalankan. Kode HTTP, endpoint dan format payload akan didefinisikan di PRD-05. Setiap skenario memerlukan fixture fiktif dan lingkungan test yang terisolasi.

| ID | Given / When | Then (hasil yang harus dibuktikan) | Traceability |
|---|---|---|---|
| E2E-01 | Guest register, login sebagai pelanggan | Akun CUSTOMER terbentuk dan JWT valid; role injection gagal | AUTH-01–03 |
| E2E-02 | Admin membuat armada, rute, jadwal dan publikasi | Jadwal muncul pada search dengan harga dan inventaris benar | TRN-01–07, SRC-01–03 |
| E2E-03 | Dua pelanggan memilih kursi identik bersamaan | Maksimal satu booking memperoleh hold; tidak ada dua ownership aktif | TRN-10, BKG-03 |
| E2E-04 | Booking dua kursi, salah satu sudah di-hold | Seluruh permintaan gagal; kursi kedua tidak tertahan oleh request gagal | BKG-01,03 |
| E2E-05 | Pelanggan booking dua kursi, bayar di sandbox, webhook valid | Total server benar; payment terverifikasi, booking terkonfirmasi, kursi final, tepat dua tiket | BKG-02,08; PAY-01–07; TKT-01–02 |
| E2E-06 | Replay request booking dan webhook | Tidak ada booking, transaksi aktif, atau tiket duplikat | BKG-06, PAY-03,06, TKT-02 |
| E2E-07 | Booking tidak dibayar dan mencapai expiry | Status dan hold diselesaikan sesuai aturan; kursi dapat dipesan ulang secara aman | BKG-07 |
| E2E-08 | Pembayaran berhasil setelah hold tidak dapat difinalisasi | Payment sukses tetap tercatat; pengecualian terlihat admin; tidak ada tiket atau perebutan kursi | PAY-08, BKG-08 |
| E2E-09 | Webhook invalid atau nominal tidak sesuai | Booking tidak terkonfirmasi; tiket tidak terbit | PAY-04,05 |
| E2E-10 | Pengguna B mengakses booking/tiket pengguna A | Ditolak tanpa bocor data | AUTH-03, BKG-04, TKT-04, AGG-01 |
| E2E-11 | Petugas memeriksa lalu check-in tiket valid dua kali | Pemeriksaan tidak memutasi; penggunaan pertama sukses, penggunaan kedua ditolak/ditandai sudah digunakan | CHK-01–05 |
| E2E-12 | Pelanggan/operator mencoba mutasi jadwal; operator mencoba jadwal lain | Ditolak sesuai RBAC dan penugasan | TRN-01, CHK-04 |
| E2E-13 | Ticket gagal sementara setelah booking konfirmasi lalu pulih | Retry menerbitkan tiket tepat sekali; booking tetap konsisten | TKT-05, NFR-05 |
| E2E-14 | Upstream Payment gagal saat detail booking dibuka | Error atau partial yang ditandai; status pembayaran tidak dipalsukan | AGG-05 |
| E2E-15 | Admin membuka dashboard untuk periode tertentu | Jumlah dan total cocok dengan fixture service sumber, bukan jumlah hold/nominal duplikat | AGG-03–04 |
| E2E-16 | Panggilan endpoint internal tanpa identitas service, atau DB lintas domain | Ditolak | INF-01, NFR-02–03 |
| E2E-17 | Timeout setelah hold berhasil tetapi response hilang | Recovery mengidentifikasi operasi sama; tidak ada hold duplikat atau orphan permanen | BKG-09, NFR-05 |

Traceability menggunakan singkatan ID `FR-` pada tabel ini; misalnya AUTH-01 = FR-AUTH-01. Skenario sandbox wajib menyimpan bukti yang telah disamarkan dan dibedakan dari simulasi/test double.

## 16. Decision register — usulan untuk dikunci pada PRD berikutnya

| ID | Keputusan / pertanyaan | Rekomendasi awal | Dokumen finalisasi |
|---|---|---|---|
| REQ-DEC-01 | Akses pencarian | Guest boleh membaca jadwal publik; booking memerlukan login | PRD-02/06 |
| REQ-DEC-02 | Kardinalitas booking | Satu jadwal per booking; beberapa kursi; satu penumpang dan tiket per kursi; semua hold atomik | PRD-02/04 |
| REQ-DEC-03 | Batas kursi | Usulan maksimal 4 kursi per booking untuk MVP, configurable | PRD-02 |
| REQ-DEC-04 | Hold dan batas bayar | Usulan 15 menit sejak hold berhasil; sinkronisasi dengan expiry provider dan rekonsiliasi sebelum release | PRD-02/03 |
| REQ-DEC-05 | Tarif | Harga tetap per jadwal dalam IDR, tanpa biaya tambahan/promo pada MVP | PRD-02 |
| REQ-DEC-06 | Titik perjalanan | Satu titik naik dan satu titik turun tetap per rute/jadwal, tanpa pemilihan segmen | PRD-02/04 |
| REQ-DEC-07 | Pembatalan | Usulan hanya booking belum dibayar dan status provider telah aman; pembatalan perjalanan yang telah terjual dan refund otomatis di luar MVP | PRD-02 |
| REQ-DEC-08 | Pembayaran terlambat | Rekonsiliasi manual/terkontrol untuk kasus pengecualian; tanpa konfirmasi atau refund fiktif | PRD-02/03 |
| REQ-DEC-09 | Petugas | Role OPERATOR, ditugaskan per jadwal oleh admin; admin tidak otomatis boleh check-in | PRD-02/06 |
| REQ-DEC-10 | Waktu perjalanan | Simpan waktu secara konsisten (usulan UTC), input/output bisnis WIB untuk MVP; aturan bentrok dan check-in di PRD-02 | PRD-02/04/05 |
| REQ-DEC-11 | Perubahan master/jadwal | Usulan menolak perubahan kritis setelah booking aktif/terkonfirmasi; snapshot historis tetap | PRD-02 |
| REQ-DEC-12 | Token dan akun | Argon2id dan JWT baseline; TTL, refresh, revocation dan provisioning final di security design | PRD-06 |
| REQ-DEC-13 | E-ticket | JSON + QR identifier; rendering PDF bukan kewajiban | PRD-02/05 |
| REQ-DEC-14 | Payment attempt | Usulan satu transaksi aktif per booking; retry/recreate hanya setelah status sebelumnya jelas | PRD-02/05 |
| REQ-DEC-15 | Performa | Target development NFR-06, evaluasi setelah baseline test | PRD-08/Phase 09 |

Semua keputusan baru di tabel berstatus `PROPOSED` kecuali baseline yang telah dinyatakan pada percakapan/PRD sebelumnya (single operator, Express.js, MySQL, harga dan rute ditentukan admin, service boundary, Midtrans Sandbox). Agent tidak boleh memperlakukan angka usulan sebagai approval. Jika keputusan diubah, catat dampaknya terhadap requirement terkait, API, database, security, dan test.

## 17. Traceability ke dokumen desain dan implementasi

| Requirement group | Design yang harus merinci | Fase implementasi |
|---|---|---|
| AUTH | PRD-02, 03, 04, 05, 06 | Phase 03 |
| TRN | PRD-02, 03, 04, 05, 07 | Phase 04 |
| SRC | PRD-03, 05, 07 | Phase 08 (source Transport Phase 04) |
| BKG | PRD-02, 03, 04, 05, 06, 07 | Phase 05 |
| PAY | PRD-02, 03, 04, 05, 06, 07 | Phase 06 |
| TKT / CHK | PRD-02, 03, 04, 05, 06, 07 | Phase 07 |
| AGG | PRD-03, 05, 06, 07 | Phase 08 |
| INF / NFR | PRD-03, 04, 05, 06, 08 | Phase 00–02, lintas fase, Phase 09–10 |

PRD-07 wajib menyediakan diagram untuk setiap proses utama, dengan service dan database yang terlibat, termasuk pengelolaan perjalanan, expiry/recovery, pembayaran, tiket, check-in dan dashboard. PRD-03 wajib menyajikan diagram serta keamanan untuk ketiga tipe microservice. Dengan demikian cakupan akademik tetap terpenuhi tanpa memecah domain menjadi terlalu banyak service.

## 18. Instruksi AI Agent dan approval gate

1. Baca AGENTS.md dan Project Overview sebelum menggunakan requirement ini.
2. Pertahankan ID requirement untuk traceability; jangan mengganti atau menghapus tanpa keputusan terdokumentasi.
3. Jangan mengarang field tabel, enum, endpoint, library, atau policy yang belum ditetapkan. Gunakan dokumen berikutnya untuk mengunci detail.
4. Jika requirement berbenturan, utamakan keamanan dan invarian data; laporkan konflik untuk persetujuan, bukan implementasi sepihak.
5. Tulis test berdasarkan acceptance criteria fase; gunakan test DB, fixture fiktif, dan konfigurasi sandbox. Jangan klaim lulus bila belum dijalankan.
6. Jangan menambah frontend, microservice, database technology atau external integration di luar baseline tanpa approval.
7. Catat requirement yang disetujui, perubahan keputusan, serta blocker di progress/decision log ketika dokumen tersebut tersedia.

**Checkpoint:** review PRD-01 dan lanjutkan penyusunan `02-business-rules.md`. Dokumen berikutnya harus memperinci invarian, state machine, batas waktu, aturan reservasi, pembatalan, rekonsiliasi dan otoritas perubahan status. Tidak memulai implementasi backend pada checkpoint ini.
