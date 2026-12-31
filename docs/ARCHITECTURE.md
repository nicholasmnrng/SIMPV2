# Keputusan arsitektur awal

Aplikasi baru di app/. Target sementara Vercel dan Supabase. Usulan Next.js App Router dan TypeScript strict. Susun satu aplikasi dengan satu sumber kebenaran untuk setiap aturan.

- app/src/app/ menangani route, layout, pemuatan dan batas kesalahan. Pisahkan komponen interaktif kecil dari pembacaan data server.
- app/src/features/<fitur>/ berisi domain murni, validasi input, layanan aplikasi, akses data dan UI milik fitur itu. Buat folder ketika ada perilaku nyata. Fitur menggunakan antarmuka publik fitur lain.
- app/src/shared/ untuk elemen UI, format dan infrastruktur yang digunakan lintas fitur. Jangan letakkan aturan volume di komponen grafik atau file utilitas umum.
- app/supabase/migrations/ menyimpan urutan SQL. Usulan memakai Supabase client bertipe, Auth dan Storage privat. Satu pengelola skema melalui migrasi SQL. Prisma ditunda agar tidak muncul dua riwayat skema. Tinjau kembali bila ada kebutuhan terukur.
- Gunakan satu transaksi database untuk operasi yang mengubah beberapa tabel. Layanan server menerima input tervalidasi, memeriksa peran lalu memanggil fungsi transaksi. Dashboard, grafik dan ekspor membaca versi hasil yang sama.
- Ekspor dan foto melewati adapter. Uji file master dan dokumen terpanjang di lingkungan pratinjau yang diizinkan. Ukur durasi, memori, ukuran dan kesetiaan hasil. Pilih renderer PDF setelah bukti uji. Jika perlu proses asinkron, catat keputusan dan batas waktu layanan.
- Keputusan T12: PDF ditulis `pdfkit` di server, proses sinkron. Terberat yang diuji di komputer lokal (320 pekerjaan, 58 minggu): Time Schedule 18 halaman sekitar 1 detik; workbook 58 sheet mingguan sekitar 9 detik dan 3,4 MB; memori proses 270 MB. Ukur ulang di lingkungan pratinjau sebelum rilis.

## PWA
T01 siapkan manifest, ikon lokal orisinal, nama SIMP, start URL dan mode standalone. T13 uji instalasi, peluncuran, update serta perilaku jaringan. Cache hanya aset statis publik terpilih. Hindari cache bersama untuk API, data pribadi, unduhan atau foto. Perbarui aplikasi setelah draf aman. Tampilkan kapan data benar-benar tersimpan.
P1 opsional untuk draf luring persisten. Pisahkan per pengguna dan proyek, simpan status antrean, ID operasi dan versi dasar. Tinjau konflik sebelum unggah ulang, bersihkan saat keluar sesuai keputusan retensi. Pemasangan PWA dan sinkronisasi luring punya uji terpisah.
