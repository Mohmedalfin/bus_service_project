# Probe penutupan sesi Midtrans Sandbox (RD-D10) — 2026-12-19

Skrip: `scripts/testing/sandbox-closure-probe.js` (`npm run probe:sandbox-closure`), dijalankan pengguna di lokal.
Metode: BCA VA, Rp10.000, Sandbox. Laporan tersanitasi (tanpa key/token/URL/VA). Status fase: tetap **BLOCKED**.

| Skenario | Hasil | Bukti |
|---|---|---|
| S1 tutup sebelum pilih metode | PASS | `session_proof=CANCELLED`, Core `found:false` |
| S2 tutup sesudah pilih metode, belum bayar (run valid: status awal `pending`) | **Penutupan sesi TIDAK mencegah pembayaran** | Snap cancel HTTP 200 + `canceled_at`; halaman checkout menampilkan "transaction has been cancelled"; Core cancel HTTP 403; status Core tetap `pending`; VA yang dibayar lewat simulator setelah penutupan → `settlement` |
| S3 tutup setelah settlement | PASS (run pertama) | Status tetap `settlement`, adapter mengembalikan fakta bayar tanpa bukti cancel. Run kedua tidak valid: pengguna menekan Enter sebelum membayar (`found:false`) |
| S2 run pertama | Tidak valid | VA sudah dibayar sebelum penutupan (`settlement`) |

## Temuan
1. Snap cancel pada sesi yang sudah punya VA hanya menutup halaman checkout; VA tetap dapat dibayar sampai expiry. Snap cancel HTTP 200 juga muncul pada token yang sudah dibayar. Jawaban Snap cancel bukan bukti non-payable.
2. Core cancel untuk VA pending mendapat 403 di akun Sandbox ini; belum ada cara terbukti untuk membatalkan VA pending sebelum expiry.
3. Logika aplikasi (`closure.service.js`) sudah fail-closed: `SAFE_TO_RELEASE` hanya bila sesi tertutup dan (tidak ada transaksi terpilih atau transaksi terminal terverifikasi). Pada S2 hasilnya `PENDING_RECONCILIATION`; kursi tidak dilepas selama VA pending. Perilaku ini sesuai hasil probe.
4. Risiko yang perlu dikonfirmasi (belum diuji): job `RECONCILE_CLOSE` memakai `maxAutoAttempts=8` dengan backoff maksimum 60 detik, kira-kira dua menit total, lalu `NEEDS_REVIEW`; VA pending dapat bertahan sampai expiry (maks. sisa hold). Konvergensi otomatis pada expiry untuk kasus ini belum terbukti.

Keputusan perilaku yang diusulkan: lihat DEC-020 (PROPOSED).
