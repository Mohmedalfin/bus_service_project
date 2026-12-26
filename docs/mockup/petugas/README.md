# Mockup Petugas (ponsel dahulu)

Rancangan aplikasi petugas keberangkatan NusaTrans. **Bukan implementasi**: tidak memanggil API, kamera tidak dinyalakan, semua data simulasi, dan perubahan hilang saat halaman dimuat ulang. Spesifikasinya ada di `docs/prd/11-frontend-operator.md`.

Buka `index.html` di browser dari dalam repository. Token dan komponen dasar ditautkan dari `packages/ui/src/styles`, jadi folder ini tidak dapat dipindah sendirian. Waktu "sekarang" dikunci pada Sabtu, 26 Des 2026 12:20 WIB.

Panel kiri memilih layar, contoh hasil pindai, dan bingkai ponsel atau laptop. Yang layak dicoba:

1. **Tiket sah**, lalu **Konfirmasi naik**: jumlah penumpang bertambah dan kursinya berubah hijau.
2. **Koneksi putus saat check-in**, lalu **Coba lagi**.
3. **Laptop**: kamera dan daftar penumpang tampil berdampingan.
