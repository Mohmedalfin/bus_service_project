# Audit UI/UX dan Design System — Web Customer

> Status: APPROVED (DEC-029). Cakupan: `apps/web-customer`. Token dan komponennya kini berada di `packages/ui` dan juga dipakai `apps/web-admin` (DEC-032). Backend, database, dan kontrak API tidak diubah.
> Acuan: `docs/mockup/customer`, PRD-09, dan standar mutu aplikasi pemesanan perjalanan (Traveloka sebagai tolok ukur mutu, bukan desain yang disalin).

## 1. Metode

Mockup dan aplikasi dirender berdampingan pada 390×844 dan 1280×800 dengan API tiruan yang mengikuti kontrak PRD-05. Posisi navigasi diukur per frame (`getBoundingClientRect`) saat berpindah halaman.

## 2. Temuan

| ID | Area | Temuan | Penyebab | Prioritas |
|---|---|---|---|---|
| A-01 | Navigasi | Navbar melompat saat pindah halaman: y = 756 → 378 → 924 → 756 (390×844), 49 posisi berbeda | Navbar dirender di dalam setiap halaman (dibongkar-pasang) dan berada di dalam elemen yang dianimasikan dengan `transform`; `position: fixed` lalu mengacu pada elemen itu, bukan layar | Tinggi |
| A-02 | Navigasi | Posisi ikon bergeser 2,5–5 px antar halaman | Lebar item mengikuti teks aktif; scrollbar muncul/hilang | Tinggi |
| A-03 | Navigasi | Struktur berbeda dari mockup: 3 item (Beranda, Riwayat, Keluar), bukan Beranda, Tiket, Riwayat, Profil | Layar Tiket dan Profil belum ada | Tinggi |
| A-04 | Navigasi | "Keluar" langsung mengakhiri sesi tanpa konfirmasi | Tombol memanggil `logout` langsung | Tinggi |
| A-05 | Layout | Tablet/desktop hanya menampilkan kolom 430 px di tengah latar abu-abu | Tidak ada breakpoint | Tinggi |
| A-06 | Layout | Bilah bawah (kursi, penumpang, bayar) memakai `fixed` + `padding-bottom` tetap 130–320 px sehingga menyisakan ruang kosong atau menutup isi | Tinggi bilah ditebak di CSS | Tinggi |
| A-07 | Kontrol | Tanggal, jumlah penumpang, dan saran kota memakai kontrol bawaan browser; format tanggal mengikuti bahasa browser (12/26/2026) | `<input type=date>`, `<select>`, `<datalist>` | Tinggi |
| A-08 | Form | Label statis; galat hanya mengganti warna teks/garis; galat baru muncul setelah kirim; tidak ada tombol lihat sandi | Tidak ada komponen field bersama | Tinggi |
| A-09 | Umpan balik | Tidak ada dialog, toast, atau notifikasi; konfirmasi pembatalan muncul sebaris di bilah bawah | Komponen belum ada | Tinggi |
| A-10 | Konsistensi | 13 nilai radius (5–36 px dan pil), ≥ 14 ukuran huruf termasuk 11,5/12,5/13,5, 9 bayangan berbeda, ± 20 warna di luar token | Gaya ditulis per layar, banyak `style` sebaris | Tinggi |
| A-11 | Konsistensi | `.pill`, `.btn:disabled`, dan `.seg` didefinisikan dua kali; `SessionBar`, `.endpoint-list`, `.nav-list` tidak dipakai | Sisa fase F00–F05 | Sedang |
| A-12 | Dekorasi | Ikon dibungkus kotak berlatar (kartu jadwal, jaminan, tombol kembali), field di dalam kartu di dalam halaman, gradien dan bayangan biru pada setiap tombol, gelembung latar, confetti, bus yang terus bergerak | Gaya mockup diterapkan merata | Sedang |
| A-13 | Hierarki | Badge "Tersedia" dan bilah sisa kursi mengulang teks "Sisa n kursi"; setiap kartu punya bobot visual yang sama | — | Sedang |
| A-14 | State | Tidak ada hover; loading berupa satu blok abu-abu; tombol memuat tanpa indikator | — | Sedang |
| A-15 | Kebiasaan semu | Tombol "Mulai Sekarang" menyerupai slider geser tetapi hanya tombol biasa | Mengikuti mockup | Rendah |
| A-16 | Mockup | Tombol lonceng di beranda, dan kepala kolom kursi A–D belum ada | Ditunda pada F02–F05 | Sedang |

## 3. Design system

Identitas yang dipertahankan: biru NusaTrans, Plus Jakarta Sans, judul dua bobot ("Riwayat **Pesanan**"), ilustrasi bus, garis rute titik–putus–pin, tiket berlubang, dan navbar mengambang dengan pil aktif biru.

| Aspek | Aturan |
|---|---|
| Warna | Hanya lewat token semantik (`--primary`, `--text`, `--text-muted`, `--border`, `--canvas`, `--surface`, `--ok/wait/off/bad/info`). Biru untuk aksi dan status aktif, bukan dekorasi |
| Tipografi | 12 keterangan, 14 isi, 16 isian/tekanan, 18 judul bagian, 22 harga/jam, 28 judul halaman, 36 pembuka. Bobot 400/500/600/700/800; 300 hanya pada judul dua bobot |
| Jarak | Kelipatan 4: 4, 8, 12, 16, 20, 24, 32, 48 |
| Radius | Mengikuti mockup: tombol dan pilihan (segmented, filter) kapsul; isian, dropdown, dan popover 18; kartu, tiket, dialog, dan bilah aksi 28; panel masuk 34; hero 36; navbar 26 dengan menu aktif 18; pesan, opsi, tanggal, dan kursi 12; badge 10. Hanya lewat token `--r-*` (kecuali 26 pada navbar dan sudut bawah kursi 9) |
| Elevasi | Kartu = garis tepi tanpa bayangan. `--elev-1` kartu pencarian, `--elev-nav` navbar, `--elev-bar` bilah aksi ponsel, `--elev-2` popover dan dialog. Tombol tanpa bayangan |
| Ikon | Garis 1,75; 20 px bawaan, 16 px di samping teks kecil, 24 px pada keadaan kosong. Tanpa kotak pembungkus; area sentuh tetap ≥ 44 px |
| Gerak | 120 ms (hover/tekan), 180 ms (label, popover), 240 ms (dialog, garis aktif navbar desktop). Hanya sebagai jawaban atas tindakan. Pindah halaman: opacity saja, tanpa `transform`. `prefers-reduced-motion` dihormati |
| Breakpoint | < 768 ponsel (navbar bawah), ≥ 768 tablet (navbar atas), ≥ 1024 desktop (dua kolom) |
| State | Setiap kontrol: default, hover, focus-visible (cincin 3 px), active, disabled, loading, error |
| Aksesibilitas | WCAG 2.1 AA, sasaran sentuh ≥ 44 px, seluruh kontrol dapat dioperasikan dengan keyboard |

### Komponen

`packages/ui/src/components/`: `Button`, `IconButton`, `TextField`, `Select`, `CityField`, `DateField`, `OptionBar` (segmented dan chip), `Dialog`, `ConfirmDialog`, `Popover`, `Toast`, `Alert`, `Badge`, `StateMessage`, `Skeleton`.
`layout/`: `SiteHeader`, `BottomNav`, `PageHeader`, `AppShell`. Domain: `TripRoute`, `BookingCard`, `NotificationList`.

## 4. Kebutuhan backend yang belum tersedia

Tidak satu pun ditiru di frontend. Kolom terakhir menjelaskan perilaku UI saat ini.

| ID | Kebutuhan | Kondisi backend | Perilaku UI |
|---|---|---|---|
| B-01 | Notifikasi server (daftar, status dibaca, push) | Tidak ada endpoint maupun tabel | Notifikasi diringkas dari status pesanan nyata (PUB-43, 20 pesanan terbaru). Status dibaca disimpan di perangkat; halaman menyatakan hal ini |
| B-02 | Ubah email dan kata sandi, lupa kata sandi | PRD-05 §5 menyatakan tidak disediakan | Tidak ada menu semu; email ditampilkan sebagai tidak dapat diubah. Nama dan telepon memakai PUB-04 |
| B-03 | Pencabutan token saat keluar | Tidak ada (PRD-06 SEC-D01) | Keluar menghapus token dan draf di perangkat |
| B-04 | Fasilitas armada (AC, colokan, toilet, Wi-Fi) pada mockup layar 03 | Tidak ada di respons PUB-26 | Tidak ditampilkan |
| B-05 | Pengurutan jadwal di server ("Termurah") | PUB-26 tidak menerima `sort` | Pengurutan di klien, hanya bila seluruh hasil sudah termuat |
| B-06 | Daftar kota | Tidak ada endpoint publik | Saran kota dari konfigurasi; kota lain tetap dapat diketik |
| B-07 | Foto profil | Tidak ada kolom maupun unggahan | Inisial nama |

## 5. Hasil setelah perbaikan (2026-12-26)

| ID | Hasil |
|---|---|
| A-01, A-02 | Navbar dipasang sekali di `AppShell`, di luar elemen transisi. Ponsel 390×844: 49 posisi → **1** (231 frame, 4 perpindahan). Desktop 1280×700: 42 posisi → **1** (174 frame). Elemen tidak dibuat ulang, CLS 0 |
| A-03, A-04, A-09 | Beranda, Tiket, Riwayat, Profil sesuai mockup; keluar dan pembatalan lewat dialog konfirmasi; toast dan notifikasi tersedia |
| A-05, A-06 | Tata letak ponsel, tablet, dan desktop; bilah aksi memakai `position: sticky` sehingga tidak menutup isi. Tidak ada gulir horizontal pada 320, 360, 390, 768, dan 1280 px |
| A-07, A-08 | Tidak ada lagi kontrol tanggal, `<select>`, atau `<datalist>` bawaan; label mengambang, pemeriksaan saat meninggalkan isian, fokus ke isian pertama yang salah, tombol lihat sandi |
| A-10, A-11 | `components.css` dihapus; seluruh warna, radius, dan bayangan lewat token. Tidak ada token atau kelas yang tidak terpakai |
| A-12–A-15 | Kotak ikon, gradien tombol, gelembung, confetti, gerak bus, slider semu, badge "Tersedia", dan bilah sisa kursi dihapus |
| A-16 | Lonceng dan kepala kolom kursi ditambahkan. "Simpan"/"Bagikan" e-ticket tetap tidak dibuat (DEC-027) |

Cacat yang ditemukan saat menguji hasil dan sudah diperbaiki (dengan tes regresi): pilihan dropdown tidak dapat diklik dengan mouse karena fokus jatuh ke `<main>`; fokus tidak kembali ke pemicu setelah lembar tanggal ditutup; keluar dari halaman terlindungi mendarat di `/masuk`, bukan beranda.

Perbedaan yang disengaja dari mockup: tombol biru polos tanpa gradien dan bayangan, tombol pembuka biasa (bukan slider), tanpa confetti, tanpa ikon fasilitas (B-04), pilihan penumpang memakai dropdown.
