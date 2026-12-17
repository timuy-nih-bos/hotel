# Panduan SIMHOTEL

## Instalasi awal

1. Buat database dan akun aplikasi menggunakan akun administrator database (contoh di bawah). Jangan gunakan akun `root` untuk aplikasi:

   ```sql
   CREATE DATABASE hotel_app CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER 'hotel_app'@'127.0.0.1' IDENTIFIED BY 'GANTI_PASSWORD_KUAT';
   GRANT SELECT, INSERT, UPDATE, DELETE ON hotel_app.* TO 'hotel_app'@'127.0.0.1';
   ```

   Jalankan perintah `REVOKE` setelah impor skema.
2. Salin `config/config.sample.php` menjadi `config/config.php`, lalu isi kredensial akun aplikasi.
3. Aktifkan ekstensi PHP `pdo_mysql`, `gd` (dengan FreeType), `mbstring`, dan `fileinfo`.
4. Impor `database/schema.sql` melalui phpMyAdmin menggunakan akun administrator database.
5. Cabut hak ubah/hapus audit log menggunakan akun administrator: `REVOKE UPDATE, DELETE ON hotel_app.audit_logs FROM 'hotel_app'@'127.0.0.1';`.
6. Jalankan seed satu kali dari Command Prompt: `C:\xampp\php\php.exe C:\xampp\htdocs\hotel_app\database\seed.php`.
7. Masuk sebagai `admin` dengan password awal `Admin#12345`, lalu segera ganti password.

Seed demo juga membuat pengguna `resepsionis1` / `Resepsionis#123` dan `manajer1` / `Manajer#123`; keduanya wajib mengganti password ketika login pertama.

## Menjalankan di jaringan lokal

Jalankan Apache dan MySQL/MariaDB pada XAMPP. Pengguna di jaringan lokal membuka `http://alamat-ip-server/hotel_app/`. Jangan membuka port database 3306 untuk klien.

## Backup dan pemulihan

Backup dan pemulihan saat ini dilakukan manual melalui phpMyAdmin. Aplikasi belum menyediakan tombol atau jadwal backup otomatis.
