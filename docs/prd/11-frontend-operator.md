# PRD-11 — Frontend Petugas

| Metadata | Nilai |
|---|---|
| Dokumen | `docs/prd/11-frontend-operator.md` |
| Status | APPROVED (instruksi pengguna 2026-12-26 "Setujui, mulai O00"). O00 APPROVED ("Setujui, mulai O01"). O01 APPROVED ("Setujui, mulai O02"). O02 APPROVED ("Setujui O02") |
| Tanggal | 2026-12-26 |
| Acuan visual | `docs/mockup/petugas/` |
| Acuan gaya | `docs/frontend/ui-audit-and-design-system.md` (DEC-029) |
| Acuan kontrak | PRD-02 (BR-CHK), PRD-05, PRD-06 |

## 1. Tujuan dan scope

Aplikasi untuk satu peran, **OPERATOR**: melihat jadwal yang ditugaskan, memeriksa e-ticket, mencatat penumpang yang naik, dan melihat siapa yang belum naik. Admin tidak otomatis boleh check-in (REQ-DEC-09).

**Di luar scope:** mode tanpa internet, membatalkan check-in, check-in manual tanpa QR, menjual tiket, kontak dan pembayaran penumpang, notifikasi, aplikasi toko (Play Store/App Store).

## 2. Arah desain

| Bagian | Keputusan |
|---|---|
| Situasi pakai | Berdiri di pintu bus, satu tangan, sering di bawah matahari, antrean di belakang. Teks isi 16 px dan tombol utama 60 px |
| Pusat layar | **Hasil pindai memenuhi kamera**: warna, ikon, dan kalimat dapat dibaca dari jarak lengan, dengan nomor kursi sebagai tulisan terbesar |
| Warna hasil | Hijau sah, kuning sudah dipakai, merah tidak berlaku, gelap belum pasti. Selalu disertai ikon dan teks |
| Kesamaan | Token, tombol kapsul, isian 18 px, dan kartu 28 px dipakai apa adanya dari `packages/ui` |
| Navigasi | Tanpa sidebar dan tab bawah. Tugas saya, lalu satu jadwal dengan dua bagian: Pindai dan Penumpang |

| Lebar | Isi |
|---|---|
| < 760 px | Satu kolom; Pindai dan Penumpang bergantian |
| ≥ 760 px | Kamera dan daftar penumpang berdampingan (laptop di loket) |
| Ponsel mendatar | Hasil pindai dan tombolnya berdampingan, muat tanpa menggulir |

## 3. Layar dan endpoint

| # | Layar | Rute UI | Endpoint | Perilaku |
|---|---|---|---|---|
| O1 | Masuk | `/masuk` | PUB-02, PUB-03 | Hanya OPERATOR; peran lain ditolak dan token dibuang. Tanpa pendaftaran |
| O2 | Tugas saya | `/` | PUB-48, PUB-47 | Jadwal yang check-in-nya sedang dibuka tampil paling atas; sisanya per hari |
| O3 | Pindai | `/jadwal/:id/pindai` | PUB-41, PUB-42 | Kamera, hasil, konfirmasi naik |
| O4 | Penumpang | `/jadwal/:id/penumpang` | PUB-47 | Kursi, nama, status naik; saringan Semua, Belum naik, Sudah naik |

## 4. Kebutuhan fungsional

| ID | Kebutuhan |
|---|---|
| OP-01 | Memindai hanya memeriksa (PUB-41). Penumpang tercatat naik setelah petugas menekan **Konfirmasi naik** (PUB-42), karena check-in tidak dapat dibatalkan. |
| OP-02 | Setelah berhasil, kamera langsung siap untuk tiket berikutnya. QR yang sama tidak diperiksa berulang selama masih di depan kamera, supaya batas 60 permintaan pindai per menit tidak habis. |
| OP-03 | Satu `Idempotency-Key` per konfirmasi. Bila jawaban server hilang, layar menulis "Belum pasti tercatat" dan **Coba lagi** mengirim kunci yang sama. Aplikasi tidak pernah menganggap berhasil tanpa jawaban server. |
| OP-04 | Hasil yang ditampilkan: sah; `TICKET_ALREADY_USED` (nama, kursi, jam naik); `TICKET_INVALID`; `CHECKIN_CLOSED`; 403 penugasan dicabut; 429; dan server tidak tersedia. Gagal terhubung tidak pernah ditulis sebagai tiket tidak sah. |
| OP-05 | Check-in dibuka dari 60 menit sebelum berangkat sampai jam berangkat (BR-CHK-03). Di luar itu layar menampilkan jam bukanya atau tutupnya, dan kamera tidak menyala. Server tetap penentu. |
| OP-06 | Bila kamera tidak ada, ditolak, atau halaman tidak dibuka lewat HTTPS, petugas memakai **Pakai foto**: foto QR dibaca di perangkat dan tidak diunggah. |
| OP-07 | Seluruh halaman manifest dimuat sebelum jumlah "9 dari 22 naik" ditampilkan, 50 baris per permintaan. Daftar hanya berisi tiket yang sudah terbit. |
| OP-08 | Daftar diperbarui tiap 30 detik, setelah konfirmasi, dan saat kembali ke aplikasi, dan saat tiket ternyata sudah dipakai, karena satu jadwal dapat dijaga beberapa petugas. |
| OP-09 | Isi QR hanya di memori: tidak di URL, log, atau penyimpanan browser. Kamera dimatikan saat keluar dari layar Pindai atau aplikasi disembunyikan. |
| OP-10 | Sesi 8 jam seperti aplikasi lain; saat habis langsung ke Masuk (DEC-040). Kunci sesi terpisah dari pelanggan dan admin. |
| OP-11 | Hasil pindai diumumkan ke pembaca layar, semua layar dapat dipakai dengan papan ketik, target minimal 44 px, WIB. |

## 5. Tambahan backend

Satu endpoint baca di Transport Service, pemilik data penugasan. Disetujui dan dibuat pada O00 (DEC-042).

| ID | Metode dan alamat | Akses | Query | Jawaban |
|---|---|---|---|---|
| PUB-48 | GET `/operator/schedules` | OPERATOR aktif | `from`, `to` (waktu berangkat, seperti PUB-18), `page`, `limit` | 200 OperatorSchedule[] |

`OperatorSchedule`: `schedule_id, origin_city, destination_city, boarding_point, dropping_point, fleet_code, fleet_name, vehicle_type, departure_at, arrival_at, status`. Tanpa harga dan jumlah penjualan karena petugas tidak memerlukannya.

- Hanya penugasan yang belum dicabut milik petugas pada token; ID petugas tidak diterima dari client.
- Status PUBLISHED, DEPARTED, dan COMPLETED, urut waktu berangkat.
- Tidak ada perubahan database: tabel `operator_assignments` sudah punya indeks `(operator_id, revoked_at, schedule_id)`.
- Terdaftar di Gateway, PRD-05 §10, dan matriks akses PRD-06.

## 6. Celah yang diketahui

| ID | Celah | Akibat |
|---|---|---|
| GO-01 | PUB-41/42 hanya menerima isi QR (43 karakter), bukan nomor tiket | Tidak ada isian kode manual. Penggantinya Pakai foto |
| GO-02 | Tiket palsu dan tiket jadwal lain sama-sama dijawab `TICKET_INVALID` | Layar menulis "bukan untuk jadwal ini", tanpa menebak sebabnya |
| GO-03 | PRD-05 menulis data penumpang tidak dikirim pada hasil tidak sah, tetapi kode mengirimnya untuk tiket yang sudah dipakai dan di luar jam check-in. SELESAI: PRD-05 disesuaikan (DEC-042) | Layar "sudah dipakai" memakai nama dan kursi itu, yang memang sudah dapat dilihat petugas yang sama di manifest |
| GO-04 | G-15 (PRD-10): jawaban antarlayanan dibatasi 512 kunci | Manifest diambil 50 baris per permintaan |
| GO-05 | Kamera browser memerlukan HTTPS, kecuali `localhost` | Demo di laptop bisa langsung. Demo di ponsel memerlukan alamat HTTPS, misalnya lewat tunnel |
| GO-06 | Buka dan tutupnya kamera mengikuti jam perangkat | Bila jam ponsel salah, kamera dapat terbuka atau tertutup di waktu yang keliru. Check-in tetap diputuskan jam server |

## 7. Keputusan

Semua disetujui 2026-12-26.

| ID | Pertanyaan | Keputusan |
|---|---|---|
| D-O01 | Aplikasi terpisah? | Ya, `apps/web-operator` di port 5175 |
| D-O02 | Tambah PUB-48? | Ya. Tanpa ini petugas tidak dapat melihat tugasnya |
| D-O03 | Langsung check-in atau dikonfirmasi? | Dikonfirmasi (OP-01) |
| D-O04 | Pembaca QR | `jsqr` 1.4.0 (Apache-2.0, tanpa dependensi lain). Pembaca bawaan browser belum ada di semua browser |
| D-O05 | GO-03 | Sesuaikan teks PRD-05 dengan kode |

## 8. Tahapan

| Fase | Isi | Selesai bila |
|---|---|---|
| O00 | Kerangka aplikasi, masuk, PUB-48, Tugas saya | Hanya jadwal milik petugas yang tampil; peran lain ditolak |
| O01 | Pindai, konfirmasi naik, penumpang | Dua konfirmasi bersamaan: satu berhasil; koneksi putus tidak mencatat dua kali |
| O02 | Keadaan khusus, aksesibilitas, E2E | axe 0 pelanggaran; alur pesan, bayar (tiruan), pindai, naik lulus ke backend nyata |
