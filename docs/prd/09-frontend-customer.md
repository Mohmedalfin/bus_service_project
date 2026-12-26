# PRD-09 — Frontend Customer (Mobile Web)

| Metadata | Nilai |
|---|---|
| Dokumen | `docs/prd/09-frontend-customer.md` |
| Status | READY_FOR_REVIEW — usulan desain; belum ada implementasi |
| Tanggal | 2026-12-25 |
| Acuan visual | `docs/mockup/customer/` (10 layar, mobile-first, tema biru) |
| Acuan kontrak | PRD-05 (47 rute publik), PRD-06 (JWT, CORS), PRD-02 (aturan bisnis) |
| Prasyarat | Backend Phase 00–10 (lihat `docs/progress/development-progress.md`) |

## 1. Tujuan dan scope

Membangun antarmuka **pelanggan** yang menjalankan alur: masuk/daftar → cari perjalanan → pilih kursi → isi penumpang → buat pesanan (hold) → bayar via Midtrans Sandbox → e-ticket → riwayat. Seluruh data berasal dari REST API lewat **API Gateway :3000**; frontend tidak mengakses service internal, database, atau Midtrans server API.

**Perubahan scope.** AGENTS.md §1 menyatakan backend-only. Pengguna secara eksplisit memerintahkan pembuatan UI pada 2026-12-25 ("Kita masuk ke pembuatan UI"). Scope frontend customer dengan ini dibuka; aturan bisnis, kontrak API, dan batas service **tidak berubah**. Dicatat sebagai DEC-021.

**Di dalam scope:** 10 layar customer pada mockup, integrasi API nyata, penanganan error/status sesuai kontrak, pengujian UI.
**Di luar scope (sampai diputuskan, lihat §9):** UI admin dan petugas (PUB-05–25, 34–37, 41–42, 45–47), aplikasi native, pembayaran produksi, notifikasi push/email, i18n selain Indonesia, SEO/SSR.

## 2. Pemetaan layar mockup ke API

| # | Layar mockup | Rute UI (usulan) | Endpoint | Catatan perilaku |
|---|---|---|---|---|
| 01 | Welcome | `/` | — | Masuk ke Login/Daftar atau tamu ke Beranda |
| 02 | Beranda (cari) | `/cari` | — (form) | Kota asal/tujuan, tanggal; tamu boleh mencari |
| 03 | Hasil | `/hasil` | PUB-26 `GET /trips` | Filter `vehicle_type`, pagination; tampilkan `available_seats`, `unit_price` |
| 04 | Pilih kursi | `/trip/:scheduleId/kursi` | PUB-27, PUB-28 | Peta kursi dari `seats[]`; `UNAVAILABLE` tidak dapat dipilih; `bookable=false` menonaktifkan pesan |
| 05 | Penumpang | `/pesan/penumpang` | — (form) | Satu penumpang per kursi, mengikuti skema `BookingCreate` PRD-05 |
| 06 | Bayar | `/pesanan/:bookingId/bayar` | PUB-29, PUB-32, PUB-33, PUB-30, PUB-31 | Buat booking → hold; hitung mundur dari `expires_at`; mulai pembayaran → redirect Snap |
| 07 | Dikonfirmasi | `/pesanan/:bookingId` | PUB-30, PUB-33, PUB-39 | Tampil setelah status server `CONFIRMED`, bukan dari redirect browser |
| 08 | E-ticket | `/tiket/:ticketId` | PUB-39, PUB-40 | QR dari `qr_code`; QR sensitif: tidak di-log, tidak di-cache |
| 09 | Riwayat | `/pesanan` | PUB-43, PUB-44 | Pagination, filter status |
| 10 | Login / Daftar | `/masuk`, `/daftar` | PUB-01, PUB-02, PUB-03 | Password 12–128 karakter; error validasi per field |

## 3. Kebutuhan fungsional

| ID | Kebutuhan |
|---|---|
| FE-01 | Pencarian tamu tanpa login (PUB-26–28); login hanya diwajibkan saat membuat booking. |
| FE-02 | Harga dan total ditampilkan dari respons server (`unit_price`, `total_amount`); frontend tidak menghitung atau mengirim nominal. |
| FE-03 | Pembuatan booking mengirim `Idempotency-Key` UUID unik per niat pesan; retry (timeout/202) memakai **kunci yang sama**, pesanan baru memakai kunci baru. |
| FE-04 | Hold ditampilkan dengan hitung mundur dari `expires_at` server; saat habis, UI memuat ulang status dan tidak mengasumsikan kursi masih milik pengguna. |
| FE-05 | Pembayaran: atas permintaan pengguna 2026-12-26, PUB-32 → Snap Sandbox popup memakai `checkout.snap_token` dan public client key agar pelanggan tetap di aplikasi. Redirect tepercaya tetap fallback bila popup belum dikonfigurasi. Callback popup/kembali hanya memicu pemuatan status server; PUB-30/PUB-33 dipantau dan callback bukan bukti bayar. |
| FE-06 | Status perantara dipetakan ke pesan jelas: booking `CREATING`/`CLOSING`, payment `INITIATING`/`UNKNOWN`, `issuance_status` belum `ISSUED`. Tidak menampilkan "berhasil" pada kondisi ambigu. |
| FE-07 | Pembatalan (PUB-31) menampilkan `202 CLOSING` sebagai "sedang diproses"; kursi dianggap dilepas hanya setelah `CANCELLED`. |
| FE-08 | E-ticket hanya tampil bila `status` tiket `ISSUED`/`USED`; `USED` ditandai dan QR disembunyikan. |
| FE-09 | Riwayat dan detail hanya milik pengguna; `404` pada resource orang lain ditampilkan sebagai "tidak ditemukan". |
| FE-10 | Semua waktu dari UTC ditampilkan dalam WIB (Asia/Jakarta); uang format IDR bilangan bulat. |
| FE-11 | Keluar (logout) menghapus token lokal; tidak ada API logout (PRD-06 SEC-D01). |
| FE-12 | Halaman kondisi khusus: kursi baru saja diambil (409), jadwal tidak bisa dipesan, sesi berakhir (401), batas laju (429), layanan tidak tersedia (503/504). |

## 4. Aturan keamanan frontend

- Token akses JWT RS256 berlaku 8 jam (DEC-040), tanpa refresh token. Karena pembayaran mengarahkan keluar SPA dan kembali, token disimpan di `sessionStorage` (usulan, lihat D-F03); tidak di `localStorage`, tidak di URL, tidak di log.
- Saat 401, hapus token dan arahkan ke login dengan pengembalian ke halaman sebelumnya.
- Tidak ada secret di bundle. `VITE_API_BASE_URL`, `VITE_CHECKOUT_HOSTS` dan `VITE_MIDTRANS_CLIENT_KEY` adalah konfigurasi publik. Server key/signature secret tidak boleh disalin ke frontend. Snap token hanya dalam memori selama checkout, tidak di URL aplikasi/storage/log.
- Render hanya teks (tanpa `dangerouslySetInnerHTML`); validasi input di klien bersifat bantu, kebenaran tetap di server.
- QR, token, dan `redirect_url` tidak dicatat di console atau analytics.
- CORS: Gateway hanya mengizinkan origin persis dari `ALLOWED_ORIGINS` (tanpa wildcard). Pengembangan memakai proxy dev server ke `:3000` atau mengisi `ALLOWED_ORIGINS=http://localhost:5173`.

## 5. Kebutuhan non-fungsional

- Mobile-first 360–430 px; tablet/desktop hanya dibatasi lebar konten (kerangka telepon pada mockup bukan bagian produk).
- Aksesibilitas dasar: label form, fokus terlihat, kontras AA pada tema biru, target sentuh ≥ 44 px, status tidak hanya dengan warna.
- Bahasa Indonesia; pesan error dipetakan dari `error.code` PRD-05, tidak menampilkan stack atau detail internal.
- Gerak: mengikuti §6.1 (GSAP, Lenis, transisi CSS; tanpa Framer Motion).
- Kinerja: tidak menggandakan permintaan; pencarian memakai debounce; peta kursi ≤ 60 kursi dirender tanpa virtualisasi.
- Tokens visual dari `docs/mockup/customer/tokens.css`; aset bus dari mockup masih berwatermark "pngtree" (ganti sebelum publikasi).

## 6. Usulan teknologi (butuh persetujuan, D-F01)

| Komponen | Usulan | Alasan |
|---|---|---|
| Framework | React 18 + Vite | Sesuai catatan README mockup ("React di masa depan"); build ringan |
| Routing | React Router | Rute pada §2 |
| Data | `fetch` + pembungkus kecil; TanStack Query hanya bila polling/cache terbukti perlu | Hindari dependensi tanpa kebutuhan |
| Gaya | CSS biasa memakai `tokens.css`/`app.css` mockup | Reuse, tanpa framework CSS baru |
| Animasi | **GSAP** untuk animasi terarah (transisi layar, masuknya kartu/daftar, peta kursi, konfirmasi) | Permintaan pengguna 2026-12-25 |
| Smooth scroll | **Lenis** | Permintaan pengguna 2026-12-25 |
| Efek sederhana | **Transisi CSS** (hover/tekan tombol, chip status, fokus, expand) | Cukup tanpa JS; GSAP hanya bila CSS tidak memadai |
| Tidak dipakai | **Framer Motion** | Keputusan pengguna |
| QR | Library QR kecil bila perlu menggambar `qr_code` | Diputuskan saat F05 |
| Uji | Vitest + Testing Library; Playwright untuk alur E2E ke backend nyata | Playwright sudah tersedia di lingkungan |
| Lokasi | `apps/web-customer/` (workspace `apps/*`) | Satu monorepo; tidak mengubah service |

Catatan: GSAP dan Lenis sudah diminta pengguna; tetap dicatat sebagai dependensi baru pada F00.

Alternatif: HTML/JS statis tanpa framework (lebih sederhana, kurang cocok untuk 10 layar berstatus). Tidak ada ORM/state manager/UI kit tambahan tanpa kebutuhan nyata.

### 6.1 Aturan gerak (motion)

- Pembagian peran: transisi CSS untuk interaksi kecil; GSAP untuk koreografi (pergantian layar, stagger daftar hasil, transisi kursi dipilih, kartu tiket); Lenis hanya untuk scroll halaman. Tidak ada library animasi ketiga.
- **`prefers-reduced-motion`**: bila aktif, Lenis tidak diinisialisasi, durasi GSAP dibuat 0 atau diganti perubahan instan, dan transisi CSS dinonaktifkan. Informasi tidak boleh hanya disampaikan lewat gerakan.
- Animasi tidak boleh menunda interaksi atau menyembunyikan status penting (hitung mundur hold, error, status pembayaran). Konten dirender dulu; animasi hanya mempercantik.
- Lenis diinisialisasi sekali di root, di-`destroy` saat unmount, dan tidak dipakai pada kontainer scroll bertingkat (mis. daftar kursi) tanpa pengujian; scroll saat modal/bottom sheet terbuka harus tetap benar (`lenis.stop()`/`start()`).
- Animasi hanya pada `transform` dan `opacity`; kinerja diperiksa pada perangkat menengah (target 60 fps pada transisi layar dan pergantian peta kursi). GSAP dan Lenis dimuat sebagai bagian bundle (tanpa CDN), versi dikunci dengan lockfile.
- Lisensi GSAP dan Lenis diperiksa dan dicatat pada F00 sebelum dependensi ditambahkan.

## 7. Rencana fase frontend

| Fase | Isi | Acceptance criteria | Gate |
|---|---|---|---|
| F00 | Scaffold `apps/web-customer`, lint, proxy dev, tema dari tokens, kerangka layout dan rute, pemasangan GSAP + Lenis + helper reduced-motion | `npm run dev` menampilkan kerangka; lint hijau; tidak ada secret | Setuju stack |
| F01 | Klien API (envelope error, correlation id, auth header), halaman Login/Daftar, penyimpanan sesi | Daftar/login/profil nyata; 401 dan validasi tertangani | RF-01 |
| F02 | Beranda, Hasil, Detail & peta kursi (tamu) | Data nyata PUB-26–28; kursi UNAVAILABLE terkunci | RF-02 |
| F03 | Penumpang, buat booking, hold + hitung mundur, batalkan | Idempoten, 409 kursi bentrok, `expires_at`, cancel 202→CANCELLED | RF-03 |
| F04 | Pembayaran Sandbox, polling status, halaman dikonfirmasi | Redirect Snap, status final dari server, kondisi ambigu aman | RF-04 |
| F05 | E-ticket + QR, riwayat dan detail | Ticket ISSUED/USED; ownership 404 | RF-05 |
| F06 | Kondisi khusus, aksesibilitas (termasuk reduced-motion), uji E2E, README/demo, audit akhir | Matriks uji PASS/FAIL/NOT RUN, tanpa secret di bundle | RF-06 |

Setiap fase berhenti di `READY_FOR_REVIEW`; status APPROVED hanya dari pengguna (AGENTS.md §8).

## 8. Pengujian

- Unit/komponen: pemetaan status → pesan, format uang/waktu WIB, reducer sesi, validasi form.
- Integrasi: klien API terhadap backend lokal (login, search, booking idempoten, cancel).
- E2E Playwright (backend nyata, `STACK` seperti `tests/helpers/stack.js`): daftar → cari → pilih kursi → booking → batalkan; dua sesi berebut kursi (satu 409).
- Pembayaran nyata Sandbox tetap langkah manual (bukti dari pengguna), bukan otomatis.
- Pindai bundle `dist/` untuk token/key (harus kosong).

## 9. Risiko, batasan backend, keputusan terbuka

Batasan backend yang memengaruhi UI:
- Phase 06/07 di ledger masih BLOCKED (gate penutupan sesi setelah pemilihan metode); cancel sesudah VA dipilih dapat tertahan `CLOSING`/review manual (DEC-020, PROPOSED). UI harus jujur menampilkan "sedang diproses".
- Rate limit Gateway: login 10/mnt, daftar 5/mnt, pencarian 60/mnt per IP; UI menangani 429 dengan jeda.
- Seed hanya berisi jadwal `DRAFT`; demo butuh admin menerbitkan jadwal (Postman folder 02) sebelum pelanggan bisa mencari.
- Metode bayar yang aktif di Snap Sandbox mengikuti `MIDTRANS_ENABLED_PAYMENTS`.

Keputusan terbuka (jawaban pengguna dibutuhkan):
| ID | Keputusan | Usulan |
|---|---|---|
| D-F01 | Stack frontend | React + Vite (§6) |
| D-F02 | UI admin/petugas | Tunda; demo admin lewat Postman. Bila dibutuhkan, mockup admin dirancang dulu |
| D-F03 | Penyimpanan token | `sessionStorage`, bukan `localStorage` |
| D-F04 | Batas kursi per pesanan di UI | Mengikuti `BOOKING_MAX_SEATS` backend (default 4, PROPOSED) dan error server |
| D-F05 | Nama/brand dan aset bus | Nama netral; ganti aset berwatermark sebelum publikasi |
| D-F07 | Animasi dan scroll | GSAP + Lenis + transisi CSS; Framer Motion tidak dipakai (diminta pengguna); lisensi dicek di F00 |
| D-F06 | Layar tambahan di luar mockup (profil, halaman kondisi khusus) | Tambahkan hanya yang diperlukan FE-12 |

## 10. Tambahan UI/UX (DEC-029, APPROVED)

| Layar | Rute UI | Endpoint | Catatan perilaku |
|---|---|---|---|
| Tiket perjalanan | `/tiket` | PUB-43 (`status=CONFIRMED`) | Akan datang dan sudah lewat |
| Buka tiket pesanan | `/pesanan/:bookingId/tiket` | PUB-39 | Mengarahkan ke tiket pertama; bila belum ada, ke halaman pesanan |
| Profil | `/profil` | PUB-03, PUB-04 | Ubah nama dan telepon; keluar dengan konfirmasi |
| Notifikasi | `/notifikasi` | PUB-43 | Ringkasan status pesanan; tanda dibaca hanya di perangkat |
| Tukar arah di hasil | `/hasil` | PUB-26 | Menukar asal dan tujuan tanpa kembali ke layar cari; tanggal, penumpang, dan jenis kendaraan tetap (DEC-039) |

Aturan visual, komponen, breakpoint, dan daftar kebutuhan backend: `docs/frontend/ui-audit-and-design-system.md`.
