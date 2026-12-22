# Arah desain • dokumen kerja lapangan

Sebelum membuat halaman, sebutkan pengguna, keputusan yang harus ia ambil dan satu tindakan utama. Setiap komponen harus membantu keputusan itu. Gunakan data simulasi yang konsisten antara HP, laptop, grafik dan tabel.

## Komposisi yang diuji pada T01
- Laptop Team Leader 1366 × 768. Baris proyek dan periode hanya sekali. Di atas lipatan tampilkan progres resmi beserta tanggal, target pada tanggal sama, deviasi dalam poin dan antrean Periksa Laporan. Kurva S mendapat sekitar dua pertiga area kerja, antrean memakai sisanya. Bila antrean kosong, perluas grafik. Tampilkan tabel pengecualian di bawah.
- HP Inspector 360 × 800. Nama proyek, tanggal dan status simpan di atas. Satu tombol mengikuti status draf. Kartu kegiatan berisi item, lokasi, sisa, volume, satuan dan foto. Tampilkan ringkasan bagian yang ditutup. Periksa saat keyboard terbuka dan posisi tombol bawah terhadap area aman.
- Validasi mingguan. Kolom identitas dan satuan tetap mudah ditemukan, angka rata kanan dan digit selebar. Hanya kolom Hasil Ukur dapat diedit langsung. Tampilkan selisih bertanda dan alasan di dekat baris. Gunakan “Belum diukur” bila nilai kosong. Nol adalah hasil ukur yang sah.
- Owner. Buka hasil resmi dan tanggal pengesahan. Sediakan akses ke dokumen dengan dua langkah atau kurang. Draf dan diskusi internal tidak ditampilkan.

## Usulan token untuk diuji
Latar #F5F7FA, bidang #FFFFFF, teks #102A43, aksi utama #123B58, aksen #C34B12, sukses #126045, bahaya #A82226. Periksa kontras setiap pasangan aktual. Gunakan ikon dengan label, tanda dan pola garis di grafik. Prioritaskan teks 16 px untuk formulir HP, target sentuh 44 px, judul 22–28 px, jarak 4/8/12/16/24/32 px. Gunakan font sistem lokal dan satu keluarga ikon. Sesuaikan setelah uji.

## Yang harus dikoreksi saat review
Hindari semua metrik menjadi kartu identik, gradien dekoratif, emoji navigasi, salam berukuran besar, tombol ganda dan lorem ipsum. Jangan memotong nama proyek panjang atau menyembunyikan satuan. Satu pemilih proyek. Tanpa fitur palsu. Sediakan status memuat, kosong, akses terbatas, gagal, berhasil dan ada perubahan belum tersimpan.
Contoh pesan “Volume melebihi sisa 25 m. Periksa angka atau pilih pekerjaan lain.” Fokuskan kolom bermasalah dan pertahankan input lainnya.

## Bukti
Simpan tampilan 360, 390, 768 dan 1366 px dari data sintetis. Periksa zoom 200%, keyboard saja, nama panjang, angka 1.250,50, jaringan terputus dan foto gagal. Catat temuan, perubahan dan uji ulang. Gunakan PRD bagian 11 untuk istilah.
