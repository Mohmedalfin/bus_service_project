# Mockup Admin (desktop dahulu)

Rancangan konsol admin NusaTrans. **Bukan implementasi**: tidak memanggil API, semua data simulasi, dan perubahan hilang saat halaman dimuat ulang. Spesifikasinya ada di `docs/prd/10-frontend-admin.md`.

Buka `index.html` di browser dari dalam repository. Token dan komponen dasar ditautkan langsung dari `apps/web-customer/src/styles`, jadi folder ini tidak dapat dipindah sendirian.

| File | Isi |
|---|---|
| `app.css` | Gaya khusus admin: sidebar, papan armada, tabel, denah kursi, panel detail |
| `data.js` | Data simulasi. Waktu "sekarang" dikunci pada Sabtu, 26 Des 2026 09:40 WIB |
| `app.js` | Navigasi hash dan interaksi |

## Alamat layar

`#masuk`, `#ringkasan`, `#ringkasan?contoh=sebagian` (sumber pembayaran mati), `#jadwal`, `#jadwal/s05` (dijual), `#jadwal/s07` (draf), `#laporan`, `#laporan?contoh=sebagian`, `#pesanan`, `#pesanan/e05ab613` (bermasalah), `#pembayaran`, `#pembayaran/kasus/case-1`, `#armada/f1`, `#rute`, `#petugas`

## Yang layak dicoba

1. Jadwal, lalu **Buat Jadwal**: ubah jam berangkat ke 14:00 untuk melihat bentrok langsung di papan.
2. Pada form yang sama, ganti rute ke Jakarta: muncul peringatan bahwa armada sedang berada di kota lain.
3. Armada: klik kursi atau tambah baris; jumlah kursi mengikuti denah.
4. Jadwal draf (`#jadwal/s07`): tugaskan petugas, lalu terbitkan.
5. Laporan: pilih bulan atau **Tahunan**, lalu **Simpan PDF**. Pada dialog cetak browser pilih tujuan "Simpan sebagai PDF". Bulan Desember menunjukkan periode berjalan, dan tahun 2025 menunjukkan keadaan tanpa data.

Tombol **Simpan** di dalam dialog Tambah/Ubah, tombol halaman, dan filter tanggal belum mengubah data simulasi. Gambar bus masih berwatermark (D-F05).
