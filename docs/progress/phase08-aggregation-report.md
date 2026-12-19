# Phase 08 - Aggregation Service

Status: READY_FOR_REVIEW

## Scope dan hasil

- AGG-AC01/02: Aggregation berjalan independen, tanpa database, migration, SQL repository, mutasi, atau akses provider. Delapan GET PUB-26-28 dan PUB-43-47 aktif melalui allowlist Gateway; rute Booking, Payment dan Ticket tetap ditangani pemiliknya.
- AGG-AC03: pencarian, detail perjalanan dan kursi melalui Transport; validasi kalender WIB, pagination, enum dan query scalar; respons dibatasi DTO publik tanpa pemilik hold atau expiry reservasi.
- AGG-AC04: riwayat memakai satu halaman Booking tanpa N+1. Detail memverifikasi identitas aktif serta ownership Booking sebelum fan-out; Payment/Ticket kritis, live Transport opsional. Snapshot historis dipertahankan. Kontak hanya pada detail customer; admin tidak menerima kontak dan tidak memperoleh QR/checkout.
- AGG-AC05: dashboard membaca empat owner paralel. Periode WIB setengah terbuka, maksimal 366 hari. Kegagalan suatu sumber menghasilkan seluruh metrik sumber tersebut `null`; nol hanya hasil pembacaan sah. Semua sumber gagal atau denial otorisasi menghasilkan error.
- AGG-AC06/07: manifest hanya operator aktif dan assigned, termasuk tiket ISSUED/USED, metadata coverage ISSUED_TICKETS. Empat belas scope internal baca; percobaan mutasi sebagai Aggregation ditolak owner.
- AGG-AC08: budget total 5000 ms dimulai sebelum autentikasi; batas per panggilan maksimal 3000 ms dan sisa budget. Tidak ada retry default, maksimal empat cabang paralel. HTTP dibatalkan pada deadline, disconnect, atau closeResources; redirect, oversized response dan malformed JSON ditolak. Metadata sumber tidak mengarang timestamp.
- AGG-AC09: contract/fault tests, Gateway dengan owner HTTP/MySQL nyata, serta pembacaan setelah webhook Midtrans Sandbox nyata lulus. Audit sebelum/sesudah suite GET menunjukkan data bisnis fixture tidak berubah.

## Perubahan file

- `apps/aggregation-service/src/`: config, signed owner client, validasi input/DTO, autentikasi, komposisi, controller, routes dan lifecycle.
- `apps/aggregation-service/tests/`: pemeriksaan keamanan, mapping, pagination/WIB, source failures, deadline dan disconnect.
- `apps/booking-service/src/`: lengkapi ringkasan perjalanan/admin customer ID pada history dan hitung konfirmasi berdasarkan confirmed_at secara terpisah dari created cohort.
- `apps/ticket-service/src/`: izinkan proyeksi ringkasan INT-30 untuk ADMIN sesuai kontrak detail; pemeriksaan aktif/ownership tetap berlaku dan QR tetap tidak dibuka.
- `apps/payment-service/src/repositories/payment.repository.js`: kasus terbuka dan SUCCESS tanpa paid_at sebagai indikator as-of; gross dan kasus baru tetap memakai cohort periode masing-masing. Nilai uang tidak dijumlahkan oleh Aggregation.
- `scripts/generate-dev-keys.js`, `.env` lokal dan template Gateway: kunci service Aggregation, 14 scope baca dan aktivasi Gateway. Kunci yang lengkap tidak diregenerasi saat provisioning tambahan.
- `tests/database/phase08-aggregation.test.js`, helper dan harness Phase 07: reuse alur bisnis yang sudah ada, delapan route, assertion ownership/admin/manifest/metrics dan audit read-only. Harness anak harus membersihkan NODE_TEST_CONTEXT agar test benar-benar dijalankan.
- `scripts/run-db-tests.js`: suite berurutan karena berbagi schema/antrean recovery; race dalam setiap suite tetap paralel. `seed.test.js` membuktikan seed tidak menambah transaksi dan mempertahankan data test existing.
- `postman/aggregation-service.postman_collection.json`, README dan panduan setup: demonstrasi delapan GET dan konfigurasi aktual.

Perubahan Payment/Sandbox lain yang sudah ada saat Phase 08 dimulai dipertahankan. Perubahan whitespace pada dokumen spesifikasi Phase 08 yang muncul selama pengerjaan juga dipertahankan.

## Validasi

| Pemeriksaan / perintah | Hasil | Bukti atau alasan |
|---|---|---|
| Baseline lint dan unit test sebelum implementasi | PASS | 53 test |
| `npm.cmd run lint` | PASS | Exit 0 |
| `npm.cmd test` | PASS | 62/62; 9 kelompok test baru Phase 08, ditambah baseline |
| `npm.cmd run test:db` | PASS | 18/18 secara serial; Phase 08 reuse fixture/alur Phase 07, bukan klaim dua bukti independen |
| `node --test tests/database/phase08-aggregation.test.js` | PASS | Delapan Gateway GET terhadap owner HTTP/MySQL nyata; scope mutasi ditolak dan fixture tidak berubah |
| Opt-in `RUN_MIDTRANS_SANDBOX=1`, `TEST_AGGREGATION=1`, `node --test tests/database/phase07-ticket.test.js` | PASS | 130.191 detik; webhook provider asli, CONFIRMED, dua tiket, satu check-in, delapan pembacaan Aggregation |
| Readiness Aggregation dengan konfigurasi lokal pada port ephemeral | PASS | HTTP 200; proses verifikasi ditutup |
| Secret/config/dependency audit dan `git diff --check` | PASS | Tanpa dependency baru, DB credential, access signing key, QR atau checkout dalam DTO/report; private files di-ignore |
| `npm.cmd run test:smoke` scaffold | NOT RUN | Mengharapkan readiness 503 dan port tetap; tidak cocok dengan `.env` aktif serta proses milik pengguna. Readiness terkonfigurasi dan HTTP owner integration diuji terpisah |

Pada run gabungan awal, Phase 05 gagal ketika suite lain mengonsumsi antrean recovery test yang sama. Phase 05 lulus sendiri, lalu seluruh 18 test lulus dengan isolasi waktu antarsuite. Test seed lama juga mengasumsikan seluruh tabel transaksi kosong; sekarang memeriksa seed tidak menambah atau menghapus transaksi existing, tanpa reset database.

Bukti provider aman: [phase08-sandbox-evidence.json](phase08-sandbox-evidence.json). Order `BKG-8b322a06-d438-4428-9e0b-9ef6aa9d5d37`, timestamp verifikasi `2026-12-19T11:06:13.446Z`. Tidak ada key, token, URL checkout, QR atau data pribadi dalam artifact. Pengguna memilih cukup hasil otomatis ketika konfirmasi submission tambahan ditanyakan; proses background sudah menyelesaikan webhook dan suite sebelum hasil dikumpulkan. Tidak ada klik Pay tambahan oleh agent. Pemeriksaan cleanup mengamati settlement dan tidak membatalkan pembayaran yang sudah sukses. Tunnel sudah ditutup.

## Keputusan, risiko dan blocker

- Tidak ada blocker implementasi Phase 08 yang tersisa pada pengujian ini. READY_FOR_REVIEW bukan APPROVED dan bukan klaim seluruh audit Phase 09 sudah dijalankan.
- Instruksi eksplisit pengguna mengizinkan Phase 08 dilaksanakan; status approval fase terdahulu tidak diubah otomatis. Gate penutupan Sandbox setelah pemilihan metode pada Phase 06 masih dicatat terpisah.
- Metrik antar-owner bukan snapshot ACID global. Gross payment bukan net revenue; angka konfirmasi, pembuatan booking, penerbitan dan check-in mempunyai cohort berbeda.
- Proses development pengguna tidak direstart atau dihentikan. Restart seluruh service diperlukan agar public key registry, gateway allowlist, DTO dan kode baru dimuat. Tidak ada proses verifikasi yang ditinggalkan.
- Tidak ada commit/push atau implementasi Phase 09 pada pekerjaan ini.

## Checkpoint

Review dan persetujuan pengguna untuk hasil Phase 08 sebelum mengeksekusi Phase 09. Koreksi owner mempertahankan ownership dan schema existing; tidak ada migration tambahan.
