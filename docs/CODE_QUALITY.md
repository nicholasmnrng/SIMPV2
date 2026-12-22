# Definisi selesai untuk pengembang

1. Perubahan kecil sesuai tahap. Gunakan nama domain yang konsisten, TypeScript strict, input luar bertipe unknown lalu validasi. Hindari any, non-null assertion, penonaktifan lint global dan cast untuk membungkam error. Catat pengecualian dengan alasan dan tes.
2. Satu fungsi murni untuk tiap rumus. Pisahkan pemformatan dari nilai hitung. Uji 0, null, pecahan, angka besar, pembulatan dan selisih negatif. Jangan gunakan floating point sebagai sumber nilai uang.
3. Nama komponen mengikuti tugas. Jangan gabungkan query, HTML, rumus dan ekspor dalam satu halaman. Extract ketika tanggung jawab terpisah. Hapus impor mati, komentar template dan log sementara.
4. Gunakan modul bersama untuk format rupiah, volume, tanggal dan status. Validasi server tetap wajib. Catat error dengan ID tindakan tanpa isi dokumen, kredensial atau data pribadi.
5. Tulis tes perilaku pengguna dengan label dan peran. Untuk transaksi gunakan PostgreSQL uji. Sertakan langkah reproduksi dan tes regresi untuk setiap perbaikan bug.
6. Jalankan npm run lint, npm run typecheck, npm run format:check, npm test dan npm run build di app/. Jalankan tes browser dan database sesuai tahap. Catat hasil aktual, termasuk kegagalan dan tes yang belum dilakukan.
7. Tinjau perubahan akhir, dependensi, status Git dan pengecualian file lokal. Jelaskan alasan paket baru. Hindari dependensi hanya untuk satu fungsi kecil. Perbarui PROGRESS.md. Jangan memakai jumlah baris atau banyaknya fitur sebagai ukuran kualitas.
