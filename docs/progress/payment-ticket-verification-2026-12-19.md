# Verifikasi Payment dan Ticket - 2026-12-19

Status Phase 06: BLOCKED pada gate provider nyata.
Status Phase 07: BLOCKED pada gate provider nyata; implementasi dan E2E lokal sudah tersedia.

## Scope dan hasil

- Konfigurasi merchant Sandbox pengguna dipasang dalam `apps/payment-service/.env`, tanpa mencetak nilainya. Template root kembali menggunakan nilai kosong.
- Empat service layer Ticket sebelumnya mengakses `db.pool`, sedangkan API database bersama hanya mengekspos operasi koneksi terkelola. Query kini menggunakan `db.withConnection`; transaksi tetap memakai `db.withTransaction`.
- Test Phase 07 diperbaiki agar mengikuti field dan rute aktual, memakai kredensial migrator hanya untuk setup/cleanup fixture pada database test, serta memanggil `shutdown` yang benar. Hak akses runtime tidak ditambah.
- Cleanup koneksi/server tetap dijalankan bila cleanup fixture gagal. Pengujian mencakup penerbitan dua tiket sesudah pembayaran stub terverifikasi, replay issuance tanpa duplikasi, lookup receipt, ownership, penugasan operator, QR invalid, check-in paralel, replay check-in, manifest dan metrik.
- Tidak ada perubahan schema, kontrak API, aturan bisnis, atau implementasi Phase 08.

## Validasi

| Pemeriksaan | Hasil | Bukti |
|---|---|---|
| `npm.cmd run lint` | PASS | Exit 0 |
| `npm.cmd test` | PASS | 50/50 |
| `npm.cmd run test:db` | PASS | 17/17, termasuk integrasi Phase 03-07 |
| `node --test tests/database/phase07-ticket.test.js` | PASS | Termasuk issuance replay dan receipt |
| Readiness Payment dan Ticket pada port ephemeral dengan konfigurasi dev lokal | PASS | HTTP 200 untuk keduanya; proses verifikasi ditutup |
| Autentikasi API Sandbox | PASS | Order acak: HTTP 200, provider status 404; bukan 401/403 |
| Checkout probe Sandbox BCA VA, IDR 10000, expiry dua menit | PASS terbatas | Snap menghasilkan checkout; belum membuktikan metode bank dipilih atau settlement |
| Core status/cancel sebelum pemilihan metode | BLOCKED | Status provider 404; bukan bukti checkout tidak dapat dibayar |
| Pembatalan sesi probe melalui Snap API | PASS | Basic authentication, HTTP 200 dan `canceled_at`; contoh header raw key ditolak 401 |
| Pembayaran Sandbox sampai CONFIRMED/SOLD/ISSUED melalui webhook nyata | NOT RUN | Belum ada ingress HTTPS; pengguna mengonfirmasi belum tersedia |
| Seluruh skenario acceptance/fault/restart Phase 06-07 | BELUM TERVERIFIKASI PENUH | Kelulusan test yang tersedia tidak berarti semua acceptance criteria tercakup |

Probe sintetis: `SETUP-884c5407-d208-4a24-a602-4a5ffa2b8f10`. Sesi dibatalkan; tidak ada settlement, pembayaran nyata, atau data pribadi yang dikirim. Checkout token/URL dan secret tidak disimpan dalam laporan ini.

## Keputusan, risiko dan blocker

`MIDTRANS_ENABLED_PAYMENTS` lokal tetap kosong. Pembuatan checkout pengguna diblokir sampai capability penutupan memenuhi BR-PAY-03 dan BR-CLS-03. Adapter saat ini menutup berdasarkan Core order ID; keberhasilan pembatalan sesi probe secara langsung bukan bukti implementasi aplikasi sudah menangani jalur tersebut. Perlu menuntaskan integrasi dan persistensi bukti penutupan Snap, termasuk transaksi yang sudah berjalan dan penanganan timeout, sebelum mengaktifkan metode.

Webhook harus diarahkan ke rute aktual `https://<host-publik>/api/v1/webhooks/midtrans`. Perlu ingress HTTPS dan konfigurasi dashboard merchant, lalu simulasi pembayaran resmi dan bukti signature/status/nominal/order, finalisasi kursi, konfirmasi booking, issuance serta check-in. Signature Secret Key dan Server Key dipakai sesuai fungsinya; tidak ada fallback.

Proses milik pengguna yang sudah berjalan tidak dihentikan. Restart dari terminal pengguna diperlukan untuk memuat `.env` dan kode terbaru. Health 200 tidak membuktikan transaksi Sandbox end-to-end.

## Referensi dan checkpoint

- [Midtrans Access Keys](https://docs.midtrans.com/docs/access-keys)
- [Webhook verification](https://docs.midtrans.com/docs/https-notification-webhooks)
- [Cancel a Snap Session](https://docs.midtrans.com/reference/cancel-a-snap-session)
- [Sandbox simulator](https://docs.midtrans.com/docs/testing-payment-on-sandbox)

Phase 06-07 belum APPROVED. Phase 08 menunggu gate dan persetujuan; tidak ada commit atau push pada pekerjaan ini.
