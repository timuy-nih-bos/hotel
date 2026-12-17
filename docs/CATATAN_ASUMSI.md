# Catatan Asumsi Implementasi

- Proyek memakai `hotel_app` sebagai nama database, sesuai skema PRD; koneksi aplikasi memakai akun khusus `hotel_app`, bukan `root`.
- Nilai stok awal contoh untuk item persediaan adalah 100 unit minibar, 200 unit sabun/sampo, dan 100 handuk kecil. Nilai ini hanya untuk seed demo dan dapat disesuaikan Manajer.
- Tarif libur akhir tahun pada seed adalah 20 Desember 2026 sampai 3 Januari 2027, sesuai contoh PRD.
- Aset UI menggunakan CSS/JavaScript lokal sederhana untuk tetap dapat digunakan offline.
- Pindah kamar dan perpanjangan inap tersedia untuk resepsionis. Perpanjangan memeriksa kapasitas tipe kamar dan batas maksimal 30 malam; pindah kamar mencatat alasan serta memperbarui tarif malam berjalan dan berikutnya.
- Form reservasi saat ini hanya mengelola satu kamar per transaksi, meskipun struktur database dan sebagian layanan mendukung beberapa kamar. Edit reservasi setelah dibuat belum tersedia.
- PHP GD tidak aktif pada konfigurasi XAMPP yang diperiksa, dan renderer PNG struk/invoice/laporan belum tersedia. Fitur cetak PNG pada PRD belum terpenuhi; aktifkan GD + FreeType dan lengkapi renderer lokal sebelum digunakan untuk operasional.
- Laporan manajer lengkap, laporan/riwayat shift, ekspor CSV, dan backup database otomatis belum tersedia. Backup saat ini dilakukan manual melalui phpMyAdmin.
