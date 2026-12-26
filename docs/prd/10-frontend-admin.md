# PRD-10 — Frontend Admin

| Metadata | Nilai |
|---|---|
| Dokumen | `docs/prd/10-frontend-admin.md` |
| Status | APPROVED (instruksi pengguna 2026-12-26 "Setujui, mulai A00"). A00 APPROVED (2026-12-26 "Setujui A00, mulai A01"); A01 APPROVED (2026-12-26 "lanjut mulai A02"); A02 APPROVED (2026-12-26 "Lanjut mulai A03"); A03 APPROVED (2026-12-26 "Setujui, perbaiki kasus"); A04 APPROVED (2026-12-26 "Setujui, mulai A05"); A05 APPROVED (2026-12-26 "Setujui A05") |
| Tanggal | 2026-12-26 |
| Acuan visual | `docs/mockup/admin/` (9 layar) |
| Acuan gaya | `docs/frontend/ui-audit-and-design-system.md` (DEC-029) |
| Acuan kontrak | PRD-05, PRD-06, PRD-02 |

## 1. Tujuan dan scope

Konsol untuk satu peran, **ADMIN**: menyusun jadwal, menjaga armada, rute, dan petugas, memantau pesanan dan pembayaran, serta membuat laporan bulanan dan tahunan dalam PDF. Scope dibuka oleh instruksi pengguna 2026-12-26 untuk **merancang** sisi admin (DEC-030); menu Laporan ditambahkan oleh instruksi pengguna pada tanggal yang sama (DEC-031). Backend, database, dan kontrak API tidak berubah.

**Di luar scope:** aplikasi petugas (manifest, pindai, check-in: rute OPERATOR), pengembalian dana, ekspor data mentah (CSV/Excel), laporan yang memuat data pribadi, dan semua butir pada bagian 7.

## 2. Arah desain

| Bagian | Keputusan |
|---|---|
| Kesamaan dengan pelanggan | Token, tombol kapsul, isian 18 px, kartu 28 px, judul dua ketebalan, dan garis rute putus-putus dipakai apa adanya |
| Sidebar | Navbar mengambang pelanggan yang ditegakkan: panel putih dengan menu aktif biru. Tiga kelompok: Operasional, Transaksi, Data dasar |
| Pusat konsol | **Papan armada**: satu lajur per armada sepanjang hari. Aturan utama yang dijaga admin adalah armada tidak boleh bentrok, dan papan membuatnya terlihat sebelum disimpan |
| Kepadatan | Angka ringkasan dalam satu pita, bukan deretan kartu. Tabel tanpa garis tegak |
| Warna | Biru untuk besaran dan aksi. Hijau, kuning, dan merah hanya untuk status, selalu disertai teks |

| Lebar | Navigasi | Isi |
|---|---|---|
| ≥ 1100 px | Sidebar penuh 248 px | Dua kolom |
| 768–1099 px | Rel ikon 76 px dengan nama saat disorot | Satu kolom |
| < 768 px | Bilah atas dan laci | Tabel menjadi daftar; Jadwal dibuka dalam bentuk daftar |

## 3. Layar dan endpoint

| # | Layar | Rute UI | Endpoint | Perilaku |
|---|---|---|---|---|
| A1 | Masuk | `/masuk` | PUB-02, PUB-03 | Hanya ADMIN; peran lain ditolak dan token dibuang. Tanpa pendaftaran |
| A2 | Ringkasan | `/` | PUB-46, PUB-18, PUB-36 | Periode hari ini, 7, atau 30 hari; keberangkatan hari ini; daftar yang perlu ditangani |
| A3 | Jadwal | `/jadwal` | PUB-18, PUB-17, PUB-20, PUB-08/09 dan PUB-13/14 (pilihan armada dan rute) | Papan 3 atau 7 hari dan daftar; form dengan pratinjau bentrok |
| A4 | Detail jadwal | `/jadwal/:id` | PUB-19, 21, 22, 23, 24, 25, 28, 45, 06 | Terbitkan, batalkan draf, tugaskan petugas, denah kursi, pesanan pada jadwal |
| A5 | Pesanan | `/pesanan`, `/pesanan/:id` | PUB-45, PUB-44 | Filter satu status dan tanggal dibuat; detail di panel samping |
| A6 | Pembayaran | `/pembayaran` | PUB-34 sampai PUB-37 | Tab Transaksi dan Kasus, hanya baca |
| A7 | Armada | `/armada/:id` | PUB-08 sampai PUB-12 | Daftar dan penyunting denah kursi |
| A8 | Rute, Petugas | `/rute`, `/petugas` | PUB-13 sampai 16; PUB-05 sampai 07 | Tabel dengan dialog tambah, ubah, dan aktif/nonaktif |
| A9 | Laporan | `/laporan` | PUB-46, PUB-18, PUB-14, PUB-03 | Pilih bulan atau tahun, pratinjau kertas A4, simpan PDF. Rincian di bagian 5 |

## 4. Kebutuhan fungsional

| ID | Kebutuhan |
|---|---|
| AD-01 | Form jadwal memberi tahu bentrok sebelum disimpan dengan aturan yang sama seperti server, yaitu selang `[berangkat, tiba)` terhadap jadwal yang tidak dibatalkan. Server tetap penentu; `409 FLEET_SCHEDULE_OVERLAP` ditampilkan di form. |
| AD-02 | Peringatan lokasi armada ("terakhir tiba di Yogyakarta") dihitung dari PUB-18 per armada. Sifatnya saran, tidak memblokir, karena bukan aturan bisnis. |
| AD-03 | Papan meminta data mulai sebelum rentang yang tampil, karena filter `from` berlaku pada waktu berangkat dan perjalanan dapat melewati tengah malam. Seluruh halaman hasil dimuat sebelum papan dinyatakan lengkap. |
| AD-04 | Terbitkan memakai konfirmasi yang menyebut bahwa rute, armada, waktu, dan harga akan terkunci. Daftar periksa di layar hanya membantu; server memeriksa ulang. |
| AD-05 | Tombol batalkan hanya ada pada DRAFT. Jadwal PUBLISHED tidak dapat dibatalkan (RD-D09) dan layar menjelaskannya. |
| AD-06 | Kapasitas tidak diketik, melainkan dihitung dari denah. Perubahan denah tidak memengaruhi jadwal yang sudah ada. |
| AD-07 | Kode armada, jenis kendaraan, dan kode rute tidak dapat diubah setelah dibuat. |
| AD-08 | "Kursi terisi" = kapasitas dikurangi `available_seats`, jadi mencakup kursi yang sedang ditahan. Istilah "terjual" hanya untuk metrik `seats_sold`. |
| AD-09 | Bila `partial=true`, angka dari sumber yang gagal ditulis "Tidak tersedia", bukan nol. |
| AD-10 | Daftar memakai Sebelumnya dan Berikutnya dari `has_more`. Jumlah total tidak ditampilkan karena API tidak menyediakannya. |
| AD-11 | Setiap pembuatan petugas mengirim `Idempotency-Key`; kunci yang sama dipakai saat mencoba ulang. Kata sandi awal tidak disimpan atau dicatat. |
| AD-12 | Waktu WIB dan uang rupiah bulat. Pesan 401, 403, 409, 429, dan 503 mengikuti pola aplikasi pelanggan. |
| AD-13 | Panel detail dan dialog dapat ditutup dengan Escape, fokus kembali ke pemicunya, dan target sentuh minimal 44 px. Pengecualian: sel kalender pada layar 320 px (DEC-038). |
| AD-22 | Tidak ada peringatan sebelum sesi berakhir (dihapus atas permintaan pengguna 2026-12-26). Sesi berlaku 8 jam dan tidak dapat diperpanjang (PRD-06, DEC-040). Saat habis, konsol langsung ke halaman Masuk. |
| AD-23 | Bila server mati saat halaman dimuat ulang, layar Masuk menyebutkan alasannya dan sesi tidak dibuang. |
| AD-24 | Setiap layar dapat dipakai dengan papan ketik saja, mulai dari tautan "Langsung ke isi", dan tetap terbaca pada mode kontras tinggi serta saat jarak teks diperlebar. |
| AD-25 | Kartu yang berdampingan sama tinggi, juga saat kosong atau gagal dimuat (DEC-039). |
| AD-26 | Isian rute ditampilkan sebagai dua perhentian yang tersambung garis. Tombol tukar memindahkan kota beserta titik naik dan turunnya. |
| AD-27 | Pesanan dan Transaksi dibuka tanpa batas tanggal dan diperbarui sendiri: tiap 30 detik, saat kembali ke jendela, dan saat menunya diklik lagi (DEC-041). |

## 5. Laporan PDF

### 5.1 Isi dan sumber

| Bagian | Bulanan | Tahunan | Sumber |
|---|---|---|---|
| Ringkasan dan selisih | Dibanding bulan sebelumnya | Dibanding tahun sebelumnya | PUB-46, satu permintaan per periode |
| Grafik pembayaran | Per hari | Per bulan | PUB-46 per hari (28–31) atau per bulan (12) |
| Tabel rincian | Per minggu, dijumlahkan dari data harian | Per bulan | Data yang sama dengan grafik |
| Kinerja rute dan armada | Berangkat, terisi, kapasitas, okupansi, nilai kursi | Sama | PUB-18 seluruh halaman, status DEPARTED dan COMPLETED |
| Hasil pesanan, kasus pembayaran | Jumlah dan persentase | Sama | `booking_status_breakdown`, `payment_cases_new`, `payment_cases_open` |

### 5.2 Kebutuhan

| ID | Kebutuhan |
|---|---|
| AD-14 | Pratinjau di layar sama persis dengan PDF: A4 tegak, dua halaman (tabel rute atau armada yang panjang berlanjut ke halaman berikutnya, DEC-037), teks dapat dipilih. Nama file `laporan-bulanan-2026-11.pdf` atau `laporan-tahunan-2026.pdf`. |
| AD-15 | Bila satu saja permintaan gagal atau `partial=true`, laporan tidak ditampilkan dan PDF tidak dapat dibuat. Dokumen yang keluar dari sistem tidak boleh berisi angka yang kurang. |
| AD-16 | Periode berjalan diberi keterangan di dalam dokumen dan dibandingkan dengan **jumlah hari yang sama** pada periode sebelumnya, misalnya 1–26 Des dengan 1–26 Nov. Bulan yang belum tiba tidak dapat dipilih. |
| AD-17 | Bila periode pembanding kosong, kolom selisih tidak ditampilkan. Bila periode terpilih kosong, layar menampilkan "Belum ada data" dan PDF nonaktif. |
| AD-18 | Pembayaran disebut nilai kotor, bukan pendapatan bersih. Nilai kursi (kursi terisi × harga jadwal) dihitung menurut waktu berangkat, jadi tidak harus sama dengan pembayaran; penjelasannya dicetak di dokumen (BR-AGG-04). |
| AD-19 | Bila `payment_success_time_unknown` lebih dari nol, dokumen mencantumkan jumlahnya sebagai pembayaran yang tidak masuk periode mana pun. |
| AD-20 | Laporan tidak memuat nama, kontak, atau ID pelanggan (PRD-05: tanpa ekspor data pribadi). |
| AD-21 | Permintaan dijalankan paling banyak empat sekaligus. Hasil periode yang sudah berakhir disimpan di memori selama sesi, agar tetap di bawah batas 120 permintaan per menit. |

### 5.3 Cara membuat PDF

| Pilihan | Kelebihan | Kekurangan |
|---|---|---|
| **A. Cetak dari browser** (dipilih) | Tanpa dependensi, pratinjau dan PDF satu sumber, teks tajam | Admin melewati dialog cetak dan memilih "Simpan sebagai PDF" |
| B. Pustaka PDF di browser | Satu klik langsung terunduh | Dependensi baru, dan tata letak ditulis dua kali |
| C. PDF dari server | Bisa dijadwalkan atau dikirim otomatis | Endpoint dan komponen backend baru, di luar scope |

## 6. Keamanan

- Pemeriksaan peran di UI hanya untuk kenyamanan. Otorisasi tetap di service pemilik data.
- Token di `sessionStorage` dengan kunci terpisah dari aplikasi pelanggan; tidak di URL atau log. Sesi 8 jam tanpa refresh token. Isian Masuk tidak diisi otomatis oleh browser saat halaman dibuka (DEC-040).
- QR dan kontak pelanggan tidak ditampilkan, karena API admin memang tidak mengirimkannya.

## 7. Yang belum tersedia di backend

Tidak satu pun ditiru di mockup. Setiap butir memerlukan persetujuan terpisah bila ingin dikerjakan.

| ID | Celah | Akibat di layar |
|---|---|---|
| G-01 | Kasus pembayaran tidak dapat ditutup. Status `RESOLVED` ada di kontrak, tetapi tidak ada kode yang menuliskannya | Angka kasus terbuka tidak pernah turun |
| G-02 | Jadwal terbit tidak dapat dibatalkan | Hanya penjelasan, tanpa tombol |
| G-03 | Tidak ada nama, kontak, atau daftar pelanggan untuk admin | Hanya ID pelanggan dan nama penumpang pada detail |
| G-04 | Tidak ada pencarian pesanan menurut kode atau nama | Hanya filter status, jadwal, dan tanggal |
| G-05 | Tidak ada jumlah total baris | Tidak ada "halaman 1 dari 12" |
| G-06 | PUB-46 hanya memberi total per rentang, tanpa deret harian atau bulanan | Laporan bulanan butuh sekitar 33 permintaan dan tahunan 14, belum termasuk PUB-18. Ringkasan tidak menampilkan tren |
| G-11 | Pembayaran tidak dapat dirinci per rute atau armada | Dipakai nilai kursi, dengan penjelasan di dokumen |
| G-07 | Denah tidak membedakan kursi ditahan dan terjual, dan denah jadwal DRAFT tidak dapat diminta | Satu warna terisi; draf memakai denah armada saat ini |
| G-08 | Nama, email, dan kata sandi petugas tidak dapat diubah admin | Hanya aktif dan nonaktif |
| G-09 | Daftar penugasan hanya berisi ID petugas | Nama digabung di klien dari PUB-06 |
| G-12 | Daftar dari Transport dan User Service menaruh `has_more` di `meta.pagination`, sedangkan PRD-05 §3 menetapkannya langsung di `meta` (Aggregation sudah sesuai) | Klien admin menerima kedua bentuk; backend belum diubah (DEC-034) |
| G-13 | PUB-34/35 tidak memuat waktu transaksi dibuat | Tabel memakai batas bayar dan waktu dibayar; saringan tanggal tetap menurut waktu dibuat |
| G-14 | SELESAI 2026-12-26 (DEC-036). Dahulu pesanan `PAYMENT_EXCEPTION` tidak pernah menjadi kasus karena Booking Service tidak memanggil INT-33 | Muncul di Kasus sekitar setengah menit setelah pesanan ditandai bermasalah |
| G-15 | PUB-43/45 menjawab 502 bila satu halaman berisi sekitar 25 baris atau lebih, walau kontrak mengizinkan `limit` 100: batas 512 kunci JSON untuk permintaan ikut dipakai pada jawaban antarlayanan | Admin memakai 20 baris per halaman, jadi tidak terkena |
| G-10 | Manifest hanya untuk OPERATOR | Tidak ada layar manifest admin |

## 8. Keputusan

Semua usulan di bawah disetujui (instruksi pengguna 2026-12-26 "Setujui, mulai A00").

| ID | Pertanyaan | Keputusan |
|---|---|---|
| D-A01 | Aplikasi terpisah atau rute di aplikasi pelanggan? | **Terpisah**, `apps/web-admin` di port 5174. Bundel pelanggan tidak memuat kode admin dan sesinya tidak bercampur |
| D-A02 | Cara berbagi komponen | Token dan komponen dasar dipindah ke `packages/ui` pada fase A00, dengan uji pelanggan sebagai penjaga. Klien API, siklus sesi, dan format ikut dipindah (DEC-032) |
| D-A03 | Dependensi | Tidak ada tambahan; papan dibuat dengan CSS |
| D-A04 | Rentang papan bawaan | 3 hari |
| D-A05 | Cara membuat PDF | Pilihan A, cetak dari browser (bagian 5.3) |

## 9. Tahapan

| Fase | Isi | Selesai bila |
|---|---|---|
| A00 | Kerangka aplikasi, `packages/ui`, masuk, sidebar | Uji pelanggan tetap lulus; peran selain ADMIN ditolak |
| A01 | Armada, rute, petugas | Tambah, ubah, dan aktif/nonaktif ke backend nyata |
| A02 | Jadwal, papan armada, detail, penugasan | Bentrok ditolak di UI dan server; terbit terlihat oleh pelanggan |
| A03 | Pesanan dan pembayaran | Filter, detail, dan kasus sesuai kontrak |
| A04 | Ringkasan dan Laporan PDF | Jumlah pada laporan cocok dengan API; sumber gagal ditampilkan jujur |
| A05 | Keadaan khusus, aksesibilitas, E2E | axe 0 pelanggaran; alur utama lulus ke backend nyata |
